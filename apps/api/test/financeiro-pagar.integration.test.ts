import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';

import { addDias, hoje, json, makeApi, sufixo } from './helpers/api.js';

// Contas a pagar manual (j-20261205-y3).

let app: FastifyInstance;
const api = makeApi(() => app);
let custoFixo: string;

beforeAll(async () => {
  const serverMod = await import('../src/server.js');
  app = serverMod.app;
  await app.ready();
  // O CI só aplica as migrações: o próprio teste garante o seed padrão (idempotente).
  const { seedFinanceiroPadrao } = await import('../src/modules/financeiro/financeiro.seed.js');
  const { getPrismaClient } = await import('../src/lib/prisma-tenant.js');
  await seedFinanceiroPadrao(getPrismaClient(process.env.DEV_TENANT_SCHEMA ?? 'public'), 'teste');
  const categorias = (await api.get('/api/v1/financeiro/categorias')).data;
  custoFixo = categorias.find((c: { titulo: string }) => c.titulo === 'Custo fixo').id;
}, 30000);

afterAll(async () => {
  await app.close();
});

type Titulo = {
  id: string;
  lancamentoId: string;
  numeroParcela: number;
  totalParcelas: number | null;
  valor: string;
  valorPago: string;
  valorAberto: string;
  vencimento: string;
  dataCompetencia: string;
  situacao: string;
  status: string;
  baixas: Array<{ id: string; totalPago: string; estornadaEm: string | null }>;
  categoria: { titulo: string };
};

const base = (extra: Record<string, unknown> = {}) => ({
  descricao: `Despesa ${sufixo()}`,
  categoriaId: custoFixo,
  valor: 100,
  dataCompetencia: hoje(),
  vencimento: hoje(),
  modo: 'AVISTA',
  ...extra,
});

async function lancar(extra: Record<string, unknown> = {}) {
  return (await api.call('/api/v1/financeiro/despesas', base(extra))) as { id: string; titulos: Titulo[] };
}

async function titulo(id: string) {
  return (await api.get(`/api/v1/financeiro/titulos-pagar/${id}`)).data as Titulo;
}

const ordenados = (t: Titulo[]) => [...t].sort((a, b) => a.numeroParcela - b.numeroParcela);

async function doLancamento(lancamentoId: string, categoriaId = custoFixo) {
  const res = await api.get(`/api/v1/financeiro/titulos-pagar?categoriaId=${categoriaId}&pageSize=200&lancamentoId=${lancamentoId}`);
  return ordenados(res.data as Titulo[]);
}

describe('Categorias', () => {
  it('o seed traz as categorias padrão classificadas', async () => {
    const data = (await api.get('/api/v1/financeiro/categorias')).data as Array<Record<string, unknown>>;
    const por = (t: string) => data.find((c) => c.titulo === t);
    expect(por('Custo fixo')).toMatchObject({ natureza: 'FIXA', tipoGasto: 'CUSTO', tipo: 'DESPESA', ativa: true });
    expect(por('Custo variável')).toMatchObject({ natureza: 'VARIAVEL', tipoGasto: 'CUSTO' });
    expect(por('Despesa administrativa')).toMatchObject({ natureza: 'FIXA', tipoGasto: 'DESPESA' });
    for (const t of ['Fornecedor', 'Impostos', 'Comissão funcionário']) expect(por(t)).toBeTruthy();
  });

  it('cria, edita; sem lançamentos exclui; com lançamento não exclui (409) mas inativa', async () => {
    const nova = () =>
      api.call('/api/v1/financeiro/categorias', {
        titulo: `Cat ${sufixo()}`,
        tipo: 'DESPESA',
        natureza: 'VARIAVEL',
        tipoGasto: 'DESPESA',
      });
    const livre = await nova();
    expect((await api.raw('DELETE', `/api/v1/financeiro/categorias/${livre.id}`)).statusCode).toBe(200);

    const usada = await nova();
    await lancar({ categoriaId: usada.id });
    const del = await api.raw('DELETE', `/api/v1/financeiro/categorias/${usada.id}`);
    expect(del.statusCode).toBe(409);
    expect(json(del).error.message).toMatch(/inativ/i);

    const inativa = await api.call(`/api/v1/financeiro/categorias/${usada.id}`, { ativa: false }, 'PUT');
    expect(inativa.ativa).toBe(false);
    const res = await api.raw('POST', '/api/v1/financeiro/despesas', base({ categoriaId: usada.id }));
    expect(res.statusCode).toBe(422);
  });

  it('despesa sem classificação é 400; título repetido é 409; grupo pai só um nível', async () => {
    expect((await api.raw('POST', '/api/v1/financeiro/categorias', { titulo: 'Sem classe', tipo: 'DESPESA' })).statusCode).toBe(400);
    expect(
      (await api.raw('POST', '/api/v1/financeiro/categorias', { titulo: 'custo FIXO', tipo: 'DESPESA', natureza: 'FIXA', tipoGasto: 'CUSTO' }))
        .statusCode,
    ).toBe(409);
    const pai = await api.call('/api/v1/financeiro/categorias', { titulo: `Pai ${sufixo()}`, tipo: 'RECEITA' });
    const filho = await api.call('/api/v1/financeiro/categorias', { titulo: `Filho ${sufixo()}`, tipo: 'RECEITA', grupoPaiId: pai.id });
    const neto = await api.raw('POST', '/api/v1/financeiro/categorias', { titulo: `Neto ${sufixo()}`, tipo: 'RECEITA', grupoPaiId: filho.id });
    expect(neto.statusCode).toBe(422);
    expect((await api.raw('DELETE', `/api/v1/financeiro/categorias/${pai.id}`)).statusCode).toBe(409);
  });
});

describe('Lançamento', () => {
  it('à vista gera 1 título a vencer; categoria de receita é recusada', async () => {
    const r = await lancar({ valor: 250.5 });
    expect(r.titulos).toHaveLength(1);
    expect(r.titulos[0]).toMatchObject({ valor: '250.50', status: 'A_VENCER', totalParcelas: 1 });

    const receita = await api.call('/api/v1/financeiro/categorias', { titulo: `Rec ${sufixo()}`, tipo: 'RECEITA' });
    expect((await api.raw('POST', '/api/v1/financeiro/despesas', base({ categoriaId: receita.id }))).statusCode).toBe(422);
  });

  it('parcelado R$ 100 em 3× → 33,33 / 33,33 / 33,34 com vencimentos mensais', async () => {
    const r = await lancar({ modo: 'PARCELADO', parcelas: 3, vencimento: '2031-01-31', dataCompetencia: '2031-01-10' });
    const t = ordenados(r.titulos);
    expect(t.map((x) => x.valor)).toEqual(['33.33', '33.33', '33.34']);
    expect(t.map((x) => x.vencimento)).toEqual(['2031-01-31', '2031-02-28', '2031-03-31']);
    expect(t.every((x) => x.dataCompetencia === '2031-01-10' && x.totalParcelas === 3)).toBe(true);
  });

  it('aluguel mensal de R$ 2.000 sem fim → 12 futuros; gerar de novo não duplica', async () => {
    const r = await lancar({ modo: 'RECORRENTE', intervalo: 'MENSAL', valor: 2000, vencimento: '2031-03-05', dataCompetencia: '2031-03-05' });
    expect(r.titulos).toHaveLength(12);
    const t = ordenados(r.titulos);
    expect(t.every((x) => x.valor === '2000.00' && x.totalParcelas === null && x.categoria.titulo === 'Custo fixo')).toBe(true);
    expect(t[0]!.vencimento).toBe('2031-03-05');
    expect(t[11]!.vencimento).toBe('2032-02-05');
    expect(t[11]!.dataCompetencia).toBe('2032-02-05');

    await api.call('/api/v1/financeiro/despesas/gerar-recorrencias', {});
    await Promise.all([1, 2].map(() => api.call('/api/v1/financeiro/despesas/gerar-recorrencias', {})));
    expect(await doLancamento(r.id)).toHaveLength(12);
  });

  it('a geração repõe as ocorrências futuras conforme o tempo avança, sem duplicar', async () => {
    const r = await lancar({ modo: 'RECORRENTE', intervalo: 'SEMANAL', vencimento: hoje() });
    expect(r.titulos).toHaveLength(12);
    const { gerarRecorrencias } = await import('../src/modules/financeiro/pagar.service.js');
    const { getPrismaClient } = await import('../src/lib/prisma-tenant.js');
    const prisma = getPrismaClient(process.env.DEV_TENANT_SCHEMA ?? 'public');
    const depois = addDias(hoje(), 15); // as 3 primeiras ficaram para trás
    await gerarRecorrencias(prisma, depois);
    await gerarRecorrencias(prisma, depois);
    const t = await doLancamento(r.id);
    expect(t).toHaveLength(15);
    expect(new Set(t.map((x) => x.numeroParcela)).size).toBe(15);
  });

  it('com quantidade ou data final gera só o pedido; excesso é 422', async () => {
    const q = await lancar({ modo: 'RECORRENTE', intervalo: 'MENSAL', quantidade: 4, vencimento: '2031-01-10' });
    expect(q.titulos).toHaveLength(4);
    expect(q.titulos[0]!.totalParcelas).toBe(4);
    const f = await lancar({ modo: 'RECORRENTE', intervalo: 'QUINZENAL', vencimento: '2031-01-01', dataFim: '2031-02-01' });
    expect(f.titulos).toHaveLength(3);
    const longo = await api.raw(
      'POST',
      '/api/v1/financeiro/despesas',
      base({ modo: 'RECORRENTE', intervalo: 'SEMANAL', vencimento: '2031-01-01', dataFim: '2040-01-01' }),
    );
    expect(longo.statusCode).toBe(422);
  });
});

describe('Baixa, estorno e atraso', () => {
  it('baixa parcial de 50 em 100 → aberto 50; estorno volta a 100; conta e ajuste registrados', async () => {
    const r = await lancar();
    const id = r.titulos[0]!.id;
    const b = await api.call(`/api/v1/financeiro/titulos-pagar/${id}/baixas`, { valor: 50, ajuste: 2.5 });
    expect(b.titulo).toMatchObject({ valorAberto: '50.00', valorPago: '50.00', status: 'A_VENCER' });
    expect(b.baixa).toMatchObject({ valor: '50.00', ajuste: '2.50', totalPago: '52.50' });

    const demais = await api.raw('POST', `/api/v1/financeiro/titulos-pagar/${id}/baixas`, { valor: 50.01 });
    expect(demais.statusCode).toBe(422);

    const total = await api.call(`/api/v1/financeiro/titulos-pagar/${id}/baixas`, {});
    expect(total.titulo.status).toBe('PAGO');

    await api.call(`/api/v1/financeiro/baixas-pagar/${total.baixa.id}/estornar`, {});
    await api.call(`/api/v1/financeiro/baixas-pagar/${b.baixa.id}/estornar`, {});
    const depois = await titulo(id);
    expect(depois).toMatchObject({ valorAberto: '100.00', valorPago: '0.00', situacao: 'ABERTO' });
    expect(depois.baixas.filter((x) => x.estornadaEm)).toHaveLength(2);
    expect((await api.raw('POST', `/api/v1/financeiro/baixas-pagar/${b.baixa.id}/estornar`, {})).statusCode).toBe(422);
  });

  it('desconto maior que o valor da baixa é recusado', async () => {
    const r = await lancar();
    const res = await api.raw('POST', `/api/v1/financeiro/titulos-pagar/${r.titulos[0]!.id}/baixas`, { ajuste: -100.01 });
    expect(res.statusCode).toBe(422);
  });

  it('baixas concorrentes não passam do valor do título', async () => {
    const r = await lancar();
    const id = r.titulos[0]!.id;
    const res = await Promise.all([1, 2, 3].map(() => api.raw('POST', `/api/v1/financeiro/titulos-pagar/${id}/baixas`, { valor: 100 })));
    expect(res.filter((x) => x.statusCode === 200)).toHaveLength(1);
    expect((await titulo(id)).valorPago).toBe('100.00');
  });

  it('vencido ontem e não pago → atrasado, com filtro de status/período e totais', async () => {
    const cat = await api.call('/api/v1/financeiro/categorias', { titulo: `Filtro ${sufixo()}`, tipo: 'DESPESA', natureza: 'FIXA', tipoGasto: 'CUSTO' });
    const ontem = addDias(hoje(), -1);
    const a = await lancar({ categoriaId: cat.id, vencimento: ontem, valor: 80 });
    await lancar({ categoriaId: cat.id, vencimento: addDias(hoje(), 10), valor: 20 });
    expect(a.titulos[0]!.status).toBe('ATRASADO');

    const lista = await api.get(`/api/v1/financeiro/titulos-pagar?categoriaId=${cat.id}&status=ATRASADO`);
    expect(lista.data).toHaveLength(1);
    expect(lista.resumo).toEqual({ aVencer: '20.00', atrasado: '80.00', pago: '0.00' });
    const periodo = await api.get(`/api/v1/financeiro/titulos-pagar?categoriaId=${cat.id}&de=${hoje()}`);
    expect(periodo.data).toHaveLength(1);
    expect(periodo.resumo.atrasado).toBe('0.00');
  });
});

describe('Editar e cancelar parcelas de uma recorrência', () => {
  const recorrente = () => lancar({ modo: 'RECORRENTE', intervalo: 'MENSAL', valor: 100, vencimento: '2032-01-10' });

  it('"só esta" muda uma parcela; "esta e as seguintes" muda as próximas e o modelo', async () => {
    const r = await recorrente();
    const t = ordenados(r.titulos);
    await api.call(`/api/v1/financeiro/titulos-pagar/${t[1]!.id}`, { escopo: 'ESTA', valor: 150, vencimento: '2032-02-15' }, 'PUT');
    await api.call(`/api/v1/financeiro/titulos-pagar/${t[9]!.id}`, { escopo: 'ESTA_E_SEGUINTES', valor: 120 }, 'PUT');
    const depois = await doLancamento(r.id);
    expect(depois.map((x) => x.valor)).toEqual(['100.00', '150.00', ...Array(7).fill('100.00'), ...Array(3).fill('120.00')]);
    expect(depois[1]!.vencimento).toBe('2032-02-15');

    // o modelo novo vale para o que for gerado depois
    const { gerarRecorrencias } = await import('../src/modules/financeiro/pagar.service.js');
    const { getPrismaClient } = await import('../src/lib/prisma-tenant.js');
    await gerarRecorrencias(getPrismaClient(process.env.DEV_TENANT_SCHEMA ?? 'public'), '2032-02-01');
    const gerado = await doLancamento(r.id);
    expect(gerado.at(-1)).toMatchObject({ numeroParcela: 13, valor: '120.00', vencimento: '2033-01-10' });
  });

  it('cancelar "só esta" e "esta e as seguintes" para a geração; parcela com baixa não muda', async () => {
    const r = await recorrente();
    const t = ordenados(r.titulos);
    await api.call(`/api/v1/financeiro/titulos-pagar/${t[0]!.id}/cancelar`, { escopo: 'ESTA' });
    await api.call(`/api/v1/financeiro/titulos-pagar/${t[8]!.id}/baixas`, { valor: 10 });
    await api.call(`/api/v1/financeiro/titulos-pagar/${t[5]!.id}/cancelar`, { escopo: 'ESTA_E_SEGUINTES' });
    await api.call('/api/v1/financeiro/despesas/gerar-recorrencias', {});
    const depois = await doLancamento(r.id);
    expect(depois).toHaveLength(12);
    expect(depois.map((x) => x.situacao)).toEqual([
      'CANCELADO', 'ABERTO', 'ABERTO', 'ABERTO', 'ABERTO',
      'CANCELADO', 'CANCELADO', 'CANCELADO', 'ABERTO', 'CANCELADO', 'CANCELADO', 'CANCELADO',
    ]);

    const editar = await api.raw('PUT', `/api/v1/financeiro/titulos-pagar/${t[8]!.id}`, { valor: 1 });
    expect(editar.statusCode).toBe(422);
    const cancelar = await api.raw('POST', `/api/v1/financeiro/titulos-pagar/${t[8]!.id}/cancelar`, {});
    expect(cancelar.statusCode).toBe(422);
    const baixar = await api.raw('POST', `/api/v1/financeiro/titulos-pagar/${t[0]!.id}/baixas`, {});
    expect(baixar.statusCode).toBe(422);
  });

  it('"esta e as seguintes" não vale fora de recorrência nem para mudar vencimento', async () => {
    const p = await lancar({ modo: 'PARCELADO', parcelas: 2 });
    expect((await api.raw('PUT', `/api/v1/financeiro/titulos-pagar/${p.titulos[0]!.id}`, { escopo: 'ESTA_E_SEGUINTES', valor: 1 })).statusCode).toBe(422);
    const r = await recorrente();
    const res = await api.raw('PUT', `/api/v1/financeiro/titulos-pagar/${r.titulos[0]!.id}`, { escopo: 'ESTA_E_SEGUINTES', vencimento: '2032-05-01' });
    expect(res.statusCode).toBe(422);
  });
});
