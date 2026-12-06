import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { FastifyInstance } from 'fastify';

import { makeApi, sufixo } from './helpers/api.js';
import { migrar } from './helpers/tenants.js';

// W2-6 — dias úteis do mês + painel de desempenho (j-20261206-jn). "Hoje" = 2026-06-15 (segunda, 10º dia útil de junho).
//
// Cenário conferido à mão (regime de caixa, início da apuração 2025-12-01, meta 20%). Meses completos: dez/25 a mai/26.
//   mês | R (recebido) | Qtd | CF (variável paga) | CO (fixa) | dias úteis do calendário
//   dez | 1000 | 2 | 100 | 300 | — (não informado)
//   jan | 1000 | 2 | 100 | 300 | — (não informado)
//   fev | 2000 | 4 | 400 | 300 | 20
//   mar | 2000 | 4 | 400 | 300 | 22
//   abr | 3000 | 3 | 600 | 300 | 20 (seg–sex menos 03 e 21)
//   mai | 3000 | 5 | 300 | 300 | 20 (seg–sex menos 01)
//   ΣR = 12000 · ΣCF = 1900 · ΣCO = 1800 · ΣMC = 12000 − 1900 = 10100 · n = 6
//   IMC = 10100 ÷ 12000 = 84,1667% · CO médio = 300 · PE = 300 ÷ 0,841667 = 356,44
//   MDP = (1900 + 1800) ÷ 6 = 616,6667 · OB (meta 20%) = 616,6667 ÷ 0,8 = 770,83
//   CF% médio = 1900 ÷ 12000 = 15,83% · ticket médio = 12000 ÷ 20 = 600,00
//   média diária histórica (só fev–mai, com calendário) = (4+4+3+5) ÷ (20+22+20+20) = 16 ÷ 82 = 0,20
// Junho (corrente): calendário de 21 dias úteis (seg–sex menos 04/06), hoje = 15/06 = 10º dia útil.
//   Recebido até hoje: 100 (05/06) + 100 (10/06) + 100 (12/06) = 300; o de 900 em 16/06 fica fora. Qtd até hoje = 3.
//   CF até hoje: variável paga 30 (08/06) + comissão gerada 15 (12/06) = 45; variável de 500 (20/06) e comissão de 99 (16/06) ficam fora.
//   Alvo = OB = 770,83 · meta diária = 770,8333 ÷ 21 = 36,7063 · esperado até hoje = 36,7063 × 10 = 367,06
//   performance = 300 ÷ 367,0635 = 81,73% · projeção = 300 ÷ 10 × 21 = 630,00
//   CF% do mês = 45 ÷ 300 = 15,00% · média diária = 3 ÷ 10 = 0,30 · ticket = 300 ÷ 3 = 100,00

vi.mock('@clerk/backend', () => ({
  async verifyToken(token: string) {
    const [prefixo, role, schema] = String(token).split(':');
    if (prefixo !== 'teste') throw new Error('token inválido (stub de teste)');
    return { sub: `teste-${role}`, role, tenantSchema: schema, tenantId: schema };
  },
}));
process.env.CLERK_JWT_KEY = 'chave-falsa-de-teste';

const RUN = sufixo();
const T1 = `tenant_des_a_${RUN}`;
const T2 = `tenant_des_b_${RUN}`;
const T3 = `tenant_des_c_${RUN}`; // sem histórico: PE indefinido
const HOJE = '2026-06-15';
const URL = '/api/v1/relatorios/desempenho';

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

/** Seg–sex do mês, menos os dias informados. */
function uteis(mes: string, tirar: number[] = []): string[] {
  const [a, m] = mes.split('-').map(Number) as [number, number];
  const out: string[] = [];
  for (let d = 1; d <= new Date(Date.UTC(a, m, 0)).getUTCDate(); d++) {
    const w = new Date(Date.UTC(a, m - 1, d)).getUTCDay();
    if (w !== 0 && w !== 6 && !tirar.includes(d)) out.push(`${mes}-${String(d).padStart(2, '0')}`);
  }
  return out;
}
const salvar = (api: Api, mes: string, dias: string[]) => api.call(`/api/v1/relatorios/calendario/${mes}`, { dias }, 'PUT');
const painel = async (api: Api, qs = '') => (await api.get(`${URL}${qs}`)).data;

async function base(api: Api, schema: string) {
  const contas = (await api.get('/api/v1/financeiro/contas')).data as Array<{ id: string; nome: string }>;
  const caixa = contas.find((c) => c.nome === 'Caixa')!.id;
  const forma = await api.criarForma({ tipo: 'BOLETO', maxParcelas: 1, diasPrimeiroVencimento: 0, intervaloDias: 30, baixaAutomatica: false, contaDestinoId: caixa });
  const db = await prisma(schema);
  const mk = (titulo: string, natureza: 'FIXA' | 'VARIAVEL') =>
    db.categoriaFinanceira.create({ data: { titulo: `${titulo} ${sufixo()}`, tipo: 'DESPESA', natureza, tipoGasto: 'CUSTO' } });
  return { caixa, formaId: forma.id as string, fixa: (await mk('Fixa', 'FIXA')).id, variavel: (await mk('Variável', 'VARIAVEL')).id };
}
type Base = Awaited<ReturnType<typeof base>>;

/** OS de `valor` paga em `dia` e entregue no instante `entregue` (ISO). */
async function receita(api: Api, schema: string, b: Base, valor: number, dia: string, entregue: string) {
  const { osId } = await api.criarOsDe(valor);
  const pag = await api.call(`/api/v1/os/${osId}/pagamentos`, { formaPagamentoId: b.formaId, valor, efetuadoEm: dia });
  await api.call(`/api/v1/financeiro/titulos/${pag.titulos[0].id}/baixas`, { dataPagamento: dia, contaId: b.caixa });
  await (await prisma(schema)).ordemServico.update({ where: { id: osId }, data: { status: 'ENTREGUE', entregueEm: new Date(entregue) } });
  return osId;
}

async function despesa(api: Api, b: Base, categoriaId: string, valor: number, dia: string) {
  const r = await api.call('/api/v1/financeiro/despesas', {
    descricao: `Desp ${sufixo()}`, categoriaId, valor, dataCompetencia: dia, vencimento: dia, modo: 'AVISTA',
  });
  await api.call(`/api/v1/financeiro/titulos-pagar/${r.titulos[0].id}/baixas`, { valor, dataPagamento: dia, contaId: b.caixa });
}

async function comissao(schema: string, valor: number, quando: string, osId: string) {
  const db = await prisma(schema);
  const f = await db.funcionario.create({ data: { nome: `Func ${sufixo()}` } });
  return db.comissao.create({ data: { ordemServicoId: osId, funcionarioId: f.id, valorCalculado: valor, base: valor * 10, createdAt: new Date(quando) } });
}

beforeAll(async () => {
  vi.setSystemTime(new Date(`${HOJE}T15:00:00.000Z`));
  for (const s of [T1, T2, T3]) migrar(s);
  app = (await import('../src/server.js')).app;
  await app.ready();
  const { seedFinanceiroPadrao } = await import('../src/modules/financeiro/financeiro.seed.js');
  const { getPrismaClient } = await import('../src/lib/prisma-tenant.js');
  for (const s of [T1, T2, T3]) await seedFinanceiroPadrao(getPrismaClient(s), 'teste');

  const b = await base(owner, T1);
  const db = await prisma(T1);
  const cfg = await db.configuracao.findFirst();
  const dados = { inicioApuracao: new Date('2025-12-01T00:00:00.000Z'), metaLucroEquipe: 20 };
  if (cfg) await db.configuracao.update({ where: { id: cfg.id }, data: dados });
  else await db.configuracao.create({ data: { nomeOficina: 'Oficina Teste', ...dados } });

  // [mês, valor de cada OS, quantas OS, CF variável]
  const hist: Array<[string, number, number, number]> = [
    ['2025-12', 500, 2, 100], ['2026-01', 500, 2, 100], ['2026-02', 500, 4, 400],
    ['2026-03', 500, 4, 400], ['2026-04', 1000, 3, 600], ['2026-05', 600, 5, 300],
  ];
  for (const [mes, valor, qtd, cf] of hist) {
    for (let i = 0; i < qtd; i++) await receita(owner, T1, b, valor, `${mes}-10`, `${mes}-10T15:00:00.000Z`);
    await despesa(owner, b, b.variavel, cf, `${mes}-05`);
    await despesa(owner, b, b.fixa, 300, `${mes}-06`);
  }
  // Junho
  await receita(owner, T1, b, 100, '2026-06-05', '2026-06-05T15:00:00.000Z');
  const os10 = await receita(owner, T1, b, 100, '2026-06-10', '2026-06-10T15:00:00.000Z');
  await receita(owner, T1, b, 100, '2026-06-12', '2026-06-12T15:00:00.000Z');
  await receita(owner, T1, b, 900, '2026-06-16', '2026-06-16T15:00:00.000Z');
  await despesa(owner, b, b.variavel, 30, '2026-06-08');
  await despesa(owner, b, b.variavel, 500, '2026-06-20');
  await comissao(T1, 15, '2026-06-12T15:00:00.000Z', os10);
  await comissao(T1, 99, '2026-06-16T15:00:00.000Z', os10);
}, 600000);
afterAll(async () => {
  await app?.close();
});

describe('painel de desempenho — cenário conferido à mão', () => {
  it('sem calendário do mês → calendarioInformado:false e nenhum número', async () => {
    const r = await painel(owner);
    expect(r.mes).toBe('2026-06');
    expect(r.calendarioInformado).toBe(false);
    for (const k of ['diasUteis', 'alvo', 'metaDiaria', 'esperado', 'recebido', 'performancePct', 'projecao', 'custoFornecedor', 'quantidade', 'ticket']) {
      expect(r[k], k).toBeNull();
    }
  });

  it('com calendário de 21 dias úteis e hoje = 10º dia útil: alvo OB, meta diária, esperado, performance, projeção, CF%, média diária e ticket', async () => {
    for (const [mes, tirar] of [['2026-02', []], ['2026-03', []], ['2026-04', [3, 21]], ['2026-05', [1]], ['2026-06', [4]]] as Array<[string, number[]]>) {
      await salvar(owner, mes, uteis(mes, tirar));
    }
    const r = await painel(owner);
    expect(r.calendarioInformado).toBe(true);
    expect(r.diasUteis).toEqual({ total: 21, decorridos: 10 });
    expect(r.alvo).toEqual({ valor: '770.83', origem: 'OBJETIVO' });
    expect(r.metaDiaria).toBe('36.71');
    expect(r.esperado).toBe('367.06');
    expect(r.recebido).toBe('300.00');
    expect(r.performancePct).toBe('81.73');
    expect(r.projecao).toBe('630.00');
    expect(r.custoFornecedor).toEqual({ pct: '15.00', medio: '15.83' });
    expect(r.quantidade).toEqual({ qtd: 3, mediaDiaria: '0.30', mediaHistorica: '0.20' });
    expect(r.ticket).toEqual({ valor: '100.00', medio: '600.00' });
  });

  it('o painel reaproveita o Objetivo dos Indicadores (mesmo número)', async () => {
    const ind = (await owner.get('/api/v1/relatorios/indicadores?de=2025-12&ate=2026-05')).data;
    expect(ind.cards.objetivo).toBe('770.83');
    expect(ind.medias.pctCf).toBe('15.83');
    expect(ind.medias.ticket).toBe('600.00');
  });

  it('sem meta configurada o alvo é o PE', async () => {
    const db = await prisma(T1);
    await db.configuracao.updateMany({ data: { metaLucroEquipe: null } });
    const r = await painel(owner);
    expect(r.alvo).toEqual({ valor: '356.44', origem: 'PE' });
    // meta diária = 356,4356 ÷ 21 = 16,9731 · esperado = 169,7312 → performance = 300 ÷ 169,7312 = 176,75%
    expect(r.metaDiaria).toBe('16.97');
    expect(r.esperado).toBe('169.73');
    expect(r.performancePct).toBe('176.75');
    await db.configuracao.updateMany({ data: { metaLucroEquipe: 20 } });
  });

  it('hoje num sábado não conta como decorrido; o dia útil de hoje conta', async () => {
    const { DesempenhoService } = await import('../src/modules/relatorios/desempenho.service.js');
    const svc = new DesempenhoService(await prisma(T1));
    // 13/06/2026 é sábado: úteis até lá = 01,02,03,05,08,09,10,11,12 = 9
    expect((await svc.calcular({ mes: '2026-06' }, '2026-06-13')).diasUteis).toEqual({ total: 21, decorridos: 9 });
    expect((await svc.calcular({ mes: '2026-06' }, '2026-06-12')).diasUteis).toEqual({ total: 21, decorridos: 9 });
    expect((await svc.calcular({ mes: '2026-06' }, '2026-06-15')).diasUteis).toEqual({ total: 21, decorridos: 10 });
  });

  it('mês passado: todos os dias úteis decorridos', async () => {
    const r = await painel(owner, '?mes=2026-05');
    expect(r.diasUteis).toEqual({ total: 20, decorridos: 20 });
    expect(r.recebido).toBe('3000.00');
    expect(r.quantidade.qtd).toBe(5);
    expect(r.projecao).toBe('3000.00');
  });

  it('virada de fuso: entrega às 22h de 30/06 em São Paulo (01h UTC de 01/07) é de junho', async () => {
    const db = await prisma(T1);
    const b = await base(owner, T1);
    const osId = await receita(owner, T1, b, 50, '2026-06-30', '2026-07-01T01:00:00.000Z');
    const { DesempenhoService } = await import('../src/modules/relatorios/desempenho.service.js');
    const svc = new DesempenhoService(db);
    const fim = await svc.calcular({ mes: '2026-06' }, '2026-06-30');
    const antes = await svc.calcular({ mes: '2026-06' }, '2026-06-29');
    expect(fim.quantidade!.qtd).toBe(antes.quantidade!.qtd + 1); // só a OS das 22h de 30/06 entra no último dia
    await db.ordemServico.update({ where: { id: osId }, data: { status: 'CANCELADA' } });
  });

  it('Qtd 0 → ticket nulo; sem meta e PE indefinido → sem alvo, com aviso, e os demais números aparecem', async () => {
    await salvar(owner3, '2026-06', uteis('2026-06', [4]));
    const r = await painel(owner3);
    expect(r.calendarioInformado).toBe(true);
    expect(r.alvo).toEqual({ valor: null, origem: null });
    expect(r.metaDiaria).toBeNull();
    expect(r.esperado).toBeNull();
    expect(r.performancePct).toBeNull();
    expect(r.recebido).toBe('0.00');
    expect(r.ticket!.valor).toBeNull();
    expect(r.quantidade!.mediaHistorica).toBeNull();
    expect(r.avisos.join(' ')).toMatch(/alvo/i);
    expect(r.avisos.join(' ')).toMatch(/média diária histórica/i);
    expect(r.projecao).toBe('0.00');
  });

  it('mês futuro além do próximo mês → 400 (consulta do painel)', async () => {
    const res = await owner.raw('GET', `${URL}?mes=2026-09`);
    expect(res.statusCode).toBe(400);
  });
});

describe('calendário de dias úteis', () => {
  it('GET sem calendário salvo → informado:false com a sugestão seg–sex', async () => {
    const r = (await owner.get('/api/v1/relatorios/calendario/2026-07')).data;
    expect(r.informado).toBe(false);
    expect(r.dias).toEqual(uteis('2026-07'));
  });

  it('salvar duas vezes é idempotente (mesmo estado, um registro)', async () => {
    const dias = uteis('2026-07', [3]);
    const a = await salvar(owner, '2026-07', dias);
    const b = await salvar(manager, '2026-07', dias);
    expect(a.dias).toEqual(dias);
    expect(b.dias).toEqual(dias);
    expect(await (await prisma(T1)).calendarioUtil.count({ where: { mes: '2026-07' } })).toBe(1);
    expect((await owner.get('/api/v1/relatorios/calendario/2026-07')).data.informado).toBe(true);
  });

  it('meses passados, o corrente e o próximo são editáveis; além do próximo → 400', async () => {
    await salvar(owner, '2025-01', uteis('2025-01'));
    await salvar(owner, '2026-07', uteis('2026-07'));
    const res = await owner.raw('PUT', '/api/v1/relatorios/calendario/2026-08', { dias: uteis('2026-08') });
    expect(res.statusCode).toBe(400);
    expect(JSON.parse(res.payload).error.message).toMatch(/próximo/i);
  });

  it('data fora do mês → 400; data inválida → 400', async () => {
    const fora = await owner.raw('PUT', '/api/v1/relatorios/calendario/2026-07', { dias: ['2026-07-01', '2026-08-03'] });
    expect(fora.statusCode).toBe(400);
    expect(JSON.parse(fora.payload).error.message).toMatch(/pertencer ao mês/i);
    const inval = await owner.raw('PUT', '/api/v1/relatorios/calendario/2026-07', { dias: ['2026-07-32'] });
    expect(inval.statusCode).toBe(400);
  });

  it('recepção e mecânico → 403 no painel e no calendário (leitura e escrita)', async () => {
    for (const api of [recep, mecanico]) {
      expect((await api.raw('GET', URL)).statusCode).toBe(403);
      expect((await api.raw('GET', '/api/v1/relatorios/calendario/2026-06')).statusCode).toBe(403);
      expect((await api.raw('PUT', '/api/v1/relatorios/calendario/2026-06', { dias: [] })).statusCode).toBe(403);
    }
  });

  it('gerente pode editar e consultar o painel', async () => {
    expect((await manager.raw('GET', URL)).statusCode).toBe(200);
  });

  it('isolamento entre tenants: o calendário e o painel de A não vazam para B', async () => {
    const r = (await owner2.get('/api/v1/relatorios/calendario/2026-06')).data;
    expect(r.informado).toBe(false);
    const p = await painel(owner2);
    expect(p.calendarioInformado).toBe(false);
  });
});

describe('nada além do painel é bloqueado pelo calendário', () => {
  it('visão financeira, Indicadores e DRE respondem igual com e sem calendário', async () => {
    const urls = [
      '/api/v1/financeiro/visao?mes=2026-05',
      '/api/v1/relatorios/indicadores?de=2025-12&ate=2026-06',
      '/api/v1/relatorios/dre?mes=2026-05&regime=competencia',
      '/api/v1/relatorios/dre?mes=2026-05&regime=caixa',
    ];
    const com = [];
    for (const u of urls) com.push(await (await owner.raw('GET', u)).payload);
    // owner3 não tem calendário em maio; T1 tem. Remove o de T1 e compara com ele mesmo.
    await (await prisma(T1)).calendarioUtil.deleteMany({});
    for (const [i, u] of urls.entries()) {
      const res = await owner.raw('GET', u);
      expect(res.statusCode, u).toBe(200);
      expect(res.payload, u).toBe(com[i]);
    }
    expect((await painel(owner)).calendarioInformado).toBe(false);
  });
});
