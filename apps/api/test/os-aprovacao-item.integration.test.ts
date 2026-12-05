import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { FastifyInstance } from 'fastify';

import { addDias, hoje, json, makeApi, sufixo } from './helpers/api.js';
import { migrar } from './helpers/tenants.js';

// W1-7 — aprovação por item do orçamento (j-20261205-9r). Dois schemas próprios para totais exatos.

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
const T1 = `tenant_aprov_a_${RUN}`;
const T2 = `tenant_aprov_b_${RUN}`;

let app: FastifyInstance;
const de = (role: string, schema: string) =>
  makeApi(() => app, { authorization: `Bearer teste:${role}:${schema}` });
const api = de('owner', T1);
const outro = de('owner', T2);

beforeAll(async () => {
  migrar(T1);
  migrar(T2);
  app = (await import('../src/server.js')).app;
  await app.ready();
}, 120000);
afterAll(async () => {
  await app?.close();
});

const prisma = async (schema = T1) => (await import('../src/lib/prisma-tenant.js')).getPrismaClient(schema);

async function portal(clienteId: string, schema = T1) {
  const { signJwt } = await import('../src/modules/portal/portal.jwt.js');
  const token = signJwt({ tenantSchema: schema, clienteId, telefone: '11999999999' }, process.env.JWT_PORTAL_SECRET!, 600);
  const headers = { authorization: `Bearer ${token}` };
  return {
    ver: (osId: string) => app.inject({ method: 'GET', url: `/api/v1/portal/os/${osId}`, headers }),
    aprovar: (osId: string, body?: unknown) =>
      app.inject({ method: 'POST', url: `/api/v1/portal/os/${osId}/aprovar`, headers, payload: body as any }),
  };
}

const alternar = (osId: string, itemId: string, aprovado: unknown, quem = api) =>
  app.inject({
    method: 'PATCH',
    url: `/api/v1/os/${osId}/itens/${itemId}/aprovacao`,
    headers: { authorization: `Bearer teste:owner:${quem === api ? T1 : T2}` },
    payload: { aprovado },
  });

const estoqueDe = async (produtoId: string) =>
  Number((await (await prisma()).produto.findUniqueOrThrow({ where: { id: produtoId } })).estoque);

async function criarPeca(precoVenda: number, precoCompra: number) {
  const p = await api.call('/api/v1/estoque/produtos', {
    nome: `Peça ${sufixo()}`,
    categoria: 'PECA',
    precoCompra,
    precoVenda,
  });
  await api.call('/api/v1/estoque/movimentacoes', {
    produtoId: p.id,
    tipo: 'ENTRADA',
    quantidade: 10,
    custo: precoCompra,
    motivo: 'Entrada de teste',
  });
  return p.id as string;
}

/** OS aguardando aprovação: peça A R$ 200, peça B R$ 100 e mão de obra R$ 300 (num grupo). Total 600. */
async function orcamento() {
  const base = await api.criarOsVazia();
  const mecanico = await api.call('/api/v1/funcionarios', {
    nome: `Mec ${sufixo()}`,
    tipoComissao: 'PERCENTUAL',
    percentualComissao: 0.1,
  });
  const produtoA = await criarPeca(200, 80);
  const produtoB = await criarPeca(100, 40);
  const grupo = await api.call(`/api/v1/os/${base.osId}/grupos`, { nome: 'Revisão' });
  const peca = (produtoId: string, descricao: string) =>
    api.call(`/api/v1/os/${base.osId}/itens`, {
      tipo: 'PECA',
      produtoId,
      descricao,
      grupoId: grupo.id,
      quantidade: 1,
      precoUnitario: 0,
    });
  const a = await peca(produtoA, 'Peça controlada A');
  const b = await peca(produtoB, 'Peça B');
  const tipo = await api.criarTipoServico();
  const mo = await api.call(`/api/v1/os/${base.osId}/itens`, {
    tipo: 'MAO_OBRA',
    tipoServicoId: tipo.id,
    descricao: 'Troca',
    funcionarioId: mecanico.id,
    grupoId: grupo.id,
    quantidade: 1,
    precoUnitario: 300,
  });
  await api.transitar(base.osId, 'AGUARDANDO_APROVACAO');
  return { ...base, a, b, mo, grupoId: grupo.id as string, produtoA, produtoB, mecanicoId: mecanico.id as string };
}

const totais = async (osId: string) => {
  const os = await api.buscarOs(osId);
  return {
    total: Number(os.total),
    pecas: Number(os.totalPecas),
    maoObra: Number(os.totalMaoObra),
    grupo: Number(os.grupos[0]?.subtotal ?? 0),
    status: os.status as string,
    itens: Object.fromEntries(os.itens.map((i: any) => [i.id, i])) as Record<string, any>,
  };
};

describe('portal — cliente aprova só parte do orçamento', () => {
  it('recusado sai do total, do estoque, da comissão, do título e dos relatórios', async () => {
    const o = await orcamento();
    const cliente = await portal(o.clienteId);
    await (await prisma()).usuario.create({
      data: { clerkId: `dono-${sufixo()}`, nome: 'Dono', email: `dono-${sufixo()}@teste.local`, role: 'OWNER' },
    });

    const visto = json(await cliente.ver(o.osId)).data;
    expect(visto.itens.map((i: any) => [i.id, i.aprovado, Number(i.total)])).toEqual([
      [o.a.id, true, 200],
      [o.b.id, true, 100],
      [o.mo.id, true, 300],
    ]);
    expect(Number(visto.desconto)).toBe(0);

    // Recusa a peça controlada A (R$ 200).
    const res = await cliente.aprovar(o.osId, { itensAprovados: [o.b.id, o.mo.id] });
    expect(res.statusCode, res.payload).toBe(200);

    const t = await totais(o.osId);
    expect(t).toMatchObject({ status: 'APROVADA', total: 400, pecas: 100, maoObra: 300, grupo: 400 });
    expect(t.itens[o.a.id]).toMatchObject({ aprovado: false, aprovadoPor: `cliente:${o.clienteId}` });
    expect(t.itens[o.a.id].aprovadoAlteradoEm).toBeTruthy();
    expect(t.itens[o.b.id]).toMatchObject({ aprovado: true, aprovadoPor: null });

    const notif = await (await prisma()).notificacao.findFirst({
      where: { tipo: 'ORCAMENTO_APROVADO', link: `/os/${o.osId}` },
    });
    expect(notif?.mensagem).toContain('1 item recusado');

    // O contrato lista o item como não aprovado, sem somar.
    const contrato = await api.call(`/api/v1/os/${o.osId}/contrato/gerar`, {});
    expect(JSON.stringify(contrato)).toContain('Peça controlada A (não aprovado)');

    await api.transitar(o.osId, 'EM_EXECUCAO');
    await api.transitar(o.osId, 'PRONTA');
    // Pagamento/título limitado ao total aprovado.
    const forma = await api.formaPix();
    const demais = await api.raw('POST', `/api/v1/os/${o.osId}/pagamentos`, { formaPagamentoId: forma.id, valor: 600 });
    expect(demais.statusCode, demais.payload).toBe(422);
    const pag = await api.call(`/api/v1/os/${o.osId}/pagamentos`, { formaPagamentoId: forma.id, valor: 400 });
    expect(pag.titulos.reduce((s: number, x: any) => s + Number(x.valor), 0)).toBe(400);
    await api.call(`/api/v1/os/${o.osId}/faturar`, {});
    await api.transitar(o.osId, 'ENTREGUE', { kmSaida: 1100 });

    expect(await estoqueDe(o.produtoA)).toBe(10);
    expect(await estoqueDe(o.produtoB)).toBe(9);

    const comissoes = await (await prisma()).comissao.findMany({ where: { ordemServicoId: o.osId } });
    expect(comissoes.map((c) => Number(c.base))).toEqual([300]);

    const qs = `de=${addDias(hoje(), -30)}&ate=${addDias(hoje(), 2)}`;
    const dre = (await api.get(`/api/v1/relatorios/dre?${qs}`)).data;
    expect(dre).toMatchObject({ receitaLiquida: 400, custoMercadorias: 40 });
    const prod = (await api.get(`/api/v1/relatorios/produtividade?${qs}&funcionarioId=${o.mecanicoId}`)).data;
    expect(prod[0]).toMatchObject({ receitaTotal: 300, totalComissoes: 30 });
    const iso = `periodo=personalizado&de=${addDias(hoje(), -30)}T00:00:00.000Z&ate=${addDias(hoje(), 2)}T23:59:59.999Z`;
    const dash = (await api.get(`/api/v1/dashboard/gerencial?${iso}`)).data;
    expect(dash.receitaPorDia.reduce((s: number, d: any) => s + d.total, 0)).toBe(400);
    expect(dash.receitaPorDia.reduce((s: number, d: any) => s + d.pecas, 0)).toBe(100);
  });

  it('mão de obra recusada não gera comissão, nem conta em produtividade e dashboard', async () => {
    const o = await orcamento();
    const res = await (await portal(o.clienteId)).aprovar(o.osId, { itensAprovados: [o.a.id] });
    expect(res.statusCode, res.payload).toBe(200);
    await api.entregar(o.osId);

    expect(await (await prisma()).comissao.count({ where: { ordemServicoId: o.osId } })).toBe(0);
    const qs = `de=${addDias(hoje(), -30)}&ate=${addDias(hoje(), 2)}&funcionarioId=${o.mecanicoId}`;
    const prod = (await api.get(`/api/v1/relatorios/produtividade?${qs}`)).data;
    expect(prod[0]).toMatchObject({ totalOs: 0, receitaTotal: 0, totalComissoes: 0 });
    const iso = `periodo=personalizado&de=${addDias(hoje(), -29)}T00:00:00.000Z&ate=${addDias(hoje(), 2)}T23:59:59.999Z`;
    const dash = (await api.get(`/api/v1/dashboard/gerencial?${iso}`)).data;
    const mecanico = await (await prisma()).funcionario.findUniqueOrThrow({ where: { id: o.mecanicoId } });
    expect(dash.porTecnico.find((t: any) => t.nome === mecanico.nome)).toBeUndefined();
    const func = (await api.get(`/api/v1/funcionarios/${o.mecanicoId}`)).data;
    expect(func.produtividade.osConcluidasNoMes).toBe(0);
  });

  it('lista vazia é 400, id de outra OS é 400 e nada muda; sem lista aprova todos', async () => {
    const o = await orcamento();
    const alheia = await orcamento();
    const cliente = await portal(o.clienteId);

    expect((await cliente.aprovar(o.osId, { itensAprovados: [] })).statusCode).toBe(400);
    const estranho = await cliente.aprovar(o.osId, { itensAprovados: [o.a.id, alheia.a.id] });
    expect(estranho.statusCode, estranho.payload).toBe(400);
    expect(await totais(o.osId)).toMatchObject({ status: 'AGUARDANDO_APROVACAO', total: 600 });

    // Um item reprovado pela equipe volta a ser aprovado pelo cliente antigo (sem corpo).
    expect((await alternar(o.osId, o.a.id, false)).statusCode).toBe(200);
    const res = await cliente.aprovar(o.osId);
    expect(res.statusCode, res.payload).toBe(200);
    expect(await totais(o.osId)).toMatchObject({ status: 'APROVADA', total: 600 });
    expect((await totais(alheia.osId)).total).toBe(600);
  });
});

describe('equipe alterna a aprovação do item', () => {
  it('aprovado → reprovado → aprovado devolve o total original e registra quem', async () => {
    const o = await orcamento();
    await api.call(`/api/v1/os/${o.osId}`, { desconto: 0.1 }, 'PUT');

    const off = await alternar(o.osId, o.mo.id, false);
    expect(off.statusCode, off.payload).toBe(200);
    let t = await totais(o.osId);
    expect(t).toMatchObject({ total: 270, maoObra: 0, grupo: 300 });
    expect(t.itens[o.mo.id].aprovado).toBe(false);
    expect(t.itens[o.mo.id].aprovadoPor).toBe('teste-owner');
    expect(Number(t.itens[o.mo.id].total)).toBe(300);

    // Editar o item não o reaprova.
    await api.call(`/api/v1/os/${o.osId}/itens/${o.mo.id}`, { descricao: 'Troca completa' }, 'PUT');
    expect((await totais(o.osId)).total).toBe(270);

    expect((await alternar(o.osId, o.mo.id, true)).statusCode).toBe(200);
    t = await totais(o.osId);
    expect(t).toMatchObject({ total: 540, maoObra: 300, grupo: 600 });
  });

  it('em OS PRONTA a comissão acompanha; com pagamento lançado, 422 e nada muda', async () => {
    const o = await orcamento();
    await api.transitar(o.osId, 'APROVADA');
    await api.transitar(o.osId, 'EM_EXECUCAO');
    await api.transitar(o.osId, 'PRONTA');
    const comissoes = async () => (await prisma()).comissao.count({ where: { ordemServicoId: o.osId } });
    expect((await alternar(o.osId, o.mo.id, false)).statusCode).toBe(200);
    expect(await comissoes()).toBe(0);
    expect((await alternar(o.osId, o.mo.id, true)).statusCode).toBe(200);
    expect(await comissoes()).toBe(1);

    const forma = await api.formaPix();
    await api.call(`/api/v1/os/${o.osId}/pagamentos`, { formaPagamentoId: forma.id, valor: 100 });
    const res = await alternar(o.osId, o.mo.id, false);
    expect(res.statusCode, res.payload).toBe(422);
    expect((await totais(o.osId)).itens[o.mo.id].aprovado).toBe(true);
  });

  it('OS cancelada recusa; corpo inválido é 400; item de outra OS é 404', async () => {
    const o = await orcamento();
    const alheia = await orcamento();
    expect((await alternar(o.osId, alheia.a.id, false)).statusCode).toBe(404);
    expect((await alternar(o.osId, o.a.id, 'nao')).statusCode).toBe(400);
    await api.transitar(o.osId, 'CANCELADA');
    expect((await alternar(o.osId, o.a.id, false)).statusCode).toBe(422);
  });

  it('papel sem os:write não alterna', async () => {
    const o = await orcamento();
    const res = await app.inject({
      method: 'PATCH',
      url: `/api/v1/os/${o.osId}/itens/${o.a.id}/aprovacao`,
      headers: { authorization: `Bearer teste:customer:${T1}` },
      payload: { aprovado: false },
    });
    expect(res.statusCode).toBe(403);
  });

  it('isolamento: outra oficina não vê nem altera o item', async () => {
    const o = await orcamento();
    expect((await alternar(o.osId, o.a.id, false, outro)).statusCode).toBe(404);
    expect((await (await portal(o.clienteId, T2)).aprovar(o.osId)).statusCode).toBe(404);
    expect((await totais(o.osId)).itens[o.a.id].aprovado).toBe(true);
  });
});

describe('configuração itensNascemAprovados', () => {
  it('padrão é true; com false o item novo nasce reprovado e fora do total, só naquela oficina', async () => {
    expect((await api.get('/api/v1/configuracoes')).data.itensNascemAprovados).toBe(true);
    await api.call('/api/v1/configuracoes', { itensNascemAprovados: false }, 'PUT');
    try {
      const { osId } = await api.criarOsVazia();
      const item = await api.adicionarMaoObra(osId, 150);
      expect(item.aprovado).toBe(false);
      expect(Number((await api.buscarOs(osId)).total)).toBe(0);

      const naOutra = await outro.criarOsVazia();
      expect((await outro.adicionarMaoObra(naOutra.osId, 150)).aprovado).toBe(true);
      expect(Number((await outro.buscarOs(naOutra.osId)).total)).toBe(150);
    } finally {
      await api.call('/api/v1/configuracoes', { itensNascemAprovados: true }, 'PUT');
    }
  });
});
