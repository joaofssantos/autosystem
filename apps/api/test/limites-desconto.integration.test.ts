import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { FastifyInstance } from 'fastify';

import { json, makeApi, sufixo } from './helpers/api.js';
import { migrar } from './helpers/tenants.js';

// W1-8 — limites de desconto (j-20261205-py) .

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
const T1 = `tenant_desc_a_${RUN}`;
const T2 = `tenant_desc_b_${RUN}`;

let app: FastifyInstance;
const de = (role: string, schema = T1, sub?: string) =>
  makeApi(() => app, { authorization: `Bearer teste:${role}:${schema}${sub ? `:${sub}` : ''}` });
const owner = de('owner');
const recep = de('receptionist');
const manager = de('manager');
const mecanico = de('mechanic');

const prisma = async (schema = T1) => (await import('../src/lib/prisma-tenant.js')).getPrismaClient(schema);

let recepId: string;

beforeAll(async () => {
  migrar(T1);
  migrar(T2);
  app = (await import('../src/server.js')).app;
  await app.ready();
  const criar = async (schema: string) =>
    (await prisma(schema)).usuario.create({
      data: { clerkId: 'teste-receptionist', nome: 'Recepção', email: `recep-${sufixo()}@teste.local`, role: 'RECEPTIONIST' },
    });
  recepId = (await criar(T1)).id;
  await criar(T2);
}, 120000);
afterAll(async () => {
  await app?.close();
});

type Limites = { limiteDescontoPecas?: number | null; limiteDescontoServicos?: number | null };
const SEM: Limites = { limiteDescontoPecas: null, limiteDescontoServicos: null };
const naOficina = (l: Limites) => owner.call('/api/v1/configuracoes', l, 'PUT');
const noUsuario = (l: Limites) => owner.call(`/api/v1/usuarios/${recepId}/limites-desconto`, l, 'PUT');
const noCliente = (id: string, l: Limites) => owner.call(`/api/v1/clientes/${id}`, l, 'PUT');

beforeEach(async () => {
  await naOficina(SEM);
  await noUsuario(SEM);
});

async function criarPeca(api = owner) {
  const p = await api.call('/api/v1/estoque/produtos', {
    nome: `Peça ${sufixo()}`,
    categoria: 'PECA',
    precoCompra: 50,
    precoVenda: 100,
  });
  return p.id as string;
}

const itemPeca = (produtoId: string, desconto: number, extra: Record<string, unknown> = {}) => ({
  tipo: 'PECA',
  produtoId,
  descricao: 'Peça',
  quantidade: 2,
  precoUnitario: 0,
  desconto,
  ...extra,
});

async function itemServico(desconto: number, valor = 100) {
  const tipo = await owner.criarTipoServico();
  return { tipo: 'MAO_OBRA', tipoServicoId: tipo.id, descricao: 'Serviço', quantidade: 1, precoUnitario: valor, desconto };
}

const postItem = (osId: string, item: unknown, quem = recep) => quem.raw('POST', `/api/v1/os/${osId}/itens`, item);
const putItem = (osId: string, itemId: string, data: unknown, quem = recep) =>
  quem.raw('PUT', `/api/v1/os/${osId}/itens/${itemId}`, data);
const putOs = (osId: string, data: unknown, quem = recep) => quem.raw('PUT', `/api/v1/os/${osId}`, data);
const aprovacao = (osId: string, itemId: string, aprovado: boolean, quem = recep) =>
  app.inject({
    method: 'PATCH',
    url: `/api/v1/os/${osId}/itens/${itemId}/aprovacao`,
    headers: { authorization: `Bearer teste:${quem === owner ? 'owner' : 'receptionist'}:${T1}` },
    payload: { aprovado },
  });

const status = (res: { statusCode: number; payload: string }, esperado: number) =>
  expect(res.statusCode, res.payload).toBe(esperado);
const msg = (res: { payload: string }) => json(res).error.message as string;

describe('limite efetivo por item', () => {
  it('limite do usuário barra a recepção (422 citando a fonte); o dono grava', async () => {
    await noUsuario({ limiteDescontoPecas: 10 });
    const { osId } = await owner.criarOsVazia();
    const peca = await criarPeca();

    const res = await postItem(osId, itemPeca(peca, 0.15));
    status(res, 422);
    expect(msg(res)).toContain('10%');
    expect(msg(res)).toContain('limite do usuário');
    expect((await owner.buscarOs(osId)).itens).toHaveLength(0);

    status(await postItem(osId, itemPeca(peca, 0.1)), 200);
    status(await postItem(osId, itemPeca(peca, 0.15), owner), 200);
  });

  it('vale o menor: oficina 20% sozinha → 20%; cliente 5% reduz para 5%; sem fonte, sem limite', async () => {
    const { osId, clienteId } = await owner.criarOsVazia();
    const peca = await criarPeca();
    status(await postItem(osId, itemPeca(peca, 0.9)), 200);

    await naOficina({ limiteDescontoPecas: 20 });
    status(await postItem(osId, itemPeca(peca, 0.2)), 200);
    const naOf = await postItem(osId, itemPeca(peca, 0.21));
    status(naOf, 422);
    expect(msg(naOf)).toContain('limite da oficina');

    await noCliente(clienteId, { limiteDescontoPecas: 5 });
    const noCli = await postItem(osId, itemPeca(peca, 0.06));
    status(noCli, 422);
    expect(msg(noCli)).toContain('5%');
    expect(msg(noCli)).toContain('limite do cliente');
    status(await postItem(osId, itemPeca(peca, 0.05)), 200);
  });

  it('serviço usa o limite de serviços; peça fornecida pelo cliente é ignorada', async () => {
    await naOficina({ limiteDescontoPecas: 50, limiteDescontoServicos: 5 });
    const { osId } = await owner.criarOsVazia();
    status(await postItem(osId, await itemServico(0.1)), 422);
    status(await postItem(osId, await itemServico(0.05)), 200);
    status(await postItem(osId, itemPeca(await criarPeca(), 0.5)), 200);
    status(await postItem(osId, itemPeca(await criarPeca(), 0.9, { fornecidoPeloCliente: true })), 200);
  });

  it('gerente e mecânico também são limitados', async () => {
    await naOficina({ limiteDescontoServicos: 10 });
    const { osId } = await owner.criarOsVazia();
    status(await postItem(osId, await itemServico(0.2), manager), 422);
    status(await postItem(osId, await itemServico(0.2), mecanico), 422);
  });

  it('editar item: desconto novo é checado; antigo acima do teto permanece e o resto segue editável', async () => {
    const { osId } = await owner.criarOsVazia();
    const item = await owner.call(`/api/v1/os/${osId}/itens`, await itemServico(0.5));
    await naOficina({ limiteDescontoServicos: 10, limiteDescontoPecas: 10 });

    status(await putItem(osId, item.id, { descricao: 'Revisado' }), 200);
    status(await putItem(osId, item.id, { desconto: 0.5, quantidade: 2 }), 200);
    status(await putItem(osId, item.id, { desconto: 0.4 }), 422);
    // Trocar o tipo é recusado (B3, j-20261205-tz), então não serve para escapar do limite.
    await naOficina({ limiteDescontoPecas: null });
    status(await putItem(osId, item.id, { desconto: 0.4, tipo: 'PECA' }), 400);
    status(await putItem(osId, item.id, { desconto: 0.1 }), 200);
  });

  it('peça deixa de ser fornecida pelo cliente: o desconto passa a valer e é checado', async () => {
    const { osId } = await owner.criarOsVazia();
    await naOficina({ limiteDescontoPecas: 10 });
    const res = await postItem(osId, itemPeca(await criarPeca(), 0.5, { fornecidoPeloCliente: true }));
    status(res, 200);
    status(await putItem(osId, json(res).data.id, { fornecidoPeloCliente: false }), 422);
  });

  it('reaprovar item acima do teto é 422; reprovar é livre; o dono reaprova', async () => {
    const { osId } = await owner.criarOsVazia();
    const item = await owner.call(`/api/v1/os/${osId}/itens`, await itemServico(0.5));
    await naOficina({ limiteDescontoServicos: 10 });
    status(await aprovacao(osId, item.id, false), 200);
    const res = await aprovacao(osId, item.id, true);
    status(res, 422);
    expect(msg(res)).toContain('limite da oficina');
    status(await aprovacao(osId, item.id, true, owner), 200);
  });
});

describe('desconto geral da OS', () => {
  it('usa o menor entre peças e serviços; o antigo acima do teto não trava outros campos', async () => {
    const { osId } = await owner.criarOsVazia();
    await owner.call(`/api/v1/os/${osId}/itens`, await itemServico(0));
    status(await putOs(osId, { desconto: 0.3 }, owner), 200);
    await naOficina({ limiteDescontoServicos: 20, limiteDescontoPecas: 10 });

    status(await putOs(osId, { observacoes: 'ok' }), 200);
    status(await putOs(osId, { observacoes: 'ok 2', desconto: 0.3 }), 200);
    const res = await putOs(osId, { desconto: 0.15 });
    status(res, 422);
    expect(msg(res)).toContain('10%');
    expect(Number((await owner.buscarOs(osId)).desconto)).toBe(0.3);
    status(await putOs(osId, { desconto: 0.1 }), 200);
    expect(Number((await owner.buscarOs(osId)).total)).toBe(90);
  });
});

describe('limite efetivo exposto à tela', () => {
  it('devolve valor e fonte por tipo para quem está logado', async () => {
    const { osId, clienteId } = await owner.criarOsVazia();
    await naOficina({ limiteDescontoPecas: 20 });
    await noUsuario({ limiteDescontoServicos: 15 });
    await noCliente(clienteId, { limiteDescontoPecas: 12.5 });

    expect((await recep.get(`/api/v1/os/${osId}/limites-desconto`)).data).toEqual({
      pecas: { limite: 12.5, fonte: 'cliente' },
      servicos: { limite: 15, fonte: 'usuario' },
      geral: { limite: 12.5, fonte: 'cliente' },
    });
    expect((await owner.get(`/api/v1/os/${osId}/limites-desconto`)).data).toEqual({
      pecas: null,
      servicos: null,
      geral: null,
    });
  });
});

describe('quem edita os limites e isolamento', () => {
  it('oficina e usuário: só o dono; cliente: dono/gerente; fora de 0–100 é 400', async () => {
    for (const quem of [manager, recep, mecanico]) {
      status(await quem.raw('PUT', '/api/v1/configuracoes', { limiteDescontoPecas: 90 }), 403);
      status(await quem.raw('PUT', `/api/v1/usuarios/${recepId}/limites-desconto`, { limiteDescontoPecas: 90 }), 403);
      status(await quem.raw('GET', '/api/v1/usuarios'), 403);
    }
    const cliente = await owner.criarCliente();
    status(await manager.raw('PUT', `/api/v1/clientes/${cliente.id}`, { limiteDescontoPecas: 7 }), 200);
    status(await recep.raw('PUT', `/api/v1/clientes/${cliente.id}`, { limiteDescontoPecas: 8 }), 403);
    status(await mecanico.raw('PUT', `/api/v1/clientes/${cliente.id}`, { limiteDescontoPecas: 7 }), 403);

    status(await owner.raw('PUT', '/api/v1/configuracoes', { limiteDescontoPecas: 101 }), 400);
    status(await owner.raw('PUT', `/api/v1/usuarios/${recepId}/limites-desconto`, { limiteDescontoServicos: -1 }), 400);
    status(await owner.raw('PUT', `/api/v1/clientes/${cliente.id}`, { limiteDescontoPecas: 10.123 }), 400);

    const usuarios = (await owner.get('/api/v1/usuarios')).data;
    expect(usuarios.find((u: any) => u.id === recepId)).toMatchObject({ nome: 'Recepção', role: 'RECEPTIONIST' });
    expect(usuarios[0]).not.toHaveProperty('clerkId');
  });

  it('o limite de uma oficina não vale na outra nem se edita de fora', async () => {
    await naOficina({ limiteDescontoServicos: 1 });
    await noUsuario({ limiteDescontoServicos: 1 });
    const donoB = de('owner', T2);
    const recepB = de('receptionist', T2);
    const { osId } = await donoB.criarOsVazia();
    const tipo = await donoB.criarTipoServico();
    status(
      await recepB.raw('POST', `/api/v1/os/${osId}/itens`, {
        tipo: 'MAO_OBRA', tipoServicoId: tipo.id, descricao: 'x', quantidade: 1, precoUnitario: 100, desconto: 0.5,
      }),
      200,
    );
    status(await donoB.raw('PUT', `/api/v1/usuarios/${recepId}/limites-desconto`, { limiteDescontoPecas: 1 }), 404);
  });
});
