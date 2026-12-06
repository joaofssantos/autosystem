import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { FastifyInstance } from 'fastify';

import { json, makeApi, sufixo } from './helpers/api.js';
import { migrar } from './helpers/tenants.js';

// Anexo G1–G5 da W1-10 (pendências do QA), j-20261206-20.

vi.mock('@clerk/backend', () => ({
  async verifyToken(token: string) {
    const [prefixo, role, schema] = String(token).split(':');
    if (prefixo !== 'teste') throw new Error('token inválido (stub de teste)');
    return { sub: `teste-${role}`, role, tenantSchema: schema, tenantId: schema };
  },
}));
vi.mock('../src/jobs/whatsapp.job.js', () => ({
  whatsappQueue: { add: vi.fn(async () => ({})) },
  registerWhatsappJob: vi.fn(),
}));
process.env.CLERK_JWT_KEY = 'chave-falsa-de-teste';

const T = `tenant_prevg_${sufixo()}`;
let app: FastifyInstance;
const owner = makeApi(() => app, { authorization: `Bearer teste:owner:${T}` });

beforeAll(async () => {
  migrar(T);
  app = (await import('../src/server.js')).app;
  await app.ready();
}, 180000);
afterAll(async () => {
  await app?.close();
});

const prisma = async () => (await import('../src/lib/prisma-tenant.js')).getPrismaClient(T);
const fila = async () => (await import('../src/jobs/whatsapp.job.js')).whatsappQueue.add as unknown as ReturnType<typeof vi.fn>;
beforeEach(async () => {
  (await fila()).mockReset().mockImplementation(async () => ({}));
});

const criarServico = (extra: Record<string, unknown> = {}) =>
  owner.call('/api/v1/servicos', { nome: `Troca ${sufixo()}`, categoria: 'LUBRIFICACAO', ...extra });
async function criarPeca(extra: Record<string, unknown> = {}) {
  const p = await owner.call('/api/v1/estoque/produtos', { nome: `Filtro ${sufixo()}`, categoria: 'FILTRO', precoCompra: 20, precoVenda: 40, ...extra });
  await owner.call('/api/v1/estoque/movimentacoes', { produtoId: p.id, tipo: 'ENTRADA', quantidade: 50, custo: 20, motivo: 't' });
  return p;
}
const itemServico = (tipoServicoId: string) => ({ tipo: 'MAO_OBRA', tipoServicoId, descricao: 'Serviço', quantidade: 1, precoUnitario: 100 });
const itemPeca = (produtoId: string) => ({ tipo: 'PECA', produtoId, descricao: 'Peça', quantidade: 1, precoUnitario: 40 });
const addItem = (osId: string, body: unknown) => owner.call(`/api/v1/os/${osId}/itens`, body);
const deOs = async (osId: string) => (await prisma()).preventiva.findMany({ where: { ordemServicoId: osId } }) as Promise<any[]>;

async function entregarEm(osId: string, dia: string, kmSaida: number) {
  await owner.transitar(osId, 'EM_EXECUCAO');
  await owner.transitar(osId, 'PRONTA');
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(`${dia}T15:00:00Z`));
  try {
    return await owner.raw('POST', `/api/v1/os/${osId}/status`, { novoStatus: 'ENTREGUE', kmSaida });
  } finally {
    vi.useRealTimers();
  }
}

describe('G1 — no máximo uma preventiva viva por produto/serviço por OS', () => {
  it('mesmo serviço 2× e mesma peça 2× na mesma OS geram uma preventiva cada', async () => {
    const s = await criarServico({ validadeMeses: 6 });
    const f = await criarPeca({ validadeKm: 10000 });
    const { osId } = await owner.criarOsVazia();
    await addItem(osId, itemServico(s.id));
    await addItem(osId, itemServico(s.id));
    await addItem(osId, itemPeca(f.id));
    await addItem(osId, itemPeca(f.id));
    const res = await entregarEm(osId, '2026-01-10', 50000);
    expect(res.statusCode, res.payload).toBe(200);
    const linhas = await deOs(osId);
    expect(linhas.filter((l) => l.tipoServicoId === s.id)).toHaveLength(1);
    expect(linhas.filter((l) => l.produtoId === f.id)).toHaveLength(1);
  });
});

describe('G2 — teto de km (int4)', () => {
  it('kmSaida e kmEntrada acima de 9.999.999 → 400; no teto → 200', async () => {
    const s = await criarServico({ validadeKm: 1_000_000 });
    const { osId, clienteId, veiculoId } = await owner.criarOsVazia();
    await addItem(osId, itemServico(s.id));
    await owner.transitar(osId, 'EM_EXECUCAO');
    await owner.transitar(osId, 'PRONTA');
    const ruim = await owner.raw('POST', `/api/v1/os/${osId}/status`, { novoStatus: 'ENTREGUE', kmSaida: 2_147_483_647 });
    expect(ruim.statusCode).toBe(400);
    const ruim2 = await owner.raw('POST', '/api/v1/os', { clienteId, veiculoId, kmEntrada: 10_000_000 });
    expect(ruim2.statusCode).toBe(400);
    const ok = await owner.raw('POST', `/api/v1/os/${osId}/status`, { novoStatus: 'ENTREGUE', kmSaida: 9_999_999 });
    expect(ok.statusCode, ok.payload).toBe(200);
    expect((await deOs(osId))[0].kmPrevisto).toBe(10_999_999);
  });
});

describe('G3 — substituir uma preventiva AGENDADA realiza o agendamento', () => {
  it('agendamento ligado vira REALIZADO na mesma transação', async () => {
    const s = await criarServico({ validadeMeses: 6 });
    const a = await owner.criarOsVazia();
    await addItem(a.osId, itemServico(s.id));
    await entregarEm(a.osId, '2026-01-10', 50000);
    const [antiga] = await deOs(a.osId);
    const ag = await owner.call(`/api/v1/preventivas/${antiga.id}/agendar`, { inicio: '2026-07-20T13:00:00Z', duracaoMin: 60 });
    const agId = ag.agendamentoId as string;
    const db = await prisma();
    expect((await db.agendamento.findUniqueOrThrow({ where: { id: agId } })).situacao).toBe('ABERTO');

    const b = await owner.call('/api/v1/os', { clienteId: a.clienteId, veiculoId: a.veiculoId, kmEntrada: 50100 });
    await addItem(b.id, itemServico(s.id));
    await entregarEm(b.id, '2026-07-01', 56000);
    expect((await db.preventiva.findUniqueOrThrow({ where: { id: antiga.id } })).situacao).toBe('REALIZADA');
    expect((await db.agendamento.findUniqueOrThrow({ where: { id: agId } })).situacao).toBe('REALIZADO');
  });
});

describe('G4 — listagem: período, só-km, paginação e atrasadas no SQL', () => {
  it('período considera só as com data; "porKm" lista as só-km; paginação com total correto', async () => {
    const s = await criarServico({ validadeMeses: 1 });
    const f = await criarPeca({ validadeKm: 5000 });
    await (await prisma()).preventiva.updateMany({ data: { deletedAt: new Date() } }); // só as desta suíte contam
    const mk = async (dia: string, comData: boolean) => {
      const { osId } = await owner.criarOsVazia();
      await addItem(osId, comData ? itemServico(s.id) : itemPeca(f.id));
      await entregarEm(osId, dia, 1000);
      return (await deOs(osId))[0];
    };
    // 3 atrasadas com data (passado), 1 futura com data (2027-12), 1 só-km (km do veículo 1000 < 6000: não atrasada)
    const a1 = await mk('2026-01-10', true);
    const a2 = await mk('2026-02-10', true);
    const a3 = await mk('2026-03-10', true);
    const fut = await mk('2027-11-10', true);
    const soKm = await mk('2026-04-10', false);
    const L = async (qs: string) => json<any>(await owner.raw('GET', `/api/v1/preventivas?${qs}`));

    const periodo = await L('de=2026-02-01&ate=2026-03-31');
    expect(periodo.data.map((d: any) => d.id).sort()).toEqual([a1.id, a2.id].sort());
    expect(periodo.data.some((d: any) => d.id === soKm.id)).toBe(false);

    const km = await L('porKm=true');
    expect(km.data.map((d: any) => d.id)).toEqual([soKm.id]);
    const semFiltro = await L('');
    expect(semFiltro.data.some((d: any) => d.id === soKm.id)).toBe(true);

    const atr = await L('atrasadas=true&pageSize=2&page=1');
    expect(atr.meta.total).toBe(3);
    expect(atr.data).toHaveLength(2);
    const atr2 = await L('atrasadas=true&pageSize=2&page=2');
    expect(atr2.data).toHaveLength(1);
    const naoAtr = await L('atrasadas=false');
    expect(naoAtr.meta.total).toBe(2);
    expect(naoAtr.data.map((d: any) => d.id).sort()).toEqual([fut.id, soKm.id].sort());
  });
});

describe('R2/m2 — "porKm" com e sem período', () => {
  it('sem período: só km sem data; com período: data no período OU (sem data e com km)', async () => {
    const sData = await criarServico({ validadeMeses: 1 });
    const sAmbos = await criarServico({ validadeMeses: 1, validadeKm: 5000 });
    const f = await criarPeca({ validadeKm: 5000 });
    await (await prisma()).preventiva.updateMany({ data: { deletedAt: new Date() } });
    const mk = async (dia: string, item: Record<string, unknown>) => {
      const { osId } = await owner.criarOsVazia();
      await addItem(osId, item);
      await entregarEm(osId, dia, 1000);
      return (await deOs(osId))[0];
    };
    const soData = await mk('2026-02-10', itemServico(sData.id)); // prevista 2026-03-10
    const ambos = await mk('2026-02-10', itemServico(sAmbos.id)); // 2026-03-10 + km
    const soKm = await mk('2026-02-10', itemPeca(f.id));
    const fora = await mk('2026-08-10', itemServico(sData.id)); // 2026-09-10
    const L = async (qs: string) => json<any>(await owner.raw('GET', `/api/v1/preventivas?${qs}`));
    const ids = (r: any) => r.data.map((d: any) => d.id).sort();

    expect(ids(await L('porKm=true'))).toEqual([soKm.id]);
    expect(ids(await L('de=2026-03-01&ate=2026-03-31&porKm=true'))).toEqual([soData.id, ambos.id, soKm.id].sort());
    expect(ids(await L('de=2026-03-01&ate=2026-03-31'))).toEqual([soData.id, ambos.id].sort());
    expect(ids(await L('de=2026-03-01&ate=2026-03-31&porKm=true')).includes(fora.id)).toBe(false);
  });
});

describe('G5 — reversão só se ainda estiver LEMBRADA', () => {
  async function pendente() {
    const s = await criarServico({ validadeMeses: 6 });
    const cliente = await owner.criarCliente({ whatsapp: '11977776666' });
    const { osId } = await owner.criarOsVazia(cliente.id);
    await addItem(osId, itemServico(s.id));
    await entregarEm(osId, '2026-01-10', 1000);
    return { p: (await deOs(osId))[0], cliente };
  }

  it('"lembrar agora": se a fila falha mas a preventiva já foi agendada, não volta atrás', async () => {
    const { p } = await pendente();
    const db = await prisma();
    (await fila()).mockImplementationOnce(async () => {
      await db.preventiva.update({ where: { id: p.id }, data: { situacao: 'AGENDADA' } });
      throw new Error('fila fora');
    });
    const res = await owner.raw('POST', `/api/v1/preventivas/${p.id}/lembrar`, {});
    expect(res.statusCode).toBeGreaterThanOrEqual(500);
    expect((await db.preventiva.findUniqueOrThrow({ where: { id: p.id } })).situacao).toBe('AGENDADA');
  });

  it('job: se a fila falha mas a preventiva mudou, não reverte; se continua LEMBRADA, volta a PENDENTE', async () => {
    const a = await pendente();
    const b = await pendente();
    const db = await prisma();
    const cfg = (await db.configuracaoCrm.findFirst()) ?? (await db.configuracaoCrm.create({ data: {} }));
    await db.configuracaoCrm.update({
      where: { id: cfg.id },
      data: { lembreteInatividade: false, lembreteAniversario: false, lembreteRevisao: true, cobrancaAutomatica: false },
    });
    await db.preventiva.updateMany({ where: { id: { notIn: [a.p.id, b.p.id] }, situacao: 'PENDENTE' }, data: { situacao: 'CANCELADA' } });
    (await fila()).mockImplementation(async (...args: any[]) => {
      const d = args[1];
      if (d?.clienteId === a.cliente.id && d.interacaoTipo === 'PREVENTIVA') {
        await db.preventiva.update({ where: { id: a.p.id }, data: { situacao: 'CANCELADA' } });
      }
      throw new Error('fila fora');
    });
    const { verificarLembretesCrm } = await import('../src/jobs/crm-lembretes.job.js');
    await verificarLembretesCrm(db, T, new Date('2026-09-01T15:00:00Z')).catch(() => {});
    expect((await db.preventiva.findUniqueOrThrow({ where: { id: a.p.id } })).situacao).toBe('CANCELADA');
    expect((await db.preventiva.findUniqueOrThrow({ where: { id: b.p.id } })).situacao).toBe('PENDENTE');
  });
});
