import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { FastifyInstance } from 'fastify';

import { makeApi, sufixo } from './helpers/api.js';
import { migrar } from './helpers/tenants.js';

// W2-6 anexo — pendências do QA da W2-7: K1 (dupla contagem: compra de peça × CMV e imposto pago × estimado),
// K2 (imposto estimado sobre a base arredondada da linha) e K3 (lock consultivo por tenant). "Hoje" = 2026-06-15.

vi.mock('@clerk/backend', () => ({
  async verifyToken(token: string) {
    const [prefixo, role, schema] = String(token).split(':');
    if (prefixo !== 'teste') throw new Error('token inválido (stub de teste)');
    return { sub: `teste-${role}`, role, tenantSchema: schema, tenantId: schema };
  },
}));
process.env.CLERK_JWT_KEY = 'chave-falsa-de-teste';

const RUN = sufixo();
const T1 = `tenant_k_a_${RUN}`;
const T2 = `tenant_k_b_${RUN}`;
const HOJE = '2026-06-15';
const URL = '/api/v1/relatorios/dre';

let app: FastifyInstance;
const como = (role: string, schema: string) => makeApi(() => app, { authorization: `Bearer teste:${role}:${schema}` });
const owner = como('owner', T1);
const owner2 = como('owner', T2);
const prisma = async (schema: string) => (await import('../src/lib/prisma-tenant.js')).getPrismaClient(schema);

type Linha = { chave: string; valor: string };
type Dre = { linhas: Linha[]; totais: Record<string, string>; avisos: Array<{ codigo: string; mensagem: string }> };
const dre = async (qs: string) => (await owner.get(`${URL}?${qs}`)).data as Dre;
const valorDe = (d: Dre, chave: string) => d.linhas.find((l) => l.chave === chave)?.valor;
const num = (s: string) => Number(s);

let caixa: string;
let fornecedor: string;
let impostos: string;
let seq = 0;

async function despesa(categoriaId: string, valor: number, dia: string, pagar = false) {
  const r = await owner.call('/api/v1/financeiro/despesas', {
    descricao: `Desp ${sufixo()}`, categoriaId, valor, dataCompetencia: dia, vencimento: dia, modo: 'AVISTA',
  });
  if (pagar) await owner.call(`/api/v1/financeiro/titulos-pagar/${r.titulos[0].id}/baixas`, { valor, dataPagamento: dia, contaId: caixa });
  return r;
}

async function osEntregue(extra: { pecas: number; mo: number; entregue: string }) {
  const db = await prisma(T1);
  const cliente = await db.cliente.create({ data: { nome: `Cliente ${sufixo()}` } });
  const veiculo = await db.veiculo.create({ data: { clienteId: cliente.id, placa: `K${sufixo().slice(0, 6).toUpperCase()}`, marca: 'Fiat', modelo: 'Uno', ano: 2020 } });
  seq += 1;
  return db.ordemServico.create({
    data: {
      numero: `K${RUN}-${seq}`, clienteId: cliente.id, veiculoId: veiculo.id, status: 'ENTREGUE', kmEntrada: 1,
      totalPecas: extra.pecas, totalMaoObra: extra.mo, total: extra.pecas + extra.mo, entregueEm: new Date(extra.entregue),
    },
  });
}

const fecha = (t: Record<string, string>) =>
  num(t.RB!) - num(t.deducoes!) - num(t.CSMV!) - num(t.admin!) - num(t.financeiras!) - num(t.naoOperacionais!) + num(t.receitasNaoOperacionais!);

beforeAll(async () => {
  vi.setSystemTime(new Date(`${HOJE}T15:00:00.000Z`));
  for (const s of [T1, T2]) migrar(s);
  app = (await import('../src/server.js')).app;
  await app.ready();
  const { seedFinanceiroPadrao } = await import('../src/modules/financeiro/financeiro.seed.js');
  for (const s of [T1, T2]) await seedFinanceiroPadrao(await prisma(s), 'teste');
  caixa = ((await owner.get('/api/v1/financeiro/contas')).data as Array<{ id: string; nome: string }>).find((c) => c.nome === 'Caixa')!.id;
  const cats = (await owner.get('/api/v1/financeiro/categorias')).data as Array<{ id: string; titulo: string }>;
  fornecedor = cats.find((c) => c.titulo === 'Fornecedor')!.id;
  impostos = cats.find((c) => c.titulo === 'Impostos')!.id;
}, 240000);
afterAll(async () => {
  await app?.close();
});

describe('K1 — seed marca Fornecedor e Impostos por chave estável', () => {
  it('tenant novo: as duas categorias padrão têm a chave e grupo do DRE operacional', async () => {
    const db = await prisma(T1);
    const f = await db.categoriaFinanceira.findUnique({ where: { id: fornecedor } });
    const i = await db.categoriaFinanceira.findUnique({ where: { id: impostos } });
    expect(f?.chaveSistema).toBe('FORNECEDOR_PECAS');
    expect(f?.grupoDre).toBe('OPERACIONAL');
    expect(i?.chaveSistema).toBe('IMPOSTOS');
    expect(i?.grupoDre).toBe('OPERACIONAL');
  });

  it('o seed não marca nem desmarca nada em tenant que já tem categorias (preserva a escolha do dono)', async () => {
    await owner.call(`/api/v1/financeiro/categorias/${fornecedor}/marca`, { chave: 'FORNECEDOR_PECAS', marcada: false }, 'PUT');
    const { seedFinanceiroPadrao } = await import('../src/modules/financeiro/financeiro.seed.js');
    await seedFinanceiroPadrao(await prisma(T1), 'teste');
    const f = await (await prisma(T1)).categoriaFinanceira.findUnique({ where: { id: fornecedor } });
    expect(f?.chaveSistema).toBeNull();
    await owner.call(`/api/v1/financeiro/categorias/${fornecedor}/marca`, { chave: 'FORNECEDOR_PECAS', marcada: true }, 'PUT');
    expect((await (await prisma(T1)).categoriaFinanceira.findUnique({ where: { id: fornecedor } }))?.chaveSistema).toBe('FORNECEDOR_PECAS');
  });
});

describe('K1 — dupla contagem no DRE em competência (repro do QA)', () => {
  it('R$ 1.000 em Fornecedor e peça vendida no mesmo mês: o custo aparece UMA vez (CMV); aviso com o valor excluído; fechamento centavo a centavo', async () => {
    const db = await prisma(T1);
    const os = await osEntregue({ pecas: 500, mo: 0, entregue: '2026-05-10T15:00:00Z' });
    const produto = await db.produto.create({ data: { nome: `Peça K1 ${RUN}`, categoria: 'PECA' } });
    await db.movimentacaoEstoque.create({
      data: { produtoId: produto.id, tipo: 'SAIDA', quantidade: 1, custo: 200, osId: os.id, userId: 'teste', createdAt: new Date('2026-05-10T15:00:00Z') },
    });
    await despesa(fornecedor, 1000, '2026-05-12', true);

    const c = await dre('mes=2026-05&regime=competencia');
    expect(c.totais.MV).toBe('200.00');
    expect(c.totais.CSMV).toBe('200.00'); // sem os 1000 da compra (o CMV já cobre)
    expect(c.totais.admin).toBe('0.00');
    const aviso = c.avisos.find((a) => a.codigo === 'FORNECEDOR_PECAS_FORA');
    expect(aviso?.mensagem).toMatch(/1\.000,00/);
    expect(fecha(c.totais)).toBeCloseTo(num(c.totais.resultado!), 2);

    // Caixa: a compra entra normalmente (no caixa não há CMV nem estimativa sobre a compra).
    const k = await dre('mes=2026-05&regime=caixa');
    expect(num(k.totais.CSMV!) + num(k.totais.admin!)).toBeCloseTo(1000, 2);
    expect(k.avisos.find((a) => a.codigo === 'FORNECEDOR_PECAS_FORA')).toBeUndefined();
    expect(fecha(k.totais)).toBeCloseTo(num(k.totais.resultado!), 2);
  });

  it('Impostos com alíquota configurada ficam fora das despesas em competência (o estimado cobre), com aviso; no caixa entram', async () => {
    await owner.call('/api/v1/configuracoes', { aliquotaServicos: 10, aliquotaPecas: 10 }, 'PUT');
    await despesa(impostos, 80, '2026-05-14', true);
    const c = await dre('mes=2026-05&regime=competencia');
    expect(c.totais.admin).toBe('0.00');
    expect(c.totais.deducoes).toBe('50.00'); // só o estimado: 500 × 10%
    expect(c.avisos.find((a) => a.codigo === 'IMPOSTOS_FORA')?.mensagem).toMatch(/80,00/);
    expect(fecha(c.totais)).toBeCloseTo(num(c.totais.resultado!), 2);
    const k = await dre('mes=2026-05&regime=caixa');
    expect(num(k.totais.CSMV!) + num(k.totais.admin!)).toBeCloseTo(1080, 2);
  });

  it('Impostos SEM alíquota configurada entram nas deduções como imposto real (competência)', async () => {
    await owner.call('/api/v1/configuracoes', { aliquotaServicos: null, aliquotaPecas: null }, 'PUT');
    const c = await dre('mes=2026-05&regime=competencia');
    expect(valorDe(c, 'ded.imposto_pago')).toBe('80.00');
    expect(c.totais.deducoes).toBe('80.00');
    expect(c.totais.admin).toBe('0.00');
    expect(c.avisos.find((a) => a.codigo === 'IMPOSTOS_FORA')).toBeUndefined();
    expect(fecha(c.totais)).toBeCloseTo(num(c.totais.resultado!), 2);
  });

  it('o dono desmarca Fornecedor: a compra volta a entrar nas despesas (nada é decidido em silêncio)', async () => {
    await owner.call(`/api/v1/financeiro/categorias/${fornecedor}/marca`, { chave: 'FORNECEDOR_PECAS', marcada: false }, 'PUT');
    const c = await dre('mes=2026-05&regime=competencia');
    expect(num(c.totais.admin!) + num(c.totais.CSMV!)).toBeCloseTo(1200, 2);
    expect(c.avisos.find((a) => a.codigo === 'FORNECEDOR_PECAS_FORA')).toBeUndefined();
    await owner.call(`/api/v1/financeiro/categorias/${fornecedor}/marca`, { chave: 'FORNECEDOR_PECAS', marcada: true }, 'PUT');
  });

  it('marcar outra categoria move a marca (no máximo uma por chave); recepção → 403; categoria de receita → 422', async () => {
    const db = await prisma(T1);
    const outra = await db.categoriaFinanceira.create({ data: { titulo: `Peças ${RUN}`, tipo: 'DESPESA', natureza: 'VARIAVEL', tipoGasto: 'CUSTO' } });
    await owner.call(`/api/v1/financeiro/categorias/${outra.id}/marca`, { chave: 'FORNECEDOR_PECAS', marcada: true }, 'PUT');
    expect(await db.categoriaFinanceira.count({ where: { chaveSistema: 'FORNECEDOR_PECAS' } })).toBe(1);
    expect((await db.categoriaFinanceira.findUnique({ where: { id: fornecedor } }))?.chaveSistema).toBeNull();
    await owner.call(`/api/v1/financeiro/categorias/${fornecedor}/marca`, { chave: 'FORNECEDOR_PECAS', marcada: true }, 'PUT');
    const rec = await db.categoriaFinanceira.create({ data: { titulo: `Rec ${RUN}`, tipo: 'RECEITA' } });
    expect((await owner.raw('PUT', `/api/v1/financeiro/categorias/${rec.id}/marca`, { chave: 'IMPOSTOS', marcada: true })).statusCode).toBe(422);
    expect((await como('receptionist', T1).raw('PUT', `/api/v1/financeiro/categorias/${outra.id}/marca`, { chave: 'IMPOSTOS', marcada: true })).statusCode).toBe(403);
    expect((await owner.raw('PUT', `/api/v1/financeiro/categorias/${outra.id}/marca`, { chave: 'QUALQUER', marcada: true })).statusCode).toBe(400);
  });
});

describe('K2 — imposto estimado sobre a base arredondada da linha (competência)', () => {
  it('mão de obra e peças de 1,445 (3 casas): linha 1,45 × 10% = 0,15 (não 0,14)', async () => {
    await owner.call('/api/v1/configuracoes', { aliquotaServicos: 10, aliquotaPecas: 10 }, 'PUT');
    await osEntregue({ pecas: 1.445, mo: 1.445, entregue: '2026-04-10T15:00:00Z' });
    const c = await dre('mes=2026-04&regime=competencia');
    expect(valorDe(c, 'rb.os_mao_obra')).toBe('1.45');
    expect(valorDe(c, 'ded.imposto_servicos')).toBe('0.15');
    expect(valorDe(c, 'ded.imposto_pecas')).toBe('0.15');
    expect(fecha(c.totais)).toBeCloseTo(num(c.totais.resultado!), 2);
  });
});

describe('K3 — lock consultivo por tenant', () => {
  it('um lock da chave antiga (global) segurado em outro tenant NÃO trava a marcação deste tenant', async () => {
    const db2 = await prisma(T2);
    const db1 = await prisma(T1);
    const cat = await db1.categoriaFinanceira.create({ data: { titulo: `Lock ${RUN}`, tipo: 'DESPESA', natureza: 'VARIAVEL', tipoGasto: 'CUSTO' } });
    let liberar!: () => void;
    const segurar = new Promise<void>((r) => (liberar = r));
    let tomou!: () => void;
    const lockTomado = new Promise<void>((r) => (tomou = r));
    const dono = db2.$transaction(
      async (tx) => {
        await tx.$executeRawUnsafe(`SELECT pg_advisory_xact_lock(hashtext('categoria_comissao'))`);
        tomou();
        await segurar;
      },
      { timeout: 30000 },
    );
    await lockTomado;
    const put = owner.raw('PUT', `/api/v1/financeiro/categorias/${cat.id}/comissao`, { comissao: true });
    const r = await Promise.race([put.then(() => 'livre'), new Promise((res) => setTimeout(() => res('travado'), 2500))]);
    liberar();
    await dono;
    await put;
    expect(r).toBe('livre');
    await owner.call(`/api/v1/financeiro/categorias/${cat.id}/comissao`, { comissao: false }, 'PUT');
  }, 60000);

  it('corrida de marcações no mesmo tenant continua sem 5xx e com uma só marcada', async () => {
    const db = await prisma(T2);
    const a = await db.categoriaFinanceira.create({ data: { titulo: `Corr A ${RUN}`, tipo: 'DESPESA', natureza: 'VARIAVEL', tipoGasto: 'CUSTO' } });
    const b = await db.categoriaFinanceira.create({ data: { titulo: `Corr B ${RUN}`, tipo: 'DESPESA', natureza: 'VARIAVEL', tipoGasto: 'CUSTO' } });
    const status: number[] = [];
    for (let rodada = 0; rodada < 10; rodada += 1) {
      const rs = await Promise.all(
        [a.id, b.id, a.id, b.id].flatMap((id) => [
          owner2.raw('PUT', `/api/v1/financeiro/categorias/${id}/comissao`, { comissao: true }),
          owner2.raw('PUT', `/api/v1/financeiro/categorias/${id}/marca`, { chave: 'COMISSAO_FUNCIONARIO', marcada: true }),
        ]),
      );
      status.push(...rs.map((x) => x.statusCode));
      expect(await db.categoriaFinanceira.count({ where: { chaveSistema: 'COMISSAO_FUNCIONARIO' } })).toBe(1);
    }
    expect(status.filter((s) => s >= 500), status.join(',')).toEqual([]);
  }, 120000);
});
