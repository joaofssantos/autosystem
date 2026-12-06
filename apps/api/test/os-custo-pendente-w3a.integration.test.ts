import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { FastifyInstance } from 'fastify';

import { json, makeApi, sufixo } from './helpers/api.js';
import { migrar } from './helpers/tenants.js';

// W3-A rodada 2 — M-1: custo pendente informável em qualquer status (PATCH /os/:id/itens/:itemId/custo)
// + minors 3 e 4 (produto na troca de origem, descrição só com espaços) + preservação do custo pela recepção.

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
const TA = `tenant_custo_a_${RUN}`;
const TB = `tenant_custo_b_${RUN}`; // outro tenant (fornecedor de fora)

let app: FastifyInstance;
const como = (role: string, schema: string) => makeApi(() => app, { authorization: `Bearer teste:${role}:${schema}` });
const prisma = async (schema: string) => (await import('../src/lib/prisma-tenant.js')).getPrismaClient(schema);
const num = (v: unknown) => Number(v);

type Api = ReturnType<typeof como>;
const owner = como('owner', TA);
const manager = como('manager', TA);
const recep = como('receptionist', TA);
const mec = como('mechanic', TA);
const ownerB = como('owner', TB);

const addItem = (api: Api, osId: string, body: Record<string, unknown>) => api.raw('POST', `/api/v1/os/${osId}/itens`, body);
const putItem = (api: Api, osId: string, itemId: string, body: Record<string, unknown>) => api.raw('PUT', `/api/v1/os/${osId}/itens/${itemId}`, body);
const patchCusto = (api: Api, osId: string, itemId: string, body: Record<string, unknown>) =>
  api.raw('PATCH', `/api/v1/os/${osId}/itens/${itemId}/custo`, body);
const compraSemCusto = { tipo: 'PECA', origem: 'COMPRA_OS', descricao: 'Comprada pela recepção', quantidade: 2, precoUnitario: 80 };
const linhaDre = (d: { linhas: Array<{ chave: string; valor: string }> }, chave: string) => num(d.linhas.find((l) => l.chave === chave)?.valor ?? NaN);
const temAviso = (d: { avisos: Array<{ codigo: string }> }) => d.avisos.some((a) => a.codigo === 'CUSTO_COMPRA_OS_PENDENTE');

async function produto(api: Api, nome: string, precoVenda: number, estoque = 0) {
  const p = await api.call('/api/v1/estoque/produtos', { nome: `${nome} ${sufixo()}`, categoria: 'PECA', precoCompra: 10, precoVenda });
  if (estoque > 0) await api.call('/api/v1/estoque/movimentacoes', { produtoId: p.id, tipo: 'ENTRADA', quantidade: estoque, custo: 10, motivo: 'Entrada (teste)' });
  return p.id as string;
}
async function osComCompraPendente(extra: Record<string, unknown> = {}) {
  const { osId } = await owner.criarOsVazia();
  const res = await addItem(recep, osId, { ...compraSemCusto, ...extra });
  expect(res.statusCode, res.payload).toBe(200);
  return { osId, itemId: json(res).data.id as string };
}

beforeAll(async () => {
  for (const t of [TA, TB]) migrar(t);
  app = (await import('../src/server.js')).app;
  await app.ready();
}, 240000);
afterAll(async () => {
  await app?.close();
});

describe('M-1 — PATCH /os/:id/itens/:itemId/custo', () => {
  it('só quem tem custo:ver: recepção e mecânico → 403 e nada muda', async () => {
    const { osId, itemId } = await osComCompraPendente();
    for (const quem of [recep, mec]) {
      expect((await patchCusto(quem, osId, itemId, { custoUnitario: 12 })).statusCode).toBe(403);
    }
    const db = await prisma(TA);
    expect((await db.osItem.findUniqueOrThrow({ where: { id: itemId } })).custoUnitario).toBeNull();
  });

  it('dono e gerente informam o custo com 4 casas e o fornecedor; grava quem e quando', async () => {
    const { osId, itemId } = await osComCompraPendente();
    const forn = (await owner.call('/api/v1/fornecedores', { nome: `Forn ${sufixo()}` })).id;
    const res = await patchCusto(owner, osId, itemId, { custoUnitario: 12.3456, fornecedorId: forn });
    expect(res.statusCode, res.payload).toBe(200);
    const corpo = json(res);
    expect(num(corpo.data.custoUnitario)).toBe(12.3456);
    expect(corpo.data.fornecedor.id).toBe(forn);
    const db = await prisma(TA);
    const item = await db.osItem.findUniqueOrThrow({ where: { id: itemId } });
    expect(item.custoInformadoPor).toBe('teste-owner');
    expect(item.custoInformadoEm).toBeInstanceOf(Date);

    const ger = await patchCusto(manager, osId, itemId, { custoUnitario: 20 });
    expect(ger.statusCode, ger.payload).toBe(200);
    expect((await db.osItem.findUniqueOrThrow({ where: { id: itemId } })).custoInformadoPor).toBe('teste-manager');
  });

  it('só item PECA com origem COMPRA_OS (outros → 422)', async () => {
    const { osId } = await owner.criarOsVazia();
    const mo = await owner.adicionarMaoObra(osId, 100);
    const p = await produto(owner, 'Filtro', 50, 5);
    const est = json(await addItem(owner, osId, { tipo: 'PECA', produtoId: p, descricao: 'Filtro', precoUnitario: 0 })).data;
    const cli = json(await addItem(owner, osId, { tipo: 'PECA', produtoId: p, origem: 'CLIENTE', descricao: 'Do cliente', precoUnitario: 0 })).data;
    for (const id of [mo.id, est.id, cli.id]) {
      expect((await patchCusto(owner, osId, id, { custoUnitario: 5 })).statusCode).toBe(422);
    }
    expect((await patchCusto(owner, osId, '11111111-1111-4111-8111-111111111111', { custoUnitario: 5 })).statusCode).toBe(404);
  });

  it('validações: custo ≥ 0, obrigatório; fornecedor ativo e do tenant (400)', async () => {
    const { osId, itemId } = await osComCompraPendente();
    expect((await patchCusto(owner, osId, itemId, { custoUnitario: -1 })).statusCode).toBe(400);
    expect((await patchCusto(owner, osId, itemId, {})).statusCode).toBe(400);
    const deFora = (await ownerB.call('/api/v1/fornecedores', { nome: 'Fora' })).id;
    expect((await patchCusto(owner, osId, itemId, { custoUnitario: 1, fornecedorId: deFora })).statusCode).toBe(400);
    const inativo = (await owner.call('/api/v1/fornecedores', { nome: `Inativo ${sufixo()}` })).id;
    await owner.call(`/api/v1/fornecedores/${inativo}`, { ativo: false }, 'PUT');
    expect((await patchCusto(owner, osId, itemId, { custoUnitario: 1, fornecedorId: inativo })).statusCode).toBe(400);
    const zero = await patchCusto(owner, osId, itemId, { custoUnitario: 0 });
    expect(zero.statusCode, zero.payload).toBe(200);
  });

  it('OS cancelada ou excluída → 422', async () => {
    const a = await osComCompraPendente();
    await owner.transitar(a.osId, 'CANCELADA', { motivo: 'teste' });
    expect((await patchCusto(owner, a.osId, a.itemId, { custoUnitario: 5 })).statusCode).toBe(422);
    const b = await osComCompraPendente();
    await (await prisma(TA)).ordemServico.update({ where: { id: b.osId }, data: { deletedAt: new Date() } });
    expect((await patchCusto(owner, b.osId, b.itemId, { custoUnitario: 5 })).statusCode).toBe(422);
  });

  it('OS entregue e faturada de mês passado: o CMV daquele mês muda, o aviso some; total, estoque e títulos intactos', async () => {
    const { osId, itemId } = await osComCompraPendente();
    await owner.entregar(osId);
    const db = await prisma(TA);
    const passado = new Date('2026-09-15T15:00:00Z');
    await db.ordemServico.update({ where: { id: osId }, data: { entregueEm: passado, faturadaEm: passado } });
    const antes = await db.ordemServico.findUniqueOrThrow({ where: { id: osId } });
    const dreUrl = '/api/v1/relatorios/dre?mes=2026-09&regime=competencia';

    const d0 = (await owner.get(dreUrl)).data;
    const cmv0 = linhaDre(d0, 'csmv.mv');
    expect(temAviso(d0)).toBe(true);
    // o caminho antigo continua fechado: PUT em OS entregue → 422
    expect((await putItem(owner, osId, itemId, { custoUnitario: 12 })).statusCode).toBe(422);

    const res = await patchCusto(owner, osId, itemId, { custoUnitario: 12.5 });
    expect(res.statusCode, res.payload).toBe(200);

    const d1 = (await owner.get(dreUrl)).data;
    expect(linhaDre(d1, 'csmv.mv') - cmv0).toBeCloseTo(25, 4); // 2 × 12,5
    expect(temAviso(d1)).toBe(false);

    const depois = await db.ordemServico.findUniqueOrThrow({ where: { id: osId } });
    expect(num(depois.total)).toBe(num(antes.total));
    expect(depois.status).toBe('ENTREGUE');
    expect(depois.faturadaEm?.toISOString()).toBe(antes.faturadaEm?.toISOString());
    expect(await db.movimentacaoEstoque.count({ where: { osId } })).toBe(0);
  });
});

describe('recepção edita o item COMPRA_OS e o custo do dono é preservado', () => {
  it('dono informa o custo, recepção altera a quantidade antes da entrega: custo e fornecedor intactos', async () => {
    const { osId, itemId } = await osComCompraPendente();
    const forn = (await owner.call('/api/v1/fornecedores', { nome: `F ${sufixo()}` })).id;
    expect((await patchCusto(owner, osId, itemId, { custoUnitario: 33.3333, fornecedorId: forn })).statusCode).toBe(200);
    const res = await putItem(recep, osId, itemId, { quantidade: 5, descricao: 'Nova descrição' });
    expect(res.statusCode, res.payload).toBe(200);
    const db = await prisma(TA);
    const item = await db.osItem.findUniqueOrThrow({ where: { id: itemId } });
    expect(num(item.custoUnitario)).toBe(33.3333);
    expect(item.fornecedorId).toBe(forn);
    expect(num(item.quantidade)).toBe(5);
    expect((await putItem(recep, osId, itemId, { origem: 'COMPRA_OS', quantidade: 6 })).statusCode).toBe(200);
    expect(num((await db.osItem.findUniqueOrThrow({ where: { id: itemId } })).custoUnitario)).toBe(33.3333);
  });
});

describe('Minor 3 — troca COMPRA_OS → CLIENTE/ESTOQUE respeita o produtoId enviado', () => {
  it('item com produto P, troca para ESTOQUE enviando Q: fica Q e usa o preço de Q; produto de outro tenant → 404', async () => {
    const p = await produto(owner, 'Peça P', 40, 5);
    const q = await produto(owner, 'Peça Q', 90, 5);
    const { osId } = await owner.criarOsVazia();
    const item = json(await addItem(owner, osId, { tipo: 'PECA', origem: 'COMPRA_OS', produtoId: p, descricao: 'x', precoUnitario: 70, custoUnitario: 30 })).data;
    const deFora = await produto(ownerB, 'Peça de fora', 10);
    expect((await putItem(owner, osId, item.id, { origem: 'ESTOQUE', produtoId: deFora })).statusCode).toBe(404);
    const res = await putItem(owner, osId, item.id, { origem: 'ESTOQUE', produtoId: q });
    expect(res.statusCode, res.payload).toBe(200);
    expect(json(res).data.produtoId).toBe(q);
    expect(num(json(res).data.precoUnitario)).toBe(90);
    const item2 = json(await addItem(owner, osId, { tipo: 'PECA', origem: 'COMPRA_OS', produtoId: p, descricao: 'y', precoUnitario: 70, custoUnitario: 30 })).data;
    const r2 = await putItem(owner, osId, item2.id, { origem: 'CLIENTE', produtoId: q });
    expect(json(r2).data.produtoId).toBe(q);
  });
});

describe('Minor 4 — descrição só com espaços', () => {
  it('POST e PUT recusam descrição em branco (400) em qualquer tipo e aparam as bordas', async () => {
    const { osId } = await owner.criarOsVazia();
    const tipo = await owner.criarTipoServico();
    expect((await addItem(owner, osId, { ...compraSemCusto, descricao: '   ' })).statusCode).toBe(400);
    expect((await addItem(owner, osId, { tipo: 'MAO_OBRA', tipoServicoId: tipo.id, descricao: '  \t ', precoUnitario: 10 })).statusCode).toBe(400);
    const ok = json(await addItem(owner, osId, { ...compraSemCusto, custoUnitario: 10, descricao: '  Pastilha  ' })).data;
    expect(ok.descricao).toBe('Pastilha');
    expect((await putItem(owner, osId, ok.id, { descricao: '   ' })).statusCode).toBe(400);
  });
});
