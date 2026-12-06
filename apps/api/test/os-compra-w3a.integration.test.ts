import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { FastifyInstance } from 'fastify';

import { hoje, json, makeApi, sufixo } from './helpers/api.js';
import { migrar } from './helpers/tenants.js';

// W3-A — peça comprada para a OS (origem da peça + fornecedor e custo no item), j-20261206-8d.
// Schemas próprios (tenant) para totais absolutos. Conta feita à mão no cenário principal:
//   serviço 300 + peça ESTOQUE (PV 100, custo 40) + peça COMPRA_OS sem produto (PV 250, custo 150, fornecedor X)
//   + peça CLIENTE (valor 0)  →  total 650 · peças 350 · CMV 40 + 150 = 190 · lucro bruto 650 − 190 = 460.

vi.mock('@clerk/backend', () => ({
  async verifyToken(token: string) {
    const [prefixo, role, schema] = String(token).split(':');
    if (prefixo !== 'teste') throw new Error('token inválido (stub de teste)');
    return { sub: `teste-${role}`, role, tenantSchema: schema, tenantId: schema };
  },
}));
process.env.CLERK_JWT_KEY = 'chave-falsa-de-teste';
process.env.JWT_PORTAL_SECRET = 'segredo-descartavel-de-teste';

const RUN = sufixo();
const TA = `tenant_compra_a_${RUN}`; // cenário principal (financeiro absoluto)
const TB = `tenant_compra_b_${RUN}`; // reprovado, cancelada, custo pendente
const TC = `tenant_compra_c_${RUN}`; // regras, troca de origem, visibilidade
const TD = `tenant_compra_d_${RUN}`; // outro tenant (fornecedor de fora)

let app: FastifyInstance;
const como = (role: string, schema: string) => makeApi(() => app, { authorization: `Bearer teste:${role}:${schema}` });
const prisma = async (schema: string) => (await import('../src/lib/prisma-tenant.js')).getPrismaClient(schema);
const num = (v: unknown) => Number(v);
const mes = hoje().slice(0, 7);
const periodo = `de=${new Date(Date.now() - 2 * 86_400_000).toISOString()}&ate=${new Date(Date.now() + 2 * 86_400_000).toISOString()}`;

type Api = ReturnType<typeof como>;
type Linha = { chave: string; valor: string };
const linhaDre = (d: { linhas: Linha[] }, chave: string) => num(d.linhas.find((l) => l.chave === chave)?.valor ?? NaN);

async function produto(api: Api, nome: string, precoCompra: number, precoVenda: number, estoque: number, extra: Record<string, unknown> = {}) {
  const p = await api.call('/api/v1/estoque/produtos', { nome: `${nome} ${sufixo()}`, categoria: 'PECA', precoCompra, precoVenda, ...extra });
  if (estoque > 0) {
    await api.call('/api/v1/estoque/movimentacoes', { produtoId: p.id, tipo: 'ENTRADA', quantidade: estoque, custo: precoCompra, motivo: 'Entrada (teste)' });
  }
  return p.id as string;
}
const saldo = async (schema: string, produtoId: string) =>
  num((await (await prisma(schema)).produto.findUniqueOrThrow({ where: { id: produtoId } })).estoque);
const movimentos = async (schema: string, produtoId: string) =>
  (await prisma(schema)).movimentacaoEstoque.count({ where: { produtoId, tipo: 'SAIDA' } });

const addItem = (api: Api, osId: string, body: Record<string, unknown>) => api.raw('POST', `/api/v1/os/${osId}/itens`, body);
const putItem = (api: Api, osId: string, itemId: string, body: Record<string, unknown>) =>
  api.raw('PUT', `/api/v1/os/${osId}/itens/${itemId}`, body);
const itemOk = async (api: Api, osId: string, body: Record<string, unknown>) => {
  const res = await addItem(api, osId, body);
  expect(res.statusCode, res.payload).toBe(200);
  return json(res);
};
const compra = (extra: Record<string, unknown> = {}) => ({
  tipo: 'PECA',
  origem: 'COMPRA_OS',
  descricao: 'Peça comprada fora',
  quantidade: 1,
  precoUnitario: 250,
  custoUnitario: 150,
  ...extra,
});

const owner = como('owner', TA);
const ownerB = como('owner', TB);
const recepB = como('receptionist', TB);
const ownerC = como('owner', TC);
const managerC = como('manager', TC);
const recepC = como('receptionist', TC);
const mecC = como('mechanic', TC);
const ownerD = como('owner', TD);

beforeAll(async () => {
  for (const t of [TA, TB, TC, TD]) migrar(t);
  app = (await import('../src/server.js')).app;
  await app.ready();
}, 240000);
afterAll(async () => {
  await app?.close();
});

describe('cenário à mão: 300 serviço + 100 estoque + 250 comprada + cliente', () => {
  let osId: string;
  let pEstoque: string;
  let fornecedorX: string;

  it('total 650, peças 350, e a baixa de estoque só da peça ESTOQUE; custo congelado no item', async () => {
    pEstoque = await produto(owner, 'Filtro', 40, 100, 10);
    const pCliente = await produto(owner, 'Peça do cliente', 0, 80, 0);
    fornecedorX = (await owner.call('/api/v1/fornecedores', { nome: `Fornecedor X ${RUN}` })).id;
    const r = await owner.criarOsVazia();
    osId = r.osId;
    await owner.adicionarMaoObra(osId, 300);
    const estoque = await itemOk(owner, osId, { tipo: 'PECA', produtoId: pEstoque, descricao: 'Filtro', quantidade: 1, precoUnitario: 0 });
    expect(estoque.data.origem).toBe('ESTOQUE');
    expect(estoque.data.fornecidoPeloCliente).toBe(false);

    const comprada = await itemOk(owner, osId, compra({ fornecedorId: fornecedorX }));
    expect(comprada.data.origem).toBe('COMPRA_OS');
    expect(comprada.data.fornecidoPeloCliente).toBe(false);
    expect(comprada.data.produtoId).toBeNull();
    expect(num(comprada.data.custoUnitario)).toBe(150);
    expect(num(comprada.data.total)).toBe(250);
    expect(comprada.data.fornecedor.nome).toContain('Fornecedor X');
    expect(comprada.avisos ?? []).toEqual([]); // preço acima do custo: sem aviso

    const cliente = await itemOk(owner, osId, { tipo: 'PECA', produtoId: pCliente, origem: 'CLIENTE', descricao: 'Peça trazida', quantidade: 1, precoUnitario: 0 });
    expect(cliente.data.origem).toBe('CLIENTE');
    expect(cliente.data.fornecidoPeloCliente).toBe(true);
    expect(num(cliente.data.total)).toBe(0);

    const os = (await owner.buscarOs(osId)) as { total: unknown; totalPecas: unknown; totalMaoObra: unknown };
    expect(num(os.total)).toBe(650);
    expect(num(os.totalPecas)).toBe(350);
    expect(num(os.totalMaoObra)).toBe(300);

    await owner.entregar(osId);
    expect(await saldo(TA, pEstoque)).toBe(9); // baixou só a peça ESTOQUE
    expect(await movimentos(TA, pEstoque)).toBe(1);
    const mov = await (await prisma(TA)).movimentacaoEstoque.count({ where: { osId, tipo: 'SAIDA' } });
    expect(mov).toBe(1); // nenhuma saída para a comprada nem para a do cliente
  });

  it('CMV 190 (40 + 150) no DRE por competência, no relatório financeiro e no DRE legado', async () => {
    const d = (await owner.get(`/api/v1/relatorios/dre?mes=${mes}&regime=competencia`)).data;
    expect(linhaDre(d, 'csmv.mv')).toBe(190);
    expect(linhaDre(d, 'rb.os_pecas')).toBe(350); // COMPRA_OS é receita de peças
    expect(linhaDre(d, 'rb.os_mao_obra')).toBe(300);
    expect(d.avisos.map((a: { codigo: string }) => a.codigo)).not.toContain('CUSTO_COMPRA_OS_PENDENTE');

    const fin = (await owner.get(`/api/v1/relatorios/financeiro?${periodo}`)).data;
    expect(fin.custoMercadorias).toBe(190);
    expect(fin.faturamentoTotal).toBe(650);
    const legado = (await owner.get(`/api/v1/relatorios/dre?${periodo}`)).data;
    expect(legado.custoMercadorias).toBe(190);
    expect(legado.receitaLiquida).toBe(650);
    expect(legado.lucroBruto).toBe(460);
  });

  it('a lista da OS traz origem e nome do fornecedor para quem vê a OS', async () => {
    const os = (await owner.buscarOs(osId)) as { itens: Array<{ origem: string | null; fornecedor: { nome: string } | null }> };
    expect(os.itens.map((i) => i.origem)).toEqual([null, 'ESTOQUE', 'COMPRA_OS', 'CLIENTE']);
    expect(os.itens.find((i) => i.origem === 'COMPRA_OS')!.fornecedor!.nome).toContain('Fornecedor X');
  });
});

describe('aprovação, cancelamento e custo pendente (CMV)', () => {
  it('item COMPRA_OS reprovado fica fora do total e do CMV; OS cancelada fora do CMV', async () => {
    const os1 = await ownerB.criarOsVazia();
    await ownerB.adicionarMaoObra(os1.osId, 100);
    await itemOk(ownerB, os1.osId, compra({ descricao: 'Aprovada', precoUnitario: 120, custoUnitario: 70 }));
    const reprovada = await itemOk(ownerB, os1.osId, compra({ descricao: 'Reprovada', precoUnitario: 500, custoUnitario: 999 }));
    const r = await app.inject({
      method: 'PATCH',
      url: `/api/v1/os/${os1.osId}/itens/${reprovada.data.id}/aprovacao`,
      headers: { authorization: `Bearer teste:owner:${TB}` },
      payload: { aprovado: false },
    });
    expect(r.statusCode, r.payload).toBe(200);
    const os = (await ownerB.buscarOs(os1.osId)) as { total: unknown };
    expect(num(os.total)).toBe(220); // 100 + 120; a reprovada (500) fora
    await ownerB.entregar(os1.osId);

    const os2 = await ownerB.criarOsVazia();
    await itemOk(ownerB, os2.osId, compra({ custoUnitario: 500 }));
    await ownerB.transitar(os2.osId, 'CANCELADA');

    const d = (await ownerB.get(`/api/v1/relatorios/dre?mes=${mes}&regime=competencia`)).data;
    expect(linhaDre(d, 'csmv.mv')).toBe(70);
    const fin = (await ownerB.get(`/api/v1/relatorios/financeiro?${periodo}`)).data;
    expect(fin.custoMercadorias).toBe(70);
    const legado = (await ownerB.get(`/api/v1/relatorios/dre?${periodo}`)).data;
    expect(legado.custoMercadorias).toBe(70);
  });

  it('recepção cria COMPRA_OS sem custo: item com custo nulo, API sem custoUnitario, aviso no DRE e CMV usa 0', async () => {
    const { osId } = await ownerB.criarOsVazia();
    const res = await addItem(recepB, osId, { tipo: 'PECA', origem: 'COMPRA_OS', descricao: 'Comprada pela recepção', quantidade: 2, precoUnitario: 80 });
    expect(res.statusCode, res.payload).toBe(200);
    const corpo = json(res);
    expect(corpo.data.origem).toBe('COMPRA_OS');
    expect('custoUnitario' in corpo.data).toBe(false);
    // quem não vê custo não consegue gravar custo: o campo é ignorado, não vira custo
    const comCusto = await addItem(recepB, osId, { tipo: 'PECA', origem: 'COMPRA_OS', descricao: 'Tenta custo', precoUnitario: 10, custoUnitario: 1 });
    expect(comCusto.statusCode).toBe(200);
    expect(JSON.stringify(json(comCusto))).not.toContain('custoUnitario');
    const lista = (await ownerB.buscarOs(osId)) as { itens: Array<{ custoUnitario: unknown; origem: string }> };
    expect(lista.itens.map((i) => i.custoUnitario)).toEqual([null, null]);
    await ownerB.entregar(osId);

    const d = (await ownerB.get(`/api/v1/relatorios/dre?mes=${mes}&regime=competencia`)).data;
    expect(linhaDre(d, 'csmv.mv')).toBe(70); // pendentes entram com 0 no CMV
    const aviso = d.avisos.find((a: { codigo: string }) => a.codigo === 'CUSTO_COMPRA_OS_PENDENTE');
    expect(aviso).toBeTruthy();
    expect(aviso.mensagem).toMatch(/2 ite/i);
    expect(aviso.link).toBeTruthy();
  });
});

describe('estoque: COMPRA_OS nunca mexe; troca de origem sem órfã nem baixa em dobro (D-W3A-4)', () => {
  it('COMPRA_OS com produto sem saldo: entrega normalmente e o saldo do produto não muda', async () => {
    const p = await produto(ownerC, 'Peça sem saldo', 30, 90, 0);
    const { osId } = await ownerC.criarOsVazia();
    await itemOk(ownerC, osId, compra({ produtoId: p, descricao: 'Peça sem saldo', precoUnitario: 90, custoUnitario: 33 }));
    await ownerC.entregar(osId);
    expect(await saldo(TC, p)).toBe(0);
    expect(await movimentos(TC, p)).toBe(0);
  });

  it('ESTOQUE → COMPRA_OS antes da entrega: nenhuma baixa; COMPRA_OS → ESTOQUE: uma baixa só', async () => {
    const p = await produto(ownerC, 'Peça troca', 20, 60, 5);
    const { osId } = await ownerC.criarOsVazia();
    const item = (await itemOk(ownerC, osId, { tipo: 'PECA', produtoId: p, descricao: 'Peça troca', quantidade: 2, precoUnitario: 0 })).data;
    expect(item.origem).toBe('ESTOQUE');

    const paraCompra = await putItem(ownerC, osId, item.id, { origem: 'COMPRA_OS', custoUnitario: 25.5, precoUnitario: 70 });
    expect(paraCompra.statusCode, paraCompra.payload).toBe(200);
    expect(json(paraCompra).data.origem).toBe('COMPRA_OS');
    expect(num(json(paraCompra).data.custoUnitario)).toBe(25.5);
    expect(await movimentos(TC, p)).toBe(0); // troca antes da baixa: sem movimentação
    const volta = await putItem(ownerC, osId, item.id, { origem: 'ESTOQUE' });
    expect(volta.statusCode, volta.payload).toBe(200);
    expect(json(volta).data.origem).toBe('ESTOQUE');
    expect(json(volta).data.custoUnitario).toBeNull(); // custo e fornecedor saem da compra desfeita
    expect(json(volta).data.fornecedorId).toBeNull();
    expect(num(json(volta).data.precoUnitario)).toBe(60); // volta ao preço do produto

    await ownerC.entregar(osId);
    expect(await saldo(TC, p)).toBe(3); // 5 − 2, uma vez só
    expect(await movimentos(TC, p)).toBe(1);

    // depois da entrega a edição já não é permitida: nenhuma troca cria órfã nem baixa em dobro
    const tarde = await putItem(ownerC, osId, item.id, { origem: 'COMPRA_OS', custoUnitario: 1, precoUnitario: 70 });
    expect(tarde.statusCode).toBe(422);
    expect(await saldo(TC, p)).toBe(3);
    expect(await movimentos(TC, p)).toBe(1);
  });

  it('ESTOQUE → COMPRA_OS e entrega: sem baixa; ESTOQUE → CLIENTE zera o valor e mantém fornecidoPeloCliente sincronizado', async () => {
    const p = await produto(ownerC, 'Peça troca 2', 20, 60, 5);
    const { osId } = await ownerC.criarOsVazia();
    const item = (await itemOk(ownerC, osId, { tipo: 'PECA', produtoId: p, descricao: 'x', quantidade: 1, precoUnitario: 0 })).data;
    const cli = await putItem(ownerC, osId, item.id, { origem: 'CLIENTE' });
    expect(json(cli).data).toMatchObject({ origem: 'CLIENTE', fornecidoPeloCliente: true });
    expect(num(json(cli).data.total)).toBe(0);
    const compraRes = await putItem(ownerC, osId, item.id, { origem: 'COMPRA_OS', custoUnitario: 10, precoUnitario: 60 });
    expect(json(compraRes).data).toMatchObject({ origem: 'COMPRA_OS', fornecidoPeloCliente: false });
    expect(num(json(compraRes).data.total)).toBe(60);
    await ownerC.entregar(osId);
    expect(await saldo(TC, p)).toBe(5);
    expect(await movimentos(TC, p)).toBe(0);
  });

  it('COMPRA_OS com produto que tem validade gera preventiva igual à de ESTOQUE; sem produto, não gera', async () => {
    const p = await produto(ownerC, 'Óleo validade', 20, 60, 0, { validadeMeses: 6 });
    const { osId } = await ownerC.criarOsVazia();
    await itemOk(ownerC, osId, compra({ produtoId: p, descricao: 'Óleo', precoUnitario: 60, custoUnitario: 20 }));
    await itemOk(ownerC, osId, compra({ descricao: 'Peça avulsa sem produto' }));
    await ownerC.entregar(osId);
    const prev = await (await prisma(TC)).preventiva.findMany({ where: { ordemServicoId: osId } });
    expect(prev).toHaveLength(1);
    expect(prev[0]!.produtoId).toBe(p);
  });
});

describe('validações (400) e compatibilidade com o flag legado', () => {
  let osId: string;
  beforeAll(async () => {
    osId = (await ownerC.criarOsVazia()).osId;
  });

  it('fornecedor de outro tenant, inexistente, inativo ou excluído → 400', async () => {
    const deFora = (await ownerD.call('/api/v1/fornecedores', { nome: 'Fornecedor de outro tenant' })).id;
    expect((await addItem(ownerC, osId, compra({ fornecedorId: deFora }))).statusCode).toBe(400);
    expect((await addItem(ownerC, osId, compra({ fornecedorId: '11111111-1111-4111-8111-111111111111' }))).statusCode).toBe(400);
    const inativo = (await ownerC.call('/api/v1/fornecedores', { nome: `Inativo ${sufixo()}` })).id;
    await ownerC.call(`/api/v1/fornecedores/${inativo}`, { ativo: false }, 'PUT');
    expect((await addItem(ownerC, osId, compra({ fornecedorId: inativo }))).statusCode).toBe(400);
    const excluido = (await ownerC.call('/api/v1/fornecedores', { nome: `Excluído ${sufixo()}` })).id;
    await ownerC.raw('DELETE', `/api/v1/fornecedores/${excluido}`);
    expect((await addItem(ownerC, osId, compra({ fornecedorId: excluido }))).statusCode).toBe(400);
  });

  it('origem e fornecidoPeloCliente em contradição → 400; só o flag legado vira origem', async () => {
    const p = await produto(ownerC, 'Peça flag', 10, 20, 5);
    const base = { tipo: 'PECA', produtoId: p, descricao: 'x', quantidade: 1, precoUnitario: 0 };
    expect((await addItem(ownerC, osId, { ...base, origem: 'ESTOQUE', fornecidoPeloCliente: true })).statusCode).toBe(400);
    expect((await addItem(ownerC, osId, { ...base, origem: 'CLIENTE', fornecidoPeloCliente: false })).statusCode).toBe(400);
    expect((await addItem(ownerC, osId, compra({ fornecidoPeloCliente: true }))).statusCode).toBe(400);
    const legado = await itemOk(ownerC, osId, { ...base, fornecidoPeloCliente: true });
    expect(legado.data).toMatchObject({ origem: 'CLIENTE', fornecidoPeloCliente: true });
    const semNada = await itemOk(ownerC, osId, base);
    expect(semNada.data).toMatchObject({ origem: 'ESTOQUE', fornecidoPeloCliente: false });
    // atualização: o flag legado continua funcionando e a contradição também dá 400
    const emContradicao = await putItem(ownerC, osId, semNada.data.id, { origem: 'ESTOQUE', fornecidoPeloCliente: true });
    expect(emContradicao.statusCode).toBe(400);
    const viaFlag = await putItem(ownerC, osId, semNada.data.id, { fornecidoPeloCliente: true });
    expect(json(viaFlag).data).toMatchObject({ origem: 'CLIENTE', fornecidoPeloCliente: true });
  });

  it('COMPRA_OS: descrição obrigatória, preço > 0, custo obrigatório (quem vê custo) e ≥ 0; campos só para COMPRA_OS', async () => {
    expect((await addItem(ownerC, osId, compra({ descricao: '' }))).statusCode).toBe(400);
    expect((await addItem(ownerC, osId, compra({ precoUnitario: 0 }))).statusCode).toBe(400);
    expect((await addItem(ownerC, osId, compra({ custoUnitario: undefined }))).statusCode).toBe(400);
    expect((await addItem(ownerC, osId, compra({ custoUnitario: -1 }))).statusCode).toBe(400);
    expect((await addItem(managerC, osId, compra({ custoUnitario: undefined }))).statusCode).toBe(400);
    const p = await produto(ownerC, 'Peça estoque 400', 10, 20, 5);
    const estoque = { tipo: 'PECA', produtoId: p, descricao: 'x', precoUnitario: 0 };
    expect((await addItem(ownerC, osId, { ...estoque, custoUnitario: 5 })).statusCode).toBe(400);
    expect((await addItem(ownerC, osId, { ...estoque, origem: 'ESTOQUE' as const, fornecedorId: (await ownerC.call('/api/v1/fornecedores', { nome: `F ${sufixo()}` })).id })).statusCode).toBe(400);
    const tipo = await ownerC.criarTipoServico();
    expect((await addItem(ownerC, osId, { tipo: 'MAO_OBRA', tipoServicoId: tipo.id, descricao: 'x', precoUnitario: 10, origem: 'COMPRA_OS' })).statusCode).toBe(400);
    // ESTOQUE e CLIENTE continuam exigindo produto
    expect((await addItem(ownerC, osId, { tipo: 'PECA', origem: 'ESTOQUE', descricao: 'x', precoUnitario: 10 })).statusCode).toBe(400);
  });

  it('preço abaixo do custo: aviso na resposta (não bloqueia)', async () => {
    const res = await addItem(ownerC, osId, compra({ precoUnitario: 100, custoUnitario: 150 }));
    expect(res.statusCode, res.payload).toBe(200);
    const corpo = json(res);
    expect(corpo.avisos.map((a: { codigo: string }) => a.codigo)).toContain('PRECO_ABAIXO_CUSTO');
    const edit = await putItem(ownerC, osId, corpo.data.id, { precoUnitario: 120 });
    expect(json(edit).avisos.map((a: { codigo: string }) => a.codigo)).toContain('PRECO_ABAIXO_CUSTO');
    const ok = await putItem(ownerC, osId, corpo.data.id, { precoUnitario: 200 });
    expect(json(ok).avisos ?? []).toEqual([]);
  });

  it('COMPRA_OS com produto: descrição e preço vêm do produto como sugestão e continuam editáveis', async () => {
    const p = await produto(ownerC, 'Peça sugestão', 11, 33, 0);
    const sem = await itemOk(ownerC, osId, compra({ produtoId: p, descricao: 'Descrição do item', precoUnitario: 45, custoUnitario: 12 }));
    expect(sem.data.descricao).toBe('Descrição do item');
    expect(num(sem.data.precoUnitario)).toBe(45); // o informado vale (não o precoVenda do produto)
    const alterado = await putItem(ownerC, osId, sem.data.id, { descricao: 'Outra', custoUnitario: 13, quantidade: 2 });
    expect(json(alterado).data.descricao).toBe('Outra');
    expect(num(json(alterado).data.custoUnitario)).toBe(13);
    expect(num(json(alterado).data.total)).toBe(90);
  });
});

describe('visibilidade do custo (W2-9), portal e desconto', () => {
  it('recepção e mecânico não recebem custoUnitario; dono e gerente recebem; fornecedor (nome) é visível', async () => {
    const forn = (await ownerC.call('/api/v1/fornecedores', { nome: `Forn visível ${RUN}` })).id;
    const { osId } = await ownerC.criarOsVazia();
    const it = await itemOk(ownerC, osId, compra({ fornecedorId: forn, custoUnitario: 61.4321 }));
    expect(num(it.data.custoUnitario)).toBe(61.4321);
    const gerente = (await managerC.buscarOs(osId)) as { itens: Array<{ custoUnitario?: unknown }> };
    expect(num(gerente.itens[0]!.custoUnitario)).toBe(61.4321);
    for (const quem of [recepC, mecC]) {
      const os = (await quem.buscarOs(osId)) as { itens: Array<Record<string, any>> };
      expect(JSON.stringify(os)).not.toContain('custoUnitario');
      expect(JSON.stringify(os)).not.toContain('61.4321');
      expect(os.itens[0]!.fornecedor.nome).toContain('Forn visível');
      expect(os.itens[0]!.origem).toBe('COMPRA_OS');
      const edicao = await putItem(quem, osId, it.data.id, { quantidade: 2 });
      expect(JSON.stringify(json(edicao))).not.toContain('custoUnitario');
    }
    // quem não vê custo edita sem apagar o custo que o dono informou
    const depois = (await ownerC.buscarOs(osId)) as { itens: Array<{ custoUnitario?: unknown }> };
    expect(num(depois.itens[0]!.custoUnitario)).toBe(61.4321);
  });

  it('portal do cliente: a peça comprada aparece como item normal, sem custo nem fornecedor', async () => {
    const { signJwt } = await import('../src/modules/portal/portal.jwt.js');
    const forn = (await ownerC.call('/api/v1/fornecedores', { nome: `Forn secreto ${RUN}` })).id;
    const { osId, clienteId } = await ownerC.criarOsVazia();
    await itemOk(ownerC, osId, compra({ fornecedorId: forn, custoUnitario: 77.7777, descricao: 'Peça do portal' }));
    const token = signJwt({ tenantSchema: TC, clienteId, telefone: '11999999999' }, process.env.JWT_PORTAL_SECRET!, 600);
    const res = await app.inject({ method: 'GET', url: `/api/v1/portal/os/${osId}`, headers: { authorization: `Bearer ${token}` } });
    expect(res.statusCode, res.payload).toBe(200);
    expect(res.payload).toContain('Peça do portal');
    for (const proibido of ['custo', 'Forn secreto', '77.7777', 'fornecedor', 'origem']) {
      expect(res.payload.toLowerCase()).not.toContain(proibido.toLowerCase());
    }
  });

  it('limite de desconto de peças vale para COMPRA_OS (como ESTOQUE)', async () => {
    await ownerC.call('/api/v1/configuracoes', { limiteDescontoPecas: 10 }, 'PUT');
    const { osId } = await ownerC.criarOsVazia();
    const acima = await addItem(recepC, osId, compra({ desconto: 0.5 }));
    expect(acima.statusCode).toBe(422);
    const dentro = await addItem(recepC, osId, compra({ desconto: 0.05 }));
    expect(dentro.statusCode, dentro.payload).toBe(200);
    // CLIENTE segue fora do limite (valor zerado)
    const p = await produto(ownerC, 'Peça cliente limite', 5, 10, 0);
    const cliente = await addItem(recepC, osId, { tipo: 'PECA', produtoId: p, origem: 'CLIENTE', descricao: 'x', precoUnitario: 0, desconto: 0.5 });
    expect(cliente.statusCode, cliente.payload).toBe(200);
    await ownerC.call('/api/v1/configuracoes', { limiteDescontoPecas: null }, 'PUT');
  });
});
