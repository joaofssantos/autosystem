import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { FastifyInstance } from 'fastify';

import { makeApi, sufixo } from './helpers/api.js';
import { migrar } from './helpers/tenants.js';

// W2-9 anexo — I3 (aviso de categorias sem natureza), I4 (período todo no futuro), I5 (categoria de sistema
// "Comissão funcionário" fora do CF). "Hoje" = 2026-06-15.

vi.mock('@clerk/backend', () => ({
  async verifyToken(token: string) {
    const [prefixo, role, schema] = String(token).split(':');
    if (prefixo !== 'teste') throw new Error('token inválido (stub de teste)');
    return { sub: `teste-${role}`, role, tenantSchema: schema, tenantId: schema };
  },
}));
process.env.CLERK_JWT_KEY = 'chave-falsa-de-teste';

const RUN = sufixo();
const T1 = `tenant_indw29_${RUN}`;
const HOJE = '2026-06-15';
const URL = '/api/v1/relatorios/indicadores';

let app: FastifyInstance;
const owner = makeApi(() => app, { authorization: `Bearer teste:owner:${T1}` });
const prisma = async () => (await import('../src/lib/prisma-tenant.js')).getPrismaClient(T1);

let caixa: string;
const mkCategoria = async (titulo: string, extra: Record<string, unknown> = {}) =>
  (await prisma()).categoriaFinanceira.create({ data: { titulo: `${titulo} ${sufixo()}`, tipo: 'DESPESA', natureza: null, ...extra } });

async function pagar(categoriaId: string, valor: number, dia: string) {
  const r = await owner.call('/api/v1/financeiro/despesas', {
    descricao: `Desp ${sufixo()}`, categoriaId, valor, dataCompetencia: dia, vencimento: dia, modo: 'AVISTA',
  });
  await owner.call(`/api/v1/financeiro/titulos-pagar/${r.titulos[0].id}/baixas`, { valor, dataPagamento: dia, contaId: caixa });
}

const ind = async (qs: string) => (await owner.get(`${URL}${qs}`)).data;

beforeAll(async () => {
  vi.setSystemTime(new Date(`${HOJE}T15:00:00.000Z`));
  migrar(T1);
  app = (await import('../src/server.js')).app;
  await app.ready();
  const { seedFinanceiroPadrao } = await import('../src/modules/financeiro/financeiro.seed.js');
  await seedFinanceiroPadrao(await prisma(), 'teste');
  caixa = ((await owner.get('/api/v1/financeiro/contas')).data as Array<{ id: string; nome: string }>).find((c) => c.nome === 'Caixa')!.id;
}, 180000);
afterAll(async () => {
  await app?.close();
});

describe('I4 — período todo no futuro', () => {
  it('de e ate depois do mês corrente → 400 com mensagem clara', async () => {
    const res = await owner.raw('GET', `${URL}?de=2026-08&ate=2026-10`);
    expect(res.statusCode).toBe(400);
    expect(JSON.parse(res.payload).error.message).toMatch(/futuro/i);
  });

  it('só o mês final no futuro continua 200, ajustado ao mês corrente', async () => {
    const r = await ind('?de=2026-04&ate=2026-09');
    expect(r.periodo.ate).toBe('2026-06');
    expect(r.periodo.de <= r.periodo.ate).toBe(true);
  });
});

describe('I3 — aviso de categorias sem natureza', () => {
  it('conta as categorias sem natureza que tiveram baixa no período (mesmo inativas/excluídas); ignora as sem baixa', async () => {
    const comBaixa = await mkCategoria('Sem natureza com baixa');
    const inativaComBaixa = await mkCategoria('Sem natureza inativa');
    await mkCategoria('Sem natureza sem baixa');
    const foraDoPeriodo = await mkCategoria('Sem natureza baixa em jan');
    await pagar(comBaixa.id, 100, '2026-03-05');
    await pagar(inativaComBaixa.id, 50, '2026-03-06');
    await (await prisma()).categoriaFinanceira.update({ where: { id: inativaComBaixa.id }, data: { ativa: false } });
    await pagar(foraDoPeriodo.id, 30, '2026-01-10');
    const r = await ind('?de=2026-03&ate=2026-05');
    expect(r.categoriasSemNatureza).toBe(2);
    expect(r.avisos.join(' ')).toMatch(/2 categoria\(s\) de despesa sem natureza/);
  });

  it('sem baixa de categoria sem natureza no período → sem aviso', async () => {
    const r = await ind('?de=2026-04&ate=2026-05');
    expect(r.categoriasSemNatureza).toBe(0);
    expect(r.avisos.join(' ')).not.toMatch(/sem natureza/i);
  });
});

describe('I5 — "Comissão funcionário" (categoria de sistema) fica fora do CF', () => {
  it('conta paga nela não entra no CF nem no CO; a tela recebe o aviso', async () => {
    const db = await prisma();
    const variavel = await mkCategoria('Variável I5', { natureza: 'VARIAVEL', tipoGasto: 'CUSTO' });
    const sistema = await db.categoriaFinanceira.findFirstOrThrow({ where: { titulo: 'Comissão funcionário' } });
    await pagar(variavel.id, 200, '2026-02-10');
    await pagar(sistema.id, 500, '2026-02-11');
    const r = await ind('?de=2026-02&ate=2026-02');
    expect(r.meses[0].cf).toBe('200.00');
    expect(r.meses[0].co).toBe('0.00');
    expect(r.avisos.join(' ')).toMatch(/Comissão funcionário/);
  });

  it('a marcação é estável: renomear a categoria não a devolve ao CF', async () => {
    const db = await prisma();
    const sistema = await db.categoriaFinanceira.findFirstOrThrow({ where: { titulo: 'Comissão funcionário' } });
    await db.categoriaFinanceira.update({ where: { id: sistema.id }, data: { titulo: `Renomeada ${sufixo()}` } });
    const r = await ind('?de=2026-02&ate=2026-02');
    expect(r.meses[0].cf).toBe('200.00');
  });

  it('o aviso usa o título atual da categoria marcada (renomeada pelo dono)', async () => {
    const db = await prisma();
    const marcada = await db.categoriaFinanceira.findFirstOrThrow({ where: { chaveSistema: 'COMISSAO_FUNCIONARIO' } });
    const r = await ind('?de=2026-02&ate=2026-02');
    expect(r.avisos.join(' ')).toContain(`"${marcada.titulo}"`);
    expect(r.avisos.join(' ')).not.toContain('"Comissão funcionário"');
  });

  it('sem conta paga na categoria de sistema → sem aviso', async () => {
    const r = await ind('?de=2026-04&ate=2026-04');
    expect(r.avisos.join(' ')).not.toMatch(/Comissão funcionário/);
  });
});

describe('Minor 2 — o dono escolhe a categoria "de comissões"', () => {
  const gerente = () => makeApi(() => app, { authorization: `Bearer teste:manager:${T1}` });
  const recep = () => makeApi(() => app, { authorization: `Bearer teste:receptionist:${T1}` });
  const marcar = (api: ReturnType<typeof makeApi>, id: string, comissao: boolean) =>
    api.raw('PUT', `/api/v1/financeiro/categorias/${id}/comissao`, { comissao });
  const lista = async () => (await owner.get('/api/v1/financeiro/categorias')).data as Array<{ id: string; comissao: boolean }>;

  it('só o dono marca (403 para gerente e recepção); a marca é única e migra de uma categoria para outra', async () => {
    const a = await mkCategoria('Comissões A', { natureza: 'VARIAVEL', tipoGasto: 'CUSTO' });
    const b = await mkCategoria('Comissões B', { natureza: 'VARIAVEL', tipoGasto: 'CUSTO' });
    expect((await marcar(gerente(), a.id, true)).statusCode).toBe(403);
    expect((await marcar(recep(), a.id, true)).statusCode).toBe(403);
    expect((await marcar(owner, a.id, true)).statusCode).toBe(200);
    expect((await lista()).filter((c) => c.comissao).map((c) => c.id)).toEqual([a.id]);
    expect((await marcar(owner, b.id, true)).statusCode).toBe(200);
    expect((await lista()).filter((c) => c.comissao).map((c) => c.id)).toEqual([b.id]);
    // desmarcar uma que não é a marcada não mexe na marcada
    expect((await marcar(owner, a.id, false)).statusCode).toBe(200);
    expect((await lista()).filter((c) => c.comissao).map((c) => c.id)).toEqual([b.id]);
  });

  it('receita e categoria excluída não podem ser a de comissões (422/404)', async () => {
    const receita = await (await prisma()).categoriaFinanceira.create({ data: { titulo: `Receita M2 ${sufixo()}`, tipo: 'RECEITA' } });
    expect((await marcar(owner, receita.id, true)).statusCode).toBe(422);
    const morta = await mkCategoria('Excluída M2', { deletedAt: new Date() });
    expect((await marcar(owner, morta.id, true)).statusCode).toBe(404);
  });

  it('a categoria marcada passa a ficar fora do CF; sem nenhuma marcada, os indicadores avisam', async () => {
    const a = await mkCategoria('Comissões C', { natureza: 'VARIAVEL', tipoGasto: 'CUSTO' });
    await owner.raw('PUT', `/api/v1/financeiro/categorias/${a.id}/comissao`, { comissao: true });
    await pagar(a.id, 300, '2026-03-10');
    const com = await ind('?de=2026-03&ate=2026-03');
    expect(com.meses[0].cf).toBe('0.00');
    expect(com.avisos.join(' ')).not.toMatch(/nenhuma categoria.*comiss/i);

    await owner.raw('PUT', `/api/v1/financeiro/categorias/${a.id}/comissao`, { comissao: false });
    const sem = await ind('?de=2026-03&ate=2026-03');
    expect(sem.avisos.join(' ')).toMatch(/nenhuma categoria.*comiss/i);
    expect(sem.meses[0].cf).toBe('300.00');
  });
});
