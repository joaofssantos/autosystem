import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { FastifyInstance } from 'fastify';

import { json, makeApi, sufixo } from './helpers/api.js';
import { migrar } from './helpers/tenants.js';

// Visão financeira do mês (j-20261205-az). Dois schemas próprios (um por execução) para os totais
// baterem exatamente com a soma manual; "hoje" fixado em 2026-06-15.

vi.mock('@clerk/backend', () => ({
  async verifyToken(token: string) {
    const [prefixo, role, schema] = String(token).split(':');
    if (prefixo !== 'teste') throw new Error('token inválido (stub de teste)');
    return { sub: `teste-${role}`, role, tenantSchema: schema, tenantId: schema };
  },
}));
process.env.CLERK_JWT_KEY = 'chave-falsa-de-teste';

const RUN = sufixo();
const T1 = `tenant_visao_a_${RUN}`;
const T2 = `tenant_visao_b_${RUN}`;
const HOJE = '2026-06-15';

let app: FastifyInstance;
const de = (role: string, schema: string) =>
  makeApi(() => app, { authorization: `Bearer teste:${role}:${schema}` });
const api1 = de('owner', T1);
const api2 = de('owner', T2);

type Api = ReturnType<typeof makeApi>;

async function montar(api: Api) {
  const contas = (await api.get('/api/v1/financeiro/contas')).data as Array<{ id: string; nome: string }>;
  const caixa = contas.find((c) => c.nome === 'Caixa')!.id;
  const banco = contas.find((c) => c.nome === 'Conta Corrente')!.id;
  const categorias = (await api.get('/api/v1/financeiro/categorias')).data;
  const categoriaId = categorias.find((c: { titulo: string }) => c.titulo === 'Custo fixo').id;
  const forma = await api.criarForma({
    tipo: 'BOLETO',
    maxParcelas: 1,
    diasPrimeiroVencimento: 0,
    intervaloDias: 30,
    baixaAutomatica: false,
    contaDestinoId: banco,
  });
  return { caixa, banco, categoriaId, formaId: forma.id as string };
}

/** Título a receber com vencimento = `vencimento` (forma sem prazo). */
async function receber(api: Api, formaId: string, valor: number, vencimento: string) {
  const { osId } = await api.criarOsDe(valor);
  const pag = await api.call(`/api/v1/os/${osId}/pagamentos`, {
    formaPagamentoId: formaId,
    valor,
    efetuadoEm: vencimento,
  });
  return { osId, pagamentoId: pag.id as string, tituloId: pag.titulos[0].id as string };
}

async function pagar(api: Api, categoriaId: string, valor: number, vencimento: string, descricao = `Desp ${sufixo()}`) {
  const r = await api.call('/api/v1/financeiro/despesas', {
    descricao,
    categoriaId,
    valor,
    dataCompetencia: vencimento,
    vencimento,
    modo: 'AVISTA',
  });
  return r.titulos[0].id as string;
}

const baixarReceber = (api: Api, tituloId: string, body: Record<string, unknown>) =>
  api.call(`/api/v1/financeiro/titulos/${tituloId}/baixas`, body);
const baixarPagar = (api: Api, tituloId: string, body: Record<string, unknown>) =>
  api.call(`/api/v1/financeiro/titulos-pagar/${tituloId}/baixas`, body);

const visao = async (api: Api, mes?: string) =>
  (await api.get(`/api/v1/financeiro/visao${mes ? `?mes=${mes}` : ''}`)).data;

beforeAll(async () => {
  vi.setSystemTime(new Date(`${HOJE}T15:00:00.000Z`));
  migrar(T1);
  migrar(T2);
  app = (await import('../src/server.js')).app;
  await app.ready();
  const { seedFinanceiroPadrao } = await import('../src/modules/financeiro/financeiro.seed.js');
  const { getPrismaClient } = await import('../src/lib/prisma-tenant.js');
  for (const s of [T1, T2]) await seedFinanceiroPadrao(getPrismaClient(s), 'teste');

  // ---------- Oficina A ----------
  const a = await montar(api1);
  await api1.call(`/api/v1/financeiro/contas/${a.caixa}`, { saldoInicial: 1000 }, 'PUT');

  // A receber — junho
  const r1 = await receber(api1, a.formaId, 300, '2026-06-10'); // atrasado, baixa parcial 100 → 200
  await baixarReceber(api1, r1.tituloId, { valor: 100, dataPagamento: '2026-06-12', contaId: a.caixa });
  await receber(api1, a.formaId, 500, '2026-06-15'); // vence hoje → próximas
  await receber(api1, a.formaId, 250.5, '2026-06-30'); // próximas
  const r4 = await receber(api1, a.formaId, 80, '2026-06-05'); // quitado → só em "recebido"
  await baixarReceber(api1, r4.tituloId, { dataPagamento: '2026-06-05', contaId: a.banco });
  const r5 = await receber(api1, a.formaId, 999, '2026-06-08'); // estornado → cancelado, fora de tudo
  await baixarReceber(api1, r5.tituloId, { valor: 50, dataPagamento: '2026-06-09', contaId: a.banco });
  await api1.call(`/api/v1/os/${r5.osId}/pagamentos/${r5.pagamentoId}/estornar`, {});
  // Outros meses
  await receber(api1, a.formaId, 700, '2026-05-31');
  await receber(api1, a.formaId, 40, '2026-07-01');
  // Título de maio recebido em junho conta no "recebido" de junho (regime de caixa).
  const r8 = await receber(api1, a.formaId, 60, '2026-05-20');
  await baixarReceber(api1, r8.tituloId, { dataPagamento: '2026-06-01', contaId: a.caixa });

  // A pagar — junho
  const p1 = await pagar(api1, a.categoriaId, 400, '2026-06-01', 'Aluguel atrasado'); // baixa 150 → 250
  await baixarPagar(api1, p1, { valor: 150, ajuste: 5, dataPagamento: '2026-06-02', contaId: a.banco });
  await pagar(api1, a.categoriaId, 120, '2026-06-20'); // próximas
  const p3 = await pagar(api1, a.categoriaId, 90, '2026-06-03'); // baixa estornada → volta a atrasado
  const b3 = await baixarPagar(api1, p3, { dataPagamento: '2026-06-04', contaId: a.caixa });
  await api1.call(`/api/v1/financeiro/baixas-pagar/${b3.baixa.id}/estornar`, {});
  const p4 = await pagar(api1, a.categoriaId, 888, '2026-06-07'); // cancelado
  await api1.call(`/api/v1/financeiro/titulos-pagar/${p4}/cancelar`, {});
  await pagar(api1, a.categoriaId, 33, '2026-07-10'); // outro mês
  const p6 = await pagar(api1, a.categoriaId, 20, '2026-05-10'); // pago em maio: fora do "pago" de junho
  await baixarPagar(api1, p6, { dataPagamento: '2026-05-10', contaId: a.caixa });
  await pagar(api1, a.categoriaId, 45, '2026-05-15', 'Atraso de maio');

  // ---------- Oficina B: valores que não podem aparecer em A ----------
  const b = await montar(api2);
  await receber(api2, b.formaId, 11111, '2026-06-10');
  const rb = await receber(api2, b.formaId, 7, '2026-06-20');
  await baixarReceber(api2, rb.tituloId, { dataPagamento: '2026-06-14', contaId: b.caixa });
  await pagar(api2, b.categoriaId, 22222, '2026-06-11');
}, 120000);

afterAll(async () => {
  vi.useRealTimers();
  await app?.close();
});

describe('GET /financeiro/visao', () => {
  it('mês corrente: todo o atraso em aberto × próximas, recebido/pago, listas e resultado previsto', async () => {
    const v = await visao(api1);
    expect(v).toMatchObject({ mes: '2026-06', de: '2026-06-01', ate: '2026-06-30', hoje: HOJE });
    expect(v.receber).toMatchObject({
      atrasadas: '900.00', // 200 deste mês + 700 vencidos em maio
      atrasadasNoMes: '200.00', // 300 − 100
      atrasadasAnteriores: '700.00',
      proximas: '750.50', // 500 + 250,50
      emAberto: '1650.50',
      realizado: '240.00', // 100 + 80 + 60 (baixa estornada fora)
      qtdAtrasadas: 2,
    });
    expect(v.receber.listaAtrasadas).toEqual([
      expect.objectContaining({ vencimento: '2026-05-31', valorAberto: '700.00' }),
      expect.objectContaining({ vencimento: '2026-06-10', valorAberto: '200.00' }),
    ]);
    expect(v.pagar).toMatchObject({
      atrasadas: '385.00', // 250 + 90 + 45 de maio
      atrasadasNoMes: '340.00',
      atrasadasAnteriores: '45.00',
      proximas: '120.00',
      emAberto: '505.00',
      realizado: '155.00', // 150 + 5 de juros; a estornada fica fora
      qtdAtrasadas: 3,
    });
    expect(v.pagar.listaAtrasadas.map((t: { descricao: string }) => t.descricao)[0]).toBe('Atraso de maio');
    // Só o mês: (240 + 950,50) − (155 + 460); o atraso de maio não entra.
    expect(v.resultadoPrevisto).toBe('575.50');
  });

  it('saldo por conta = saldo inicial + recebidas − pagas (sem estornadas), com total geral', async () => {
    const v = await visao(api1);
    const por = (nome: string) => v.contas.find((c: { nome: string }) => c.nome === nome);
    // Caixa: 1000 + 100 + 60 − 20
    expect(por('Caixa')).toMatchObject({ saldoInicial: '1000.00', entradas: '160.00', saidas: '20.00', saldo: '1140.00' });
    // Conta Corrente: 0 + 80 − 155
    expect(por('Conta Corrente')).toMatchObject({ entradas: '80.00', saidas: '155.00', saldo: '-75.00' });
    expect(v.saldoTotal).toBe('1065.00');
  });

  it('outros meses: passado é todo atrasado, futuro é todo a vencer', async () => {
    const maio = await visao(api1, '2026-05');
    expect(maio.receber).toMatchObject({ atrasadas: '700.00', atrasadasAnteriores: '0.00', proximas: '0.00', realizado: '0.00' });
    expect(maio.pagar).toMatchObject({ atrasadas: '45.00', proximas: '0.00', realizado: '20.00' });
    expect(maio.resultadoPrevisto).toBe('635.00');

    const julho = await visao(api1, '2026-07');
    expect(julho.receber).toMatchObject({ atrasadas: '0.00', proximas: '40.00', qtdAtrasadas: 0 });
    expect(julho.pagar).toMatchObject({ atrasadas: '0.00', proximas: '33.00' });
    expect(julho.resultadoPrevisto).toBe('7.00');
    // O saldo é o atual, não muda com o mês navegado.
    expect(julho.saldoTotal).toBe('1065.00');
  });

  it('os totais de atrasadas batem com as listas filtradas para onde a tela leva', async () => {
    // Mês corrente: lista sem filtro de data. Outros meses: lista do mês.
    const q = 'status=ATRASADO';
    expect((await api1.get(`/api/v1/financeiro/titulos?${q}`)).resumo.atrasado).toBe('900.00');
    expect((await api1.get(`/api/v1/financeiro/titulos-pagar?${q}`)).resumo.atrasado).toBe('385.00');
    const maio = `${q}&de=2026-05-01&ate=2026-05-31`;
    expect((await api1.get(`/api/v1/financeiro/titulos?${maio}`)).resumo.atrasado).toBe('700.00');
    expect((await api1.get(`/api/v1/financeiro/titulos-pagar?${maio}`)).resumo.atrasado).toBe('45.00');
  });

  it('isolamento: cada oficina vê só o próprio dinheiro', async () => {
    const a = await visao(api1);
    const b = await visao(api2);
    expect(b.receber).toMatchObject({ atrasadas: '11111.00', proximas: '0.00', realizado: '7.00' });
    expect(b.pagar).toMatchObject({ atrasadas: '22222.00', realizado: '0.00' });
    expect(b.saldoTotal).toBe('7.00');
    expect(b.contas.map((c: { id: string }) => c.id)).not.toContain(a.contas[0].id);
    expect(a.receber.atrasadas).toBe('900.00');
  });

  it('baixa sem conta aparece à parte; conta removida com saldo continua no total', async () => {
    const t = await pagar(api2, (await api2.get('/api/v1/financeiro/categorias')).data[0].id, 3, '2026-06-14');
    await baixarPagar(api2, t, {});
    const antes = await visao(api2);
    expect(antes.semConta).toEqual({ entradas: '0.00', saidas: '3.00' });
    expect(antes.saldoTotal).toBe('7.00');

    const caixa = antes.contas.find((c: { nome: string }) => c.nome === 'Caixa');
    expect((await api2.raw('DELETE', `/api/v1/financeiro/contas/${caixa.id}`)).statusCode).toBe(200);
    const vazia = antes.contas.find((c: { nome: string }) => c.nome === 'Conta Corrente');
    expect((await api2.raw('DELETE', `/api/v1/financeiro/contas/${vazia.id}`)).statusCode).toBe(200);
    const depois = await visao(api2);
    expect(depois.contas).toEqual([expect.objectContaining({ nome: 'Caixa', removida: true, saldo: '7.00' })]);
    expect(depois.saldoTotal).toBe('7.00');
  });

  it('virada de mês: o título de 31/01 não pago aparece em atrasadas em 01/02', async () => {
    const { visaoDoMes } = await import('../src/modules/financeiro/visao.service.js');
    const { getPrismaClient } = await import('../src/lib/prisma-tenant.js');
    const categoriaId = (await api2.get('/api/v1/financeiro/categorias')).data[0].id;
    await pagar(api2, categoriaId, 31, '2027-01-31', 'Vence 31/01');

    const antes = await visaoDoMes(getPrismaClient(T2), undefined, '2027-01-31');
    expect(antes.pagar).toMatchObject({ atrasadasNoMes: '0.00', proximas: '31.00' });
    const depois = await visaoDoMes(getPrismaClient(T2), undefined, '2027-02-01');
    // 22222 de jun/2026 + 31 de 31/01, ambos de meses anteriores.
    expect(depois.mes).toBe('2027-02');
    expect(depois.pagar).toMatchObject({ atrasadas: '22253.00', atrasadasNoMes: '0.00', atrasadasAnteriores: '22253.00' });
    expect(depois.pagar.listaAtrasadas.map((t) => t.descricao)).toContain('Vence 31/01');
  });

  it('mês inválido → 400; sem financeiro:read → 403', async () => {
    for (const mes of ['2026-13', '2026-6', 'junho', '0000-01']) {
      const res = await api1.raw('GET', `/api/v1/financeiro/visao?mes=${mes}`);
      expect(res.statusCode, mes).toBe(400);
    }
    const res = await de('mechanic', T1).raw('GET', '/api/v1/financeiro/visao');
    expect(res.statusCode, json(res)).toBe(403);
  });
});
