import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { FastifyInstance } from 'fastify';

import { makeApi, sufixo } from './helpers/api.js';
import { migrar } from './helpers/tenants.js';

// W2-6 rodada 2 — correções do QA: (1) caixa de tenant NOVO igual ao de tenant LEGADO; (2) imposto pago só sai da competência
// com as DUAS alíquotas; (3) uma categoria não troca de marca em silêncio. "Hoje" = 2026-06-15.

vi.mock('@clerk/backend', () => ({
  async verifyToken(token: string) {
    const [prefixo, role, schema] = String(token).split(':');
    if (prefixo !== 'teste') throw new Error('token inválido (stub de teste)');
    return { sub: `teste-${role}`, role, tenantSchema: schema, tenantId: schema };
  },
}));
process.env.CLERK_JWT_KEY = 'chave-falsa-de-teste';

const RUN = sufixo();
const NOVO = `tenant_r2_novo_${RUN}`;
const LEGADO = `tenant_r2_leg_${RUN}`;
const SEMGRUPO = `tenant_r2_sg_${RUN}`;
const ALIQ = `tenant_r2_aliq_${RUN}`;
const HOJE = '2026-06-15';
const URL = '/api/v1/relatorios/dre';

let app: FastifyInstance;
const como = (role: string, schema: string) => makeApi(() => app, { authorization: `Bearer teste:${role}:${schema}` });
const prisma = async (schema: string) => (await import('../src/lib/prisma-tenant.js')).getPrismaClient(schema);

type Dre = { linhas: Array<{ chave: string; valor: string }>; totais: Record<string, string>; avisos: Array<{ codigo: string; mensagem: string }> };
const num = (s: string) => Number(s);
const fecha = (t: Record<string, string>) =>
  num(t.RB!) - num(t.deducoes!) - num(t.CSMV!) - num(t.admin!) - num(t.financeiras!) - num(t.naoOperacionais!) + num(t.receitasNaoOperacionais!);
const valorDe = (d: Dre, chave: string) => d.linhas.find((l) => l.chave === chave)?.valor;

async function cat(schema: string, titulo: string) {
  return (await (await prisma(schema)).categoriaFinanceira.findFirstOrThrow({ where: { titulo, deletedAt: null } })).id;
}

/** Cenário do QA: OS paga (peças 1000 + MO 500), Fornecedor 1000, Impostos 200 e Custo fixo 300, tudo pago em maio/2026. */
async function cenarioCaixa(schema: string) {
  const api = como('owner', schema);
  const caixa = ((await api.get('/api/v1/financeiro/contas')).data as Array<{ id: string; nome: string }>).find((c) => c.nome === 'Caixa')!.id;
  const forma = await api.criarForma({ tipo: 'BOLETO', maxParcelas: 1, diasPrimeiroVencimento: 0, intervaloDias: 30, baixaAutomatica: false, contaDestinoId: caixa });
  const { osId } = await api.criarOsDe(1500);
  const pag = await api.call(`/api/v1/os/${osId}/pagamentos`, { formaPagamentoId: forma.id, valor: 1500, efetuadoEm: '2026-05-10' });
  await api.call(`/api/v1/financeiro/titulos/${pag.titulos[0].id}/baixas`, { dataPagamento: '2026-05-10', contaId: caixa });
  await (await prisma(schema)).ordemServico.update({ where: { id: osId }, data: { totalPecas: 1000, totalMaoObra: 500, total: 1500 } });
  for (const [titulo, valor] of [['Fornecedor', 1000], ['Impostos', 200], ['Custo fixo', 300]] as const) {
    const r = await api.call('/api/v1/financeiro/despesas', {
      descricao: `Desp ${sufixo()}`, categoriaId: await cat(schema, titulo), valor, dataCompetencia: '2026-05-12', vencimento: '2026-05-12', modo: 'AVISTA',
    });
    await api.call(`/api/v1/financeiro/titulos-pagar/${r.titulos[0].id}/baixas`, { valor, dataPagamento: '2026-05-12', contaId: caixa });
  }
  return (await api.get(`${URL}?mes=2026-05&regime=caixa`)).data as Dre;
}

beforeAll(async () => {
  vi.setSystemTime(new Date(`${HOJE}T15:00:00.000Z`));
  for (const s of [NOVO, LEGADO, SEMGRUPO, ALIQ]) migrar(s);
  app = (await import('../src/server.js')).app;
  await app.ready();
  const { seedFinanceiroPadrao } = await import('../src/modules/financeiro/financeiro.seed.js');
  for (const s of [NOVO, LEGADO, SEMGRUPO, ALIQ]) await seedFinanceiroPadrao(await prisma(s), 'teste');
  // LEGADO: o que a migration deixa em tenant existente — grupo OPERACIONAL nas duas (e a marca por chave).
  await (await prisma(LEGADO)).categoriaFinanceira.updateMany({ where: { titulo: { in: ['Fornecedor', 'Impostos'] } }, data: { grupoDre: 'OPERACIONAL' } });
  // SEMGRUPO: o dono (ou dado antigo) deixou as duas marcadas sem grupo.
  await (await prisma(SEMGRUPO)).categoriaFinanceira.updateMany({ where: { titulo: { in: ['Fornecedor', 'Impostos'] } }, data: { grupoDre: null } });
}, 300000);
afterAll(async () => {
  await app?.close();
});

describe('Major 1 — DRE de caixa em tenant novo = tenant legado', () => {
  let legado: Dre;
  beforeAll(async () => {
    legado = await cenarioCaixa(LEGADO);
  }, 120000);

  it('o seed grava grupo OPERACIONAL em Fornecedor e Impostos (coerente com o legado), mantendo a marca', async () => {
    const db = await prisma(NOVO);
    for (const [titulo, chave] of [['Fornecedor', 'FORNECEDOR_PECAS'], ['Impostos', 'IMPOSTOS']] as const) {
      const c = await db.categoriaFinanceira.findFirstOrThrow({ where: { titulo } });
      expect(c.chaveSistema).toBe(chave);
      expect(c.grupoDre).toBe('OPERACIONAL');
    }
  });

  it('legado migrado: CSMV 1500 e MC 0 (referência)', () => {
    expect(legado.totais.CSMV).toBe('1500.00');
    expect(legado.totais.MC).toBe('0.00');
  });

  it('tenant NOVO, mesmos dados: mesmo resultado do legado e nenhum aviso de categoria sem grupo', async () => {
    const novo = await cenarioCaixa(NOVO);
    expect(novo.totais).toEqual(legado.totais);
    expect(novo.avisos.find((a) => a.codigo === 'CATEGORIAS_SEM_GRUPO')).toBeUndefined();
    const aberta = (await como('owner', NOVO).get(`${URL}?mes=2026-06&regime=competencia`)).data as Dre;
    expect(aberta.avisos.find((a) => a.codigo === 'CATEGORIAS_SEM_GRUPO')).toBeUndefined();
  }, 120000);

  it('robustez: Fornecedor/Impostos marcados mas SEM grupo valem como operacional no caixa e não geram aviso', async () => {
    const sg = await cenarioCaixa(SEMGRUPO);
    expect(sg.totais).toEqual(legado.totais);
    expect(sg.totais.admin).toBe('0.00');
    expect(sg.avisos.find((a) => a.codigo === 'CATEGORIAS_SEM_GRUPO')).toBeUndefined();
  }, 120000);
});

describe('Major 2 — imposto pago só sai da competência com as DUAS alíquotas', () => {
  const api = () => como('owner', ALIQ);
  const aliquotas = (s: number | null, p: number | null) => api().call('/api/v1/configuracoes', { aliquotaServicos: s, aliquotaPecas: p }, 'PUT');
  const dre = async () => (await api().get(`${URL}?mes=2026-05&regime=competencia`)).data as Dre;
  const aviso = (d: Dre, codigo: string) => d.avisos.find((a) => a.codigo === codigo);

  beforeAll(async () => {
    const db = await prisma(ALIQ);
    const cliente = await db.cliente.create({ data: { nome: `Cliente ${sufixo()}` } });
    const veiculo = await db.veiculo.create({ data: { clienteId: cliente.id, placa: `R${sufixo().slice(0, 6).toUpperCase()}`, marca: 'Fiat', modelo: 'Uno', ano: 2020 } });
    await db.ordemServico.create({
      data: { numero: `R2-${RUN}`, clienteId: cliente.id, veiculoId: veiculo.id, status: 'ENTREGUE', kmEntrada: 1, totalPecas: 500, totalMaoObra: 300, total: 800, entregueEm: new Date('2026-05-10T15:00:00Z') },
    });
    const caixa = ((await api().get('/api/v1/financeiro/contas')).data as Array<{ id: string; nome: string }>).find((c) => c.nome === 'Caixa')!.id;
    const r = await api().call('/api/v1/financeiro/despesas', {
      descricao: 'Imposto pago', categoriaId: await cat(ALIQ, 'Impostos'), valor: 80, dataCompetencia: '2026-05-14', vencimento: '2026-05-14', modo: 'AVISTA',
    });
    await api().call(`/api/v1/financeiro/titulos-pagar/${r.titulos[0].id}/baixas`, { valor: 80, dataPagamento: '2026-05-14', contaId: caixa });
  }, 120000);

  it('nenhuma alíquota: o pago entra (80); nada de IMPOSTOS_FORA', async () => {
    await aliquotas(null, null);
    const d = await dre();
    expect(valorDe(d, 'ded.imposto_pago')).toBe('80.00');
    expect(d.totais.deducoes).toBe('80.00');
    expect(aviso(d, 'IMPOSTOS_FORA')).toBeUndefined();
    expect(fecha(d.totais)).toBeCloseTo(num(d.totais.resultado!), 2);
  });

  it('só peças (10%): estimado 50 + pago 80 = 130, com aviso de configurar as duas', async () => {
    await aliquotas(null, 10);
    const d = await dre();
    expect(valorDe(d, 'ded.imposto_pecas')).toBe('50.00');
    expect(valorDe(d, 'ded.imposto_pago')).toBe('80.00');
    expect(d.totais.deducoes).toBe('130.00');
    expect(aviso(d, 'IMPOSTOS_FORA')).toBeUndefined();
    expect(d.avisos.some((a) => /Configure as duas alíquotas: com apenas uma, o imposto pago entra junto com o estimado e pode estar contado em dobro/.test(a.mensagem))).toBe(true);
    expect(fecha(d.totais)).toBeCloseTo(num(d.totais.resultado!), 2);
  });

  it('só serviços (10%): estimado 30 + pago 80 = 110, com o mesmo aviso', async () => {
    await aliquotas(10, null);
    const d = await dre();
    expect(valorDe(d, 'ded.imposto_servicos')).toBe('30.00');
    expect(valorDe(d, 'ded.imposto_pago')).toBe('80.00');
    expect(d.totais.deducoes).toBe('110.00');
    expect(aviso(d, 'IMPOSTOS_FORA')).toBeUndefined();
    expect(d.avisos.some((a) => /Configure as duas alíquotas/.test(a.mensagem))).toBe(true);
    expect(fecha(d.totais)).toBeCloseTo(num(d.totais.resultado!), 2);
  });

  it('as duas (10%): só o estimado (80), pago fora com IMPOSTOS_FORA e sem o aviso de "configure as duas"', async () => {
    await aliquotas(10, 10);
    const d = await dre();
    expect(valorDe(d, 'ded.imposto_pago')).toBeUndefined();
    expect(d.totais.deducoes).toBe('80.00');
    expect(aviso(d, 'IMPOSTOS_FORA')?.mensagem).toMatch(/80,00/);
    expect(d.avisos.some((a) => /Configure as duas alíquotas/.test(a.mensagem))).toBe(false);
    expect(fecha(d.totais)).toBeCloseTo(num(d.totais.resultado!), 2);
  });
});

describe('Minor — uma marca não sobrescreve outra em silêncio', () => {
  const api = () => como('owner', ALIQ);
  let id: string;
  beforeAll(async () => {
    id = (await (await prisma(ALIQ)).categoriaFinanceira.create({ data: { titulo: `Marca ${RUN}`, tipo: 'DESPESA', natureza: 'VARIAVEL', tipoGasto: 'CUSTO' } })).id;
  });
  const chaveAtual = async () => (await (await prisma(ALIQ)).categoriaFinanceira.findUniqueOrThrow({ where: { id } })).chaveSistema;

  it('com comissões marcada, PUT /marca IMPOSTOS → 422 e a marca de comissões fica', async () => {
    await api().call(`/api/v1/financeiro/categorias/${id}/comissao`, { comissao: true }, 'PUT');
    const r = await api().raw('PUT', `/api/v1/financeiro/categorias/${id}/marca`, { chave: 'IMPOSTOS', marcada: true });
    expect(r.statusCode).toBe(422);
    expect(r.body).toMatch(/Esta categoria já está marcada como Comissões; desmarque antes/);
    expect(await chaveAtual()).toBe('COMISSAO_FUNCIONARIO');
  });

  it('marcar a mesma chave de novo é idempotente', async () => {
    expect((await api().raw('PUT', `/api/v1/financeiro/categorias/${id}/comissao`, { comissao: true })).statusCode).toBe(200);
    expect((await api().raw('PUT', `/api/v1/financeiro/categorias/${id}/marca`, { chave: 'COMISSAO_FUNCIONARIO', marcada: true })).statusCode).toBe(200);
    expect(await chaveAtual()).toBe('COMISSAO_FUNCIONARIO');
  });

  it('desmarcar funciona; com Impostos marcada, PUT /comissao → 422 citando Impostos', async () => {
    await api().call(`/api/v1/financeiro/categorias/${id}/comissao`, { comissao: false }, 'PUT');
    expect(await chaveAtual()).toBeNull();
    await api().call(`/api/v1/financeiro/categorias/${id}/marca`, { chave: 'IMPOSTOS', marcada: true }, 'PUT');
    const r = await api().raw('PUT', `/api/v1/financeiro/categorias/${id}/comissao`, { comissao: true });
    expect(r.statusCode).toBe(422);
    expect(r.body).toMatch(/Esta categoria já está marcada como Impostos; desmarque antes/);
    expect(await chaveAtual()).toBe('IMPOSTOS');
    // desmarcar uma chave que não é a dela não mexe em nada
    expect((await api().raw('PUT', `/api/v1/financeiro/categorias/${id}/comissao`, { comissao: false })).statusCode).toBe(200);
    expect(await chaveAtual()).toBe('IMPOSTOS');
    await api().call(`/api/v1/financeiro/categorias/${id}/marca`, { chave: 'IMPOSTOS', marcada: false }, 'PUT');
    expect(await chaveAtual()).toBeNull();
  });
});
