import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { FastifyInstance } from 'fastify';

import { makeApi, sufixo } from './helpers/api.js';
import { migrar } from './helpers/tenants.js';

// W2-5 — indicadores econômicos (j-20261206-de). "Hoje" = 2026-06-15; meses completos: 03, 04, 05; 06 incompleto.
//
// Cenário conferido à mão (regime de caixa):
//   Mar: R=1000 (OS 600+400) | CF = var 200 + comissão 50 = 250 | CO = fixa 300+10 de juros + sem natureza 100 = 410
//        DT=660  MC=750  LLC=340   Qtd=2 (2 OS entregues)  ticket 500
//   Abr: R=2000 (OS 1700 + balcão 300) | CF = var 400 + comissão 100 = 500 | CO = fixa 300 | DT=800 MC=1500 LLC=1200 Qtd=2
//   Mai: R=500  (OS 500)  | CF=0 | CO = fixa 700 | DT=700 MC=500 LLC=-200 Qtd=1
//   Jun (incompleto): R=800 | CF = var 100 + comissão 40 = 140 | CO = fixa 300 | DT=440 LLC=360 Qtd=1
//   ΣR=3500 ΣMC=2750 → IMC = 2750/3500 = 78,5714%
//   CO médio = (410+300+700)/3 = 470  →  PE = 470 ÷ 0,785714 = 598,18
//   MDP = (660+800+700)/3 = 720  → OB (meta 20%) = 720 ÷ 0,8 = 900,00
//   LLC médio = (340+1200−200)/3 = 446,67 → Mar abaixo, Abr acima, Mai prejuízo
//   CF% = 750/3500 = 21,43%   CO% = 1410/3500 = 40,29%   MC média = 916,67

vi.mock('@clerk/backend', () => ({
  async verifyToken(token: string) {
    const [prefixo, role, schema] = String(token).split(':');
    if (prefixo !== 'teste') throw new Error('token inválido (stub de teste)');
    return { sub: `teste-${role}`, role, tenantSchema: schema, tenantId: schema };
  },
}));
process.env.CLERK_JWT_KEY = 'chave-falsa-de-teste';

const RUN = sufixo();
const T1 = `tenant_ind_a_${RUN}`;
const T2 = `tenant_ind_b_${RUN}`;
const T3 = `tenant_ind_c_${RUN}`; // sem receita / IMC ≤ 0
const HOJE = '2026-06-15';
const URL = '/api/v1/relatorios/indicadores';

let app: FastifyInstance;
const de = (role: string, schema: string) => makeApi(() => app, { authorization: `Bearer teste:${role}:${schema}` });
const owner = de('owner', T1);
const manager = de('manager', T1);
const recep = de('receptionist', T1);
const mecanico = de('mechanic', T1);
const owner2 = de('owner', T2);
const owner3 = de('owner', T3);
type Api = ReturnType<typeof makeApi>;

const prisma = async (schema: string) => (await import('../src/lib/prisma-tenant.js')).getPrismaClient(schema);
const ind = async (api: Api, qs = '?de=2026-03&ate=2026-06') => (await api.get(`${URL}${qs}`)).data;

async function base(api: Api, schema: string) {
  const contas = (await api.get('/api/v1/financeiro/contas')).data as Array<{ id: string; nome: string }>;
  const caixa = contas.find((c) => c.nome === 'Caixa')!.id;
  const forma = await api.criarForma({
    tipo: 'BOLETO',
    maxParcelas: 1,
    diasPrimeiroVencimento: 0,
    intervaloDias: 30,
    baixaAutomatica: false,
    contaDestinoId: caixa,
  });
  const db = await prisma(schema);
  const mk = (titulo: string, natureza: 'FIXA' | 'VARIAVEL' | null) =>
    db.categoriaFinanceira.create({
      data: { titulo: `${titulo} ${sufixo()}`, tipo: 'DESPESA', natureza, tipoGasto: natureza ? 'CUSTO' : null },
    });
  const fixa = await mk('Fixa', 'FIXA');
  const variavel = await mk('Variável', 'VARIAVEL');
  const sem = await mk('Sem natureza', null);
  return { caixa, formaId: forma.id as string, fixa: fixa.id, variavel: variavel.id, sem: sem.id };
}

/** OS (valor) paga em `dia` (baixa manual em regime de caixa); entregue em `entregue` (instante ISO) se informado. */
async function receita(api: Api, schema: string, b: Awaited<ReturnType<typeof base>>, valor: number, dia: string, entregue?: string) {
  const { osId } = await api.criarOsDe(valor);
  const pag = await api.call(`/api/v1/os/${osId}/pagamentos`, { formaPagamentoId: b.formaId, valor, efetuadoEm: dia });
  const baixa = await api.call(`/api/v1/financeiro/titulos/${pag.titulos[0].id}/baixas`, { dataPagamento: dia, contaId: b.caixa });
  if (entregue) {
    const db = await prisma(schema);
    await db.ordemServico.update({ where: { id: osId }, data: { status: 'ENTREGUE', entregueEm: new Date(entregue) } });
  }
  return { osId, pagamentoId: pag.id as string, tituloId: pag.titulos[0].id as string, baixa };
}

async function despesa(api: Api, b: Awaited<ReturnType<typeof base>>, categoriaId: string, valor: number, dia: string, ajuste = 0, pagar = true) {
  const r = await api.call('/api/v1/financeiro/despesas', {
    descricao: `Desp ${sufixo()}`,
    categoriaId,
    valor,
    dataCompetencia: dia,
    vencimento: dia,
    modo: 'AVISTA',
  });
  if (!pagar) return r;
  const baixa = await api.call(`/api/v1/financeiro/titulos-pagar/${r.titulos[0].id}/baixas`, {
    valor,
    ...(ajuste ? { ajuste } : {}),
    dataPagamento: dia,
    contaId: b.caixa,
  });
  return { ...r, baixa };
}

async function comissao(schema: string, valor: number, quando: string, osId: string) {
  const db = await prisma(schema);
  const f = await db.funcionario.create({ data: { nome: `Func ${sufixo()}` } });
  return db.comissao.create({
    data: { ordemServicoId: osId, funcionarioId: f.id, valorCalculado: valor, base: valor * 10, createdAt: new Date(quando) },
  });
}

beforeAll(async () => {
  vi.setSystemTime(new Date(`${HOJE}T15:00:00.000Z`));
  for (const s of [T1, T2, T3]) migrar(s);
  app = (await import('../src/server.js')).app;
  await app.ready();
  const { seedFinanceiroPadrao } = await import('../src/modules/financeiro/financeiro.seed.js');
  const { getPrismaClient } = await import('../src/lib/prisma-tenant.js');
  for (const s of [T1, T2, T3]) await seedFinanceiroPadrao(getPrismaClient(s), 'teste');

  // ---------- Oficina A ----------
  const b = await base(owner, T1);
  // Março
  const m1 = await receita(owner, T1, b, 600, '2026-03-10', '2026-03-10T15:00:00.000Z');
  await receita(owner, T1, b, 400, '2026-03-20', '2026-03-20T15:00:00.000Z');
  const estornada = await receita(owner, T1, b, 999, '2026-03-12'); // estorno → fora da receita
  await owner.call(`/api/v1/os/${estornada.osId}/pagamentos/${estornada.pagamentoId}/estornar`, {});
  await despesa(owner, b, b.variavel, 200, '2026-03-05');
  await despesa(owner, b, b.fixa, 300, '2026-03-06', 10); // 300 + 10 de juros
  await despesa(owner, b, b.sem, 100, '2026-03-07');
  await despesa(owner, b, b.variavel, 777, '2026-03-08', 0, false); // não paga → fora
  // 2026-04-01T02:00Z = 31/03 23:00 em São Paulo → comissão ainda é de março
  await comissao(T1, 50, '2026-04-01T02:00:00.000Z', m1.osId);
  // Abril
  await receita(owner, T1, b, 1700, '2026-04-08', '2026-04-08T15:00:00.000Z');
  // venda de balcão finalizada em abril (dinheiro, baixa manual)
  {
    const db = await prisma(T1);
    const p = await owner.call('/api/v1/estoque/produtos', { nome: `Peça ${sufixo()}`, categoria: 'PECA', precoCompra: 50, precoVenda: 300 });
    await owner.call('/api/v1/estoque/movimentacoes', { produtoId: p.id, tipo: 'ENTRADA', quantidade: 10 });
    const cli = await owner.criarCliente(); // com cliente o título nasce em aberto (sem cliente já nasce pago)
    const v = await owner.call('/api/v1/balcao/vendas', { clienteId: cli.id });
    await owner.call(`/api/v1/balcao/vendas/${v.id}/itens`, { produtoId: p.id, quantidade: 1 });
    const fin = await owner.call(`/api/v1/balcao/vendas/${v.id}/finalizar`, { pagamentos: [{ formaPagamentoId: b.formaId, valor: 300 }] });
    const titulos = (await owner.get(`/api/v1/financeiro/titulos?vendaId=${v.id}&pageSize=50`)).data as Array<{ id: string }>;
    await owner.call(`/api/v1/financeiro/titulos/${titulos[0]!.id}/baixas`, { dataPagamento: '2026-04-12', contaId: b.caixa });
    await db.venda.update({ where: { id: v.id }, data: { finalizadaEm: new Date('2026-04-12T15:00:00.000Z') } });
    void fin;
  }
  await despesa(owner, b, b.variavel, 400, '2026-04-04');
  await despesa(owner, b, b.fixa, 300, '2026-04-05');
  const estPag = await despesa(owner, b, b.variavel, 55, '2026-04-06'); // baixa estornada → fora
  await owner.call(`/api/v1/financeiro/baixas-pagar/${estPag.baixa.baixa.id}/estornar`, {});
  await comissao(T1, 100, '2026-05-01T02:00:00.000Z', m1.osId); // 30/04 23:00 em SP → abril
  // Maio
  await receita(owner, T1, b, 500, '2026-05-10', '2026-06-01T02:30:00.000Z'); // entregue 31/05 23:30 em SP → maio
  await despesa(owner, b, b.fixa, 700, '2026-05-12');
  // Junho (incompleto)
  await receita(owner, T1, b, 800, '2026-06-05', '2026-06-12T15:00:00.000Z');
  await despesa(owner, b, b.variavel, 100, '2026-06-08');
  await despesa(owner, b, b.fixa, 300, '2026-06-09');
  await comissao(T1, 40, '2026-06-10T12:00:00.000Z', m1.osId);
  // Venda balcão finalizada com Pix (baixa automática hoje) e cancelada → sai de junho
  {
    const pix = await owner.formaPix();
    const p = await owner.call('/api/v1/estoque/produtos', { nome: `Peça ${sufixo()}`, categoria: 'PECA', precoCompra: 5, precoVenda: 77 });
    await owner.call('/api/v1/estoque/movimentacoes', { produtoId: p.id, tipo: 'ENTRADA', quantidade: 5 });
    const v = await owner.call('/api/v1/balcao/vendas', {});
    await owner.call(`/api/v1/balcao/vendas/${v.id}/itens`, { produtoId: p.id, quantidade: 1 });
    await owner.call(`/api/v1/balcao/vendas/${v.id}/finalizar`, { pagamentos: [{ formaPagamentoId: pix.id, valor: 77 }] });
    await owner.call(`/api/v1/balcao/vendas/${v.id}/cancelar`, { motivo: 'teste' });
  }

  // ---------- Oficina B: valores que não podem aparecer em A ----------
  const b2 = await base(owner2, T2);
  await receita(owner2, T2, b2, 12345, '2026-04-02', '2026-04-02T15:00:00.000Z');
  await despesa(owner2, b2, b2.fixa, 9999, '2026-04-03');

  // ---------- Oficina C: só despesa (R = 0 → IMC nulo) ----------
  const b3 = await base(owner3, T3);
  await despesa(owner3, b3, b3.fixa, 100, '2026-05-03');
  // Abril: R=100, CF=500 → MC = −400 → IMC negativo
  await receita(owner3, T3, b3, 100, '2026-04-10', '2026-04-10T15:00:00.000Z');
  await despesa(owner3, b3, b3.variavel, 500, '2026-04-11');
}, 240000);

afterAll(async () => {
  vi.useRealTimers();
  await app?.close();
});

describe('GET /relatorios/indicadores — cenário conferido à mão', () => {
  it('meses: recebido, CF, CO, despesa, LLC, %, Qtd, ticket, cor; mês corrente incompleto', async () => {
    const r = await ind(owner);
    expect(r.periodo).toMatchObject({ de: '2026-03', ate: '2026-06', hoje: HOJE, mesCorrente: '2026-06', mesesCompletos: 3 });
    expect(r.meses.map((m: { mes: string }) => m.mes)).toEqual(['2026-03', '2026-04', '2026-05', '2026-06']);
    const [mar, abr, mai, jun] = r.meses;
    expect(mar).toMatchObject({
      completo: true, recebido: '1000.00', qtd: 2, ticket: '500.00', cf: '250.00', co: '410.00', despesa: '660.00',
      mc: '750.00', llc: '340.00', pctCf: '25.00', pctCo: '41.00', pctDespesa: '66.00', pctLlc: '34.00', cor: 'ABAIXO_MEDIA',
    });
    expect(abr).toMatchObject({
      completo: true, recebido: '2000.00', qtd: 2, ticket: '1000.00', cf: '500.00', co: '300.00', despesa: '800.00',
      mc: '1500.00', llc: '1200.00', pctCf: '25.00', pctCo: '15.00', pctLlc: '60.00', cor: 'ACIMA_MEDIA',
    });
    expect(mai).toMatchObject({
      completo: true, recebido: '500.00', qtd: 1, cf: '0.00', co: '700.00', despesa: '700.00',
      mc: '500.00', llc: '-200.00', pctLlc: '-40.00', cor: 'PREJUIZO',
    });
    expect(jun).toMatchObject({ completo: false, recebido: '800.00', qtd: 1, cf: '140.00', co: '300.00', llc: '360.00' });
  });

  it('cards: MC, IMC, PE, objetivo (meta 20%), CF%, CO%, LLC médio — o mês corrente fica fora das médias/somas', async () => {
    await owner.call('/api/v1/configuracoes', { metaLucroEquipe: 20 }, 'PUT');
    const r = await ind(owner);
    expect(r.somas).toMatchObject({ recebido: '3500.00', cf: '750.00', co: '1410.00', despesa: '2160.00', mc: '2750.00', llc: '1340.00', qtd: '5.00' });
    expect(r.medias).toMatchObject({ recebido: '1166.67', co: '470.00', despesa: '720.00', mc: '916.67', llc: '446.67' });
    expect(r.cards).toMatchObject({
      mc: { media: '916.67', soma: '2750.00' },
      imc: '78.57',
      pe: { valor: '598.18', indefinido: false },
      objetivo: '900.00',
      mdp: '720.00',
      pctCf: '21.43',
      pctCo: '40.29',
      llcMedio: '446.67',
    });
    expect(r.periodo.metaLucroEquipe).toBe('20.00');
  });

  it('sem meta configurada → objetivo ausente com aviso', async () => {
    await owner.call('/api/v1/configuracoes', { metaLucroEquipe: null }, 'PUT');
    const r = await ind(owner);
    expect(r.cards.objetivo).toBeNull();
    expect(r.avisos.join(' ')).toMatch(/meta de lucro/i);
  });

  it('avisa quando há categorias sem natureza (contam como fixas) e quando falta início da apuração', async () => {
    const r = await ind(owner);
    expect(r.categoriasSemNatureza).toBeGreaterThanOrEqual(1);
    expect(r.avisos.join(' ')).toMatch(/sem natureza/i);
    expect(r.avisos.join(' ')).toMatch(/início da apuração/i);
  });

  it('recebido do mês bate com a visão financeira (W1-5) em todos os meses', async () => {
    const r = await ind(owner);
    for (const m of r.meses) {
      const v = (await owner.get(`/api/v1/financeiro/visao?mes=${m.mes}`)).data;
      expect(m.recebido, m.mes).toBe(v.receber.realizado);
    }
  });

  it('o mês corrente consultado sozinho: tudo incompleto, sem médias', async () => {
    const r = await ind(owner, '?de=2026-06&ate=2026-06');
    expect(r.periodo.mesesCompletos).toBe(0);
    expect(r.medias.recebido).toBeNull();
    expect(r.cards.pe).toEqual({ valor: null, indefinido: true });
    expect(r.meses[0].cor).toBeNull();
  });

  it('padrão: últimos 12 meses até o corrente', async () => {
    const r = await ind(owner, '');
    expect(r.periodo).toMatchObject({ de: '2025-07', ate: '2026-06' });
    expect(r.meses).toHaveLength(12);
  });

  it('corte no início da apuração', async () => {
    await owner.call('/api/v1/configuracoes', { inicioApuracao: '2026-04-20' }, 'PUT');
    const r = await ind(owner, '?de=2026-01&ate=2026-06');
    expect(r.periodo).toMatchObject({ de: '2026-04', deSolicitado: '2026-01', cortadoNoInicioApuracao: true, inicioApuracao: '2026-04-20' });
    expect(r.meses.map((m: { mes: string }) => m.mes)).toEqual(['2026-04', '2026-05', '2026-06']);
    expect(r.avisos.join(' ')).toMatch(/cortad/i);
    expect(r.avisos.join(' ')).not.toMatch(/configure o início da apuração/i);
    await owner.call('/api/v1/configuracoes', { inicioApuracao: null }, 'PUT');
  });

  it('R = 0 → IMC nulo, percentuais nulos e PE indefinido (sem divisão por zero)', async () => {
    const r = await ind(owner3, '?de=2026-05&ate=2026-05');
    expect(r.cards.imc).toBeNull();
    expect(r.cards.pe).toEqual({ valor: null, indefinido: true });
    expect(r.meses[0]).toMatchObject({ recebido: '0.00', co: '100.00', llc: '-100.00', ticket: null, pctCf: null, pctCo: null, pctLlc: null, cor: 'PREJUIZO' });
  });

  it('IMC negativo → PE indefinido (nunca divisão por negativo)', async () => {
    const r = await ind(owner3, '?de=2026-04&ate=2026-04');
    expect(r.somas).toMatchObject({ recebido: '100.00', cf: '500.00', mc: '-400.00' });
    expect(r.cards.imc).toBe('-400.00');
    expect(r.cards.pe).toEqual({ valor: null, indefinido: true });
  });

  it('37 meses → 400; mês final < inicial → 400; formato/mês inválido → 400', async () => {
    for (const qs of ['?de=2023-05&ate=2026-06', '?de=2026-05&ate=2026-03', '?de=2026-13&ate=2026-06', '?de=2026-00', '?de=2026-3', '?ate=abc']) {
      const res = await owner.raw('GET', `${URL}${qs}`);
      expect(res.statusCode, qs).toBe(400);
    }
    expect((await owner.raw('GET', `${URL}?de=2023-07&ate=2026-06`)).statusCode).toBe(200); // exatamente 36
  });

  it('mês final no futuro é ajustado para o mês corrente, com aviso', async () => {
    const r = await ind(owner, '?de=2026-05&ate=2026-09');
    expect(r.periodo).toMatchObject({ ate: '2026-06', ateSolicitado: '2026-09' });
    expect(r.avisos.join(' ')).toMatch(/mês corrente/i);
  });
});

describe('permissões e isolamento', () => {
  it('OWNER e MANAGER leem; RECEPTIONIST e MECHANIC → 403', async () => {
    expect((await owner.raw('GET', URL)).statusCode).toBe(200);
    expect((await manager.raw('GET', URL)).statusCode).toBe(200);
    expect((await recep.raw('GET', URL)).statusCode).toBe(403);
    expect((await mecanico.raw('GET', URL)).statusCode).toBe(403);
  });

  it('isolamento entre tenants', async () => {
    const a = await ind(owner);
    const b = await ind(owner2, '?de=2026-03&ate=2026-06');
    expect(a.meses[1].recebido).toBe('2000.00');
    expect(b.meses[1].recebido).toBe('12345.00');
    expect(b.meses[1].co).toBe('9999.00');
    expect(JSON.stringify(a)).not.toContain('12345');
  });
});

describe('configuração da meta e do início da apuração', () => {
  it('MANAGER edita só meta e início da apuração; outros campos continuam só do dono; recepção → 403', async () => {
    const ok = await manager.raw('PUT', '/api/v1/configuracoes', { metaLucroEquipe: 15, inicioApuracao: '2026-01-01' });
    expect(ok.statusCode, ok.payload).toBe(200);
    expect((await manager.raw('PUT', '/api/v1/configuracoes', { metaLucroEquipe: 15, nomeOficina: 'Outro' })).statusCode).toBe(403);
    expect((await manager.raw('PUT', '/api/v1/configuracoes', { nomeOficina: 'Outro' })).statusCode).toBe(403);
    expect((await recep.raw('PUT', '/api/v1/configuracoes', { metaLucroEquipe: 15 })).statusCode).toBe(403);
    await owner.call('/api/v1/configuracoes', { metaLucroEquipe: null, inicioApuracao: null }, 'PUT');
  });

  it('valida em português: meta fora de 0–100 e data inexistente → 400', async () => {
    for (const body of [{ metaLucroEquipe: 100 }, { metaLucroEquipe: -1 }, { metaLucroEquipe: 10.123 }, { inicioApuracao: '2026-02-30' }]) {
      const res = await owner.raw('PUT', '/api/v1/configuracoes', body);
      expect(res.statusCode, JSON.stringify(body)).toBe(400);
    }
    const ok = await owner.call('/api/v1/configuracoes', { metaLucroEquipe: 25.5, inicioApuracao: '2026-01-01' }, 'PUT');
    expect(ok.metaLucroEquipe).toBe('25.5');
    expect(String(ok.inicioApuracao)).toMatch(/^2026-01-01/);
    await owner.call('/api/v1/configuracoes', { metaLucroEquipe: null, inicioApuracao: null }, 'PUT');
  });
});
