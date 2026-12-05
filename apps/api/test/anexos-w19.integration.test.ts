import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { FastifyInstance } from 'fastify';

import { addDias, hoje, json, makeApi, sufixo } from './helpers/api.js';
import { migrar } from './helpers/tenants.js';

// Pendências da W1-9 (j-20261205-id): C2 total de atrasados, C3 usuário inativo não grava.

vi.mock('@clerk/backend', () => ({
  async verifyToken(token: string) {
    const [prefixo, role, schema, sub] = String(token).split(':');
    if (prefixo !== 'teste') throw new Error('token inválido (stub de teste)');
    return { sub, role, tenantSchema: schema, tenantId: schema };
  },
}));
process.env.CLERK_JWT_KEY = 'chave-falsa-de-teste';

const RUN = sufixo();
const T = `tenant_w19_${RUN}`;

let app: FastifyInstance;
const de = (role: string, sub = `w19-${role}-${RUN}`) =>
  makeApi(() => app, { authorization: `Bearer teste:${role}:${T}:${sub}` });
const owner = de('owner');

beforeAll(async () => {
  migrar(T);
  app = (await import('../src/server.js')).app;
  await app.ready();
}, 120000);
afterAll(async () => {
  await app?.close();
});

const prisma = async () => (await import('../src/lib/prisma-tenant.js')).getPrismaClient(T);
const status = (res: { statusCode: number; payload: string }, esperado: number) =>
  expect(res.statusCode, res.payload).toBe(esperado);

describe('C2 — atrasados informa o total', () => {
  it('com mais de 100, devolve 100 e o total real em meta', async () => {
    const cliente = await owner.criarCliente();
    const inicio = new Date(`${addDias(hoje(), -2)}T12:00:00.000Z`);
    await (await prisma()).agendamento.createMany({
      data: Array.from({ length: 103 }, () => ({ clienteId: cliente.id as string, inicio })),
    });
    const res = await owner.get('/api/v1/agenda/atrasados');
    expect(res.data).toHaveLength(100);
    expect(res.meta).toEqual({ total: 103 });
  });
});

describe('C3 — usuário inativo não grava', () => {
  it('lê, mas toda gravação é 403', async () => {
    const sub = `inativo-${sufixo()}`;
    const api = de('receptionist', sub);
    status(await api.raw('POST', '/api/v1/clientes', { tipo: 'PF', nome: 'Antes' }), 200);
    await (await prisma()).usuario.update({ where: { clerkId: sub }, data: { ativo: false } });

    const res = await api.raw('POST', '/api/v1/clientes', { tipo: 'PF', nome: 'Não grava' });
    status(res, 403);
    expect(json(res).error.message).toMatch(/inativo/i);
    status(await api.raw('GET', '/api/v1/clientes'), 200);
  });
});
