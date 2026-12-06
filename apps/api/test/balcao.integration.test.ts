import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { FastifyInstance } from 'fastify';

import { addDias, hoje, json, makeApi, sufixo } from './helpers/api.js';
import { migrar } from './helpers/tenants.js';

// W1-11 — venda de balcão (j-20261205-w3). Tenants próprios: o DRE e os saldos não se misturam com as
// outras suítes.

vi.mock('@clerk/backend', () => ({
  async verifyToken(token: string) {
    const [prefixo, role, schema, sub] = String(token).split(':');
    if (prefixo !== 'teste') throw new Error('token inválido (stub de teste)');
    return { sub: sub ?? `teste-${role}`, role, tenantSchema: schema, tenantId: schema };
  },
}));
process.env.CLERK_JWT_KEY = 'chave-falsa-de-teste';
process.env.JWT_PORTAL_SECRET = 'segredo-descartavel-de-teste';

const RUN = sufixo();
const T1 = `tenant_balcao_a_${RUN}`;
const T2 = `tenant_balcao_b_${RUN}`;

let app: FastifyInstance;
const de = (role: string, schema = T1) => makeApi(() => app, { authorization: `Bearer teste:${role}:${schema}` });
const owner = de('owner');
const manager = de('manager');
const recep = de('receptionist');
const mecanico = de('mechanic');
const ownerT2 = de('owner', T2);

const prisma = async (schema = T1) => (await import('../src/lib/prisma-tenant.js')).getPrismaClient(schema);

const V = '/api/v1/balcao/vendas';
let vendedorId: string; // funcionário ligado à recepção (comissão 10%)
let recepUsuarioId: string;

beforeAll(async () => {
  migrar(T1);
  migrar(T2);
  app = (await import('../src/server.js')).app;
  await app.ready();
  const db = await prisma(T1);
  const f = await db.funcionario.create({
    data: { nome: `Vendedor ${sufixo()}`, tipoComissao: 'PERCENTUAL', percentualComissao: 0.1 },
  });
  vendedorId = f.id;
  const u = await db.usuario.create({
    data: {
      clerkId: 'teste-receptionist',
      nome: 'Recepção Balcão',
      email: `recep-${sufixo()}@teste.local`,
      role: 'RECEPTIONIST',
      funcionarioId: f.id,
    },
  });
  recepUsuarioId = u.id;
  await db.usuario.create({
    data: { clerkId: 'teste-manager', nome: 'Gerente', email: `ger-${sufixo()}@teste.local`, role: 'MANAGER' },
  });
}, 180000);

afterAll(async () => {
  await app?.close();
});

beforeEach(async () => {
  await owner.call('/api/v1/configuracoes', { limiteDescontoPecas: null, limiteDescontoServicos: null }, 'PUT');
  await owner.call(`/api/v1/usuarios/${recepUsuarioId}/limites-desconto`, { limiteDescontoPecas: null }, 'PUT');
});

/** Produto com estoque inicial (entrada) — custo = precoCompra. */
async function peca(precoVenda: number, precoCompra: number, estoque = 10, api = owner) {
  const p = await api.call('/api/v1/estoque/produtos', {
    nome: `Peça balcão ${sufixo()}`,
    categoria: 'PECA',
    precoCompra,
    precoVenda,
  });
  if (estoque > 0) {
    await api.call('/api/v1/estoque/movimentacoes', { produtoId: p.id, tipo: 'ENTRADA', quantidade: estoque });
  }
  return p.id as string;
}

async function estoqueDe(produtoId: string, api = owner) {
  return Number((await api.get(`/api/v1/estoque/produtos/${produtoId}`)).data.produto.estoque);
}

async function venda(itens: Array<{ produtoId: string; quantidade: number; desconto?: number }>, extra = {}, api = recep) {
  const v = await api.call(V, extra);
  for (const i of itens) await api.call(`${V}/${v.id}/itens`, i);
  return (await api.get(`${V}/${v.id}`)).data;
}

const formaCredito = () =>
  owner.criarForma({ tipo: 'CREDITO', maxParcelas: 12, diasPrimeiroVencimento: 30, intervaloDias: 30, baixaAutomatica: false });
const formaDinheiro = () =>
  owner.criarForma({ tipo: 'DINHEIRO', maxParcelas: 1, diasPrimeiroVencimento: 0, intervaloDias: 30, baixaAutomatica: false });
const formaPix = () => owner.formaPix();

const titulosDaVenda = async (vendaId: string, api = owner) =>
  (await api.get(`/api/v1/financeiro/titulos?vendaId=${vendaId}&pageSize=50`)).data as any[];

const mes = hoje().slice(0, 7);
function ultimoDiaDoMes(m: string) {
  const [ano, mm] = m.split('-').map(Number) as [number, number];
  return new Date(Date.UTC(ano, mm, 0)).toISOString().slice(0, 10);
}
const dre = async (api = owner) => (await api.get(`/api/v1/relatorios/dre?de=${mes}-01&ate=${ultimoDiaDoMes(mes)}`)).data;

describe('rascunho', () => {
  it('cria com número sequencial, responsável = usuário logado, preço copiado do PV e totais', async () => {
    const a = await peca(100, 40);
    const v = await venda([{ produtoId: a, quantidade: 2, desconto: 0.1 }], { observacoes: 'balcão' });
    expect(v.numero).toMatch(/^VD-\d{4}$/);
    expect(v.situacao).toBe('RASCUNHO');
    expect(v.cliente).toBeNull();
    expect(v.responsavel).toEqual({ id: recepUsuarioId, nome: 'Recepção Balcão' });
    expect(v.funcionario?.id).toBe(vendedorId);
    expect(v.itens[0].precoUnitario).toBe('100.00');
    expect(v.itens[0].total).toBe('180.00');
    expect(v.total).toBe('180.00');
    // Rascunho não baixa estoque.
    expect(await estoqueDe(a)).toBe(10);
  });

  it('edita item e desconto geral, exclui (lógico) só rascunho', async () => {
    const a = await peca(50, 20);
    const v = await venda([{ produtoId: a, quantidade: 1 }]);
    await recep.call(`${V}/${v.id}/itens/${v.itens[0].id}`, { quantidade: 4 }, 'PUT');
    const editada = await recep.call(`${V}/${v.id}`, { desconto: 0.05 }, 'PUT');
    expect(editada.totalBruto).toBe('200.00');
    expect(editada.total).toBe('190.00');
    await recep.call(`${V}/${v.id}`, undefined, 'DELETE');
    expect((await recep.raw('GET', `${V}/${v.id}`)).statusCode).toBe(404);
  });

  it('item precisa de produto existente (404) e só peça do estoque', async () => {
    const v = await recep.call(V, {});
    const res = await recep.raw('POST', `${V}/${v.id}/itens`, { produtoId: crypto.randomUUID(), quantidade: 1 });
    expect(res.statusCode).toBe(404);
  });
});

describe('limites de desconto (W1-8)', () => {
  it('limite do usuário barra a recepção; dono é livre', async () => {
    const a = await peca(100, 40);
    await owner.call(`/api/v1/usuarios/${recepUsuarioId}/limites-desconto`, { limiteDescontoPecas: 10 }, 'PUT');
    const v = await recep.call(V, {});
    const res = await recep.raw('POST', `${V}/${v.id}/itens`, { produtoId: a, quantidade: 1, desconto: 0.15 });
    expect(res.statusCode).toBe(422);
    expect(json(res).error.message).toMatch(/limite do usuário/);
    const vo = await owner.call(V, {});
    expect((await owner.raw('POST', `${V}/${vo.id}/itens`, { produtoId: a, quantidade: 1, desconto: 0.5 })).statusCode).toBe(200);
  });

  it('limite do cliente vale quando há cliente', async () => {
    const a = await peca(100, 40);
    const cliente = await owner.criarCliente({ limiteDescontoPecas: 5 });
    const v = await recep.call(V, { clienteId: cliente.id });
    const res = await recep.raw('POST', `${V}/${v.id}/itens`, { produtoId: a, quantidade: 1, desconto: 0.08 });
    expect(res.statusCode).toBe(422);
    expect(json(res).error.message).toMatch(/limite do cliente/);
  });

  it('teto vale sobre o efetivo (item + geral)', async () => {
    const a = await peca(100, 40);
    await owner.call('/api/v1/configuracoes', { limiteDescontoPecas: 15 }, 'PUT');
    const v = await venda([{ produtoId: a, quantidade: 1, desconto: 0.1 }]);
    const res = await recep.raw('PUT', `${V}/${v.id}`, { desconto: 0.1 }); // 19% efetivo
    expect(res.statusCode).toBe(422);
    expect(json(res).error.message).toMatch(/efetivo/);
  });

  it('M1 (rodada 2): trocar para cliente com limite menor confere os descontos já gravados nos itens', async () => {
    const a = await peca(100, 40);
    const cliente = await owner.criarCliente({ limiteDescontoPecas: 5 });
    const v = await venda([{ produtoId: a, quantidade: 1, desconto: 0.2 }]); // sem cliente, sem limite
    const res = await recep.raw('PUT', `${V}/${v.id}`, { clienteId: cliente.id });
    expect(res.statusCode, res.payload).toBe(422);
    expect(json(res).error.message).toMatch(/limite do cliente/);
    const depois = (await recep.get(`${V}/${v.id}`)).data;
    expect(depois.cliente).toBeNull();
    expect(depois.total).toBe('80.00');
    // Dono segue livre.
    const vo = await venda([{ produtoId: a, quantidade: 1, desconto: 0.2 }], {}, owner);
    expect((await owner.raw('PUT', `${V}/${vo.id}`, { clienteId: cliente.id })).statusCode).toBe(200);
  });

  it('M1 (rodada 2): finalizar repete a checagem — limite do cliente reduzido depois do item → 422', async () => {
    const a = await peca(100, 40);
    const pix = await formaPix();
    const cliente = await owner.criarCliente();
    const v = await venda([{ produtoId: a, quantidade: 1, desconto: 0.2 }], { clienteId: cliente.id });
    await owner.call(`/api/v1/clientes/${cliente.id}`, { limiteDescontoPecas: 5 }, 'PUT');
    const res = await recep.raw('POST', `${V}/${v.id}/finalizar`, { pagamentos: [{ formaPagamentoId: pix.id, valor: 80 }] });
    expect(res.statusCode, res.payload).toBe(422);
    expect(json(res).error.message).toMatch(/limite do cliente/);
    expect(await estoqueDe(a)).toBe(10);
    expect(await titulosDaVenda(v.id)).toHaveLength(0);
    // Dono finaliza a mesma venda (livre).
    expect((await owner.raw('POST', `${V}/${v.id}/finalizar`, { pagamentos: [{ formaPagamentoId: pix.id, valor: 80 }] })).statusCode).toBe(200);
  });

  it('GET de limites mostra o que vale para quem está logado', async () => {
    await owner.call('/api/v1/configuracoes', { limiteDescontoPecas: 12 }, 'PUT');
    const l = (await recep.get('/api/v1/balcao/limites-desconto')).data;
    expect(l.pecas).toEqual({ limite: 12, fonte: 'oficina' });
    expect((await owner.get('/api/v1/balcao/limites-desconto')).data.pecas).toBeNull();
  });
});

describe('finalizar', () => {
  it('aceite: 2 peças com cliente em 3 parcelas — estoque com custo, 3 títulos, visão, comissão e baixa', async () => {
    const a = await peca(100, 40);
    const b = await peca(50, 20);
    const cliente = await owner.criarCliente();
    const credito = await formaCredito();
    const v = await venda(
      [
        { produtoId: a, quantidade: 2 },
        { produtoId: b, quantidade: 1 },
      ],
      { clienteId: cliente.id },
    );
    expect(v.total).toBe('250.00');

    const fin = await recep.call(`${V}/${v.id}/finalizar`, {
      pagamentos: [{ formaPagamentoId: credito.id, valor: 250, parcelas: 3 }],
    });
    expect(fin.situacao).toBe('FINALIZADA');
    expect(fin.finalizadaEm).toBeTruthy();

    expect(await estoqueDe(a)).toBe(8);
    expect(await estoqueDe(b)).toBe(9);
    const db = await prisma();
    const saidas = await db.movimentacaoEstoque.findMany({ where: { vendaId: v.id, tipo: 'SAIDA' } });
    expect(saidas.map((s) => [s.produtoId, s.quantidade.toNumber(), s.custo?.toNumber()]).sort()).toEqual(
      [
        [a, 2, 40],
        [b, 1, 20],
      ].sort(),
    );

    const titulos = await titulosDaVenda(v.id);
    expect(titulos).toHaveLength(3);
    expect(titulos.map((t) => t.valor)).toEqual(['83.34', '83.33', '83.33']);
    expect(titulos.every((t) => t.situacao === 'ABERTO' && t.clienteId === cliente.id && t.ordemServicoId === null)).toBe(
      true,
    );
    expect(titulos[0].venda).toEqual({ id: v.id, numero: v.numero });
    expect(titulos[0].vencimento).toBe(addDias(hoje(), 30));

    // Contas a receber (sem filtro de venda) e Visão financeira do mês do 1º vencimento.
    const doCliente = (await owner.get(`/api/v1/financeiro/titulos?clienteId=${cliente.id}`)).data;
    expect(doCliente).toHaveLength(3);
    const mesVenc = titulos[0].vencimento.slice(0, 7);
    const visao = (await owner.get(`/api/v1/financeiro/visao?mes=${mesVenc}`)).data;
    expect(Number(visao.receber.proximas)).toBeGreaterThanOrEqual(83.34);

    const com = (await owner.get(`/api/v1/funcionarios/${vendedorId}/comissoes?mes=${mes}`)).data as any[];
    const daVenda = com.filter((c) => c.venda?.id === v.id);
    expect(daVenda).toHaveLength(1);
    expect(Number(daVenda[0].valorCalculado)).toBe(25);
    expect(daVenda[0].ordemServico).toBeNull();

    const baixa = await recep.call(`/api/v1/financeiro/titulos/${titulos[0].id}/baixas`, {});
    expect(baixa.titulo.situacao).toBe('PAGO');
  });

  it('sem cliente: à vista com baixa imediata; parcelado 400; soma diferente do total 422', async () => {
    const a = await peca(30, 10);
    const dinheiro = await formaDinheiro();
    const credito = await formaCredito();

    const v1 = await venda([{ produtoId: a, quantidade: 1 }]);
    const parcelado = await recep.raw('POST', `${V}/${v1.id}/finalizar`, {
      pagamentos: [{ formaPagamentoId: credito.id, valor: 30, parcelas: 2 }],
    });
    expect(parcelado.statusCode).toBe(400);
    const soma = await recep.raw('POST', `${V}/${v1.id}/finalizar`, {
      pagamentos: [{ formaPagamentoId: dinheiro.id, valor: 29.99 }],
    });
    expect(soma.statusCode).toBe(422);
    expect((await recep.get(`${V}/${v1.id}`)).data.situacao).toBe('RASCUNHO');

    await recep.call(`${V}/${v1.id}/finalizar`, { pagamentos: [{ formaPagamentoId: dinheiro.id, valor: 30 }] });
    const [t] = await titulosDaVenda(v1.id);
    expect(t).toMatchObject({ situacao: 'PAGO', clienteId: null, valorPago: '30.00', vencimento: hoje(), pagoEm: hoje() });
  });

  it('venda sem itens não finaliza (422)', async () => {
    const dinheiro = await formaDinheiro();
    const v = await recep.call(V, {});
    const res = await recep.raw('POST', `${V}/${v.id}/finalizar`, { pagamentos: [{ formaPagamentoId: dinheiro.id, valor: 1 }] });
    expect(res.statusCode).toBe(422);
  });

  it('estoque insuficiente segue a regra da OS (422) e nada é gravado', async () => {
    const a = await peca(10, 5, 1);
    const dinheiro = await formaDinheiro();
    const v = await venda([{ produtoId: a, quantidade: 2 }]);
    const res = await recep.raw('POST', `${V}/${v.id}/finalizar`, { pagamentos: [{ formaPagamentoId: dinheiro.id, valor: 20 }] });
    expect(res.statusCode).toBe(422);
    expect(json(res).error.message).toMatch(/Estoque insuficiente/);
    expect(await titulosDaVenda(v.id)).toHaveLength(0);
    expect(await estoqueDe(a)).toBe(1);
  });

  it('venda finalizada não é editável', async () => {
    const a = await peca(10, 5);
    const pix = await formaPix();
    const v = await venda([{ produtoId: a, quantidade: 1 }]);
    await recep.call(`${V}/${v.id}/finalizar`, { pagamentos: [{ formaPagamentoId: pix.id, valor: 10 }] });
    expect((await recep.raw('PUT', `${V}/${v.id}`, { observacoes: 'x' })).statusCode).toBe(422);
    expect((await recep.raw('POST', `${V}/${v.id}/itens`, { produtoId: a, quantidade: 1 })).statusCode).toBe(422);
    expect((await recep.raw('DELETE', `${V}/${v.id}`)).statusCode).toBe(422);
  });

  it('corrida: duas finalizações simultâneas → uma só baixa e um só conjunto de títulos', async () => {
    const a = await peca(40, 10);
    const credito = await formaCredito();
    const cliente = await owner.criarCliente();
    const v = await venda([{ produtoId: a, quantidade: 1 }], { clienteId: cliente.id });
    const body = { pagamentos: [{ formaPagamentoId: credito.id, valor: 40, parcelas: 2 }] };
    const [r1, r2] = await Promise.all([
      recep.raw('POST', `${V}/${v.id}/finalizar`, body),
      recep.raw('POST', `${V}/${v.id}/finalizar`, body),
    ]);
    expect([r1.statusCode, r2.statusCode].sort()).toEqual([200, 422]);
    expect(await titulosDaVenda(v.id)).toHaveLength(2);
    expect(await estoqueDe(a)).toBe(9);
  });
});

describe('M2 (rodada 2): corrida da última unidade', () => {
  it('duas vendas de 1 un. sobre estoque 1, finalizadas em paralelo → uma 200, outra 422, estoque 0 (5 rodadas)', async () => {
    const dinheiro = await formaDinheiro();
    for (let rodada = 0; rodada < 5; rodada += 1) {
      const a = await peca(10, 5, 1);
      const v1 = await venda([{ produtoId: a, quantidade: 1 }]);
      const v2 = await venda([{ produtoId: a, quantidade: 1 }]);
      const body = { pagamentos: [{ formaPagamentoId: dinheiro.id, valor: 10 }] };
      const [r1, r2] = await Promise.all([
        recep.raw('POST', `${V}/${v1.id}/finalizar`, body),
        recep.raw('POST', `${V}/${v2.id}/finalizar`, body),
      ]);
      expect([r1.statusCode, r2.statusCode].sort(), `rodada ${rodada}`).toEqual([200, 422]);
      const recusada = r1.statusCode === 422 ? r1 : r2;
      expect(json(recusada).error.message).toMatch(/Estoque insuficiente/);
      expect(await estoqueDe(a), `rodada ${rodada}`).toBe(0);
    }
  });
});

describe('cancelar', () => {
  it('devolve estoque, cancela títulos (estornando a baixa do ato) e remove a comissão', async () => {
    const a = await peca(60, 25);
    const pix = await formaPix();
    const cliente = await owner.criarCliente();
    const v = await venda([{ produtoId: a, quantidade: 2 }], { clienteId: cliente.id });
    await recep.call(`${V}/${v.id}/finalizar`, { pagamentos: [{ formaPagamentoId: pix.id, valor: 120 }] });
    expect(await estoqueDe(a)).toBe(8);

    const c = await manager.call(`${V}/${v.id}/cancelar`, { motivo: 'cliente desistiu' });
    expect(c.situacao).toBe('CANCELADA');
    expect(c.motivoCancelamento).toBe('cliente desistiu');
    expect(await estoqueDe(a)).toBe(10);
    const t = await titulosDaVenda(v.id);
    expect(t.every((x) => x.situacao === 'CANCELADO')).toBe(true);
    const db = await prisma();
    expect(await db.comissao.count({ where: { vendaId: v.id } })).toBe(0);
    expect(await db.baixaTitulo.count({ where: { titulo: { vendaId: v.id }, estornadaEm: null } })).toBe(0);
    const estorno = await db.movimentacaoEstoque.findFirst({ where: { vendaId: v.id, tipo: 'ENTRADA' } });
    expect(estorno?.custo?.toNumber()).toBe(25);
  });

  it('com título baixado depois da venda → 422; recepção → 403; rascunho → 422', async () => {
    const a = await peca(60, 25);
    const credito = await formaCredito();
    const cliente = await owner.criarCliente();
    const v = await venda([{ produtoId: a, quantidade: 1 }], { clienteId: cliente.id });
    await recep.call(`${V}/${v.id}/finalizar`, { pagamentos: [{ formaPagamentoId: credito.id, valor: 60, parcelas: 2 }] });

    expect((await recep.raw('POST', `${V}/${v.id}/cancelar`, {})).statusCode).toBe(403);
    expect((await mecanico.raw('POST', `${V}/${v.id}/cancelar`, {})).statusCode).toBe(403);

    const [t1] = await titulosDaVenda(v.id);
    await recep.call(`/api/v1/financeiro/titulos/${t1.id}/baixas`, { valor: 10 });
    const res = await owner.raw('POST', `${V}/${v.id}/cancelar`, {});
    expect(res.statusCode).toBe(422);
    expect(json(res).error.message).toMatch(/baixa/);

    const rascunho = await recep.call(V, {});
    expect((await owner.raw('POST', `${V}/${rascunho.id}/cancelar`, {})).statusCode).toBe(422);
  });
});

describe('DRE / CMV', () => {
  it('inclui a venda finalizada (receita pela finalização, CMV pelas saídas) e exclui a cancelada', async () => {
    const a = await peca(100, 40);
    const pix = await formaPix();
    const antes = await dre();
    const v = await venda([{ produtoId: a, quantidade: 1 }]);
    await recep.call(`${V}/${v.id}/finalizar`, { pagamentos: [{ formaPagamentoId: pix.id, valor: 100 }] });
    const depois = await dre();
    expect(depois.brutoVendas - antes.brutoVendas).toBe(100);
    expect(depois.receitaLiquida - antes.receitaLiquida).toBe(100);
    expect(depois.custoMercadorias - antes.custoMercadorias).toBe(40);
    expect(depois.brutoPecas).toBe(antes.brutoPecas); // peças da OS não mudam

    await manager.call(`${V}/${v.id}/cancelar`, {});
    const cancelada = await dre();
    expect(cancelada.receitaLiquida).toBe(antes.receitaLiquida);
    expect(cancelada.custoMercadorias).toBe(antes.custoMercadorias);
  });
});

describe('produtividade de mão de obra (D-W111-8: não muda)', () => {
  it('comissão de venda de balcão não entra no total de comissões da produtividade', async () => {
    const a = await peca(100, 40);
    const pix = await formaPix();
    const url = `/api/v1/relatorios/produtividade?de=${mes}-01&ate=${ultimoDiaDoMes(mes)}&funcionarioId=${vendedorId}`;
    const antes = (await owner.get(url)).data[0];
    const v = await venda([{ produtoId: a, quantidade: 1 }]);
    await recep.call(`${V}/${v.id}/finalizar`, { pagamentos: [{ formaPagamentoId: pix.id, valor: 100 }] });
    const depois = (await owner.get(url)).data[0];
    expect(depois.totalComissoes).toBe(antes.totalComissoes);
    expect(depois.receitaTotal).toBe(antes.receitaTotal);
  });
});

describe('DRE / desconto geral', () => {
  it('vendas brutas − descontos = líquida', async () => {
    const a = await peca(100, 40);
    const pix = await formaPix();
    const antes = await dre();
    const v = await venda([{ produtoId: a, quantidade: 1 }], { desconto: 0.1 }, owner);
    await owner.call(`${V}/${v.id}/finalizar`, { pagamentos: [{ formaPagamentoId: pix.id, valor: 90 }] });
    const depois = await dre();
    expect(depois.brutoVendas - antes.brutoVendas).toBe(100);
    expect(depois.descontosConcedidos - antes.descontosConcedidos).toBe(10);
    expect(depois.receitaLiquida - antes.receitaLiquida).toBe(90);
  });
});

describe('listagem, permissões e tenants', () => {
  it('lista por situação/período com totais', async () => {
    const a = await peca(20, 5);
    const pix = await formaPix();
    const v = await venda([{ produtoId: a, quantidade: 1 }]);
    await recep.call(`${V}/${v.id}/finalizar`, { pagamentos: [{ formaPagamentoId: pix.id, valor: 20 }] });
    const r = await recep.get(`${V}?situacao=FINALIZADA&de=${hoje()}&ate=${hoje()}&pageSize=200`);
    expect(r.data.some((x: any) => x.id === v.id)).toBe(true);
    expect(r.data.every((x: any) => x.situacao === 'FINALIZADA')).toBe(true);
    expect(r.totais.quantidade).toBe(r.meta.total);
    expect(Number(r.totais.total)).toBeGreaterThanOrEqual(20);
  });

  it('mecânico só lê', async () => {
    expect((await mecanico.raw('GET', V)).statusCode).toBe(200);
    expect((await mecanico.raw('POST', V, {})).statusCode).toBe(403);
  });

  it('isolamento entre tenants', async () => {
    const v = await recep.call(V, {});
    expect((await ownerT2.raw('GET', `${V}/${v.id}`)).statusCode).toBe(404);
    expect((await ownerT2.get(V)).data).toHaveLength(0);
  });
});
