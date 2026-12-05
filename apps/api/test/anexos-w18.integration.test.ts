import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { FastifyInstance } from 'fastify';

import { json, makeApi, sufixo } from './helpers/api.js';
import { migrar } from './helpers/tenants.js';

// Pendências da W1-8 (j-20261205-tz): B1 usuário removido, B2 notificações pelo login, B3 tipo do item.

vi.mock('@clerk/backend', () => ({
  async verifyToken(token: string) {
    const [prefixo, role, schema, sub] = String(token).split(':');
    if (prefixo !== 'teste') throw new Error('token inválido (stub de teste)');
    return { sub, role, tenantSchema: schema, tenantId: schema };
  },
}));
process.env.CLERK_JWT_KEY = 'chave-falsa-de-teste';
process.env.JWT_PORTAL_SECRET = 'segredo-descartavel-de-teste';

const RUN = sufixo();
const T = `tenant_w18_${RUN}`;

let app: FastifyInstance;
const de = (role: string, sub = `w18-${role}-${RUN}`) =>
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

describe('B1 — usuário removido não grava', () => {
  it('lê, mas toda gravação é 403', async () => {
    const sub = `removido-${sufixo()}`;
    const api = de('receptionist', sub);
    const { osId } = await owner.criarOsVazia();
    status(await api.raw('PUT', `/api/v1/os/${osId}`, { observacoes: 'antes' }), 200);
    await (await prisma()).usuario.update({ where: { clerkId: sub }, data: { deletedAt: new Date() } });

    status(await api.raw('PUT', `/api/v1/os/${osId}`, { desconto: 0.5 }), 403);
    status(await api.raw('POST', '/api/v1/clientes', { tipo: 'PF', nome: 'Não grava' }), 403);
    status(await api.raw('GET', `/api/v1/os/${osId}`), 200);
    expect(Number((await owner.buscarOs(osId)).desconto)).toBe(0);
  });
});

describe('B2 — notificações pelo usuário do login', () => {
  it('aprovação no portal aparece em GET /notificacoes do dono, que marca como lida', async () => {
    const dono = de('owner', `dono-b2-${sufixo()}`);
    await dono.get('/api/v1/os'); // primeiro acesso cria a linha em `usuarios`
    const { osId, clienteId } = await dono.criarOsDe(100);
    await dono.transitar(osId, 'AGUARDANDO_APROVACAO');

    const { signJwt } = await import('../src/modules/portal/portal.jwt.js');
    const token = signJwt({ tenantSchema: T, clienteId, telefone: '11999999999' }, process.env.JWT_PORTAL_SECRET!, 600);
    status(
      await app.inject({
        method: 'POST',
        url: `/api/v1/portal/os/${osId}/aprovar`,
        headers: { authorization: `Bearer ${token}` },
      }),
      200,
    );

    const antes = await dono.get('/api/v1/notificacoes');
    const notif = antes.data.find((n: any) => n.link === `/os/${osId}`);
    expect(notif, JSON.stringify(antes)).toMatchObject({ tipo: 'ORCAMENTO_APROVADO', lida: false });
    expect(antes.naoLidas).toBeGreaterThan(0);

    // Outro login não marca a notificação alheia.
    status(await de('manager', `outro-b2-${sufixo()}`).raw('POST', `/api/v1/notificacoes/${notif.id}/ler`), 404);
    status(await dono.raw('POST', `/api/v1/notificacoes/${notif.id}/ler`), 200);
    status(await dono.raw('POST', '/api/v1/notificacoes/ler-todas'), 200);
    expect((await dono.get('/api/v1/notificacoes')).naoLidas).toBe(0);
  });

  it('login sem linha de usuário: lista vazia', async () => {
    const res = await de('customer', `cli-${sufixo()}`).get('/api/v1/notificacoes');
    expect(res).toMatchObject({ data: [], naoLidas: 0 });
  });
});

describe('B3 — o PUT do item não troca o tipo', () => {
  it('tipo diferente → 400 sem gravar; tipo igual ou ausente grava', async () => {
    const { osId } = await owner.criarOsVazia();
    const item = await owner.adicionarMaoObra(osId, 100);
    const url = `/api/v1/os/${osId}/itens/${item.id}`;

    const res = await owner.raw('PUT', url, { tipo: 'PECA', quantidade: 5 });
    status(res, 400);
    expect(json(res).error.message).toContain('tipo');
    expect(Number((await owner.buscarOs(osId)).total)).toBe(100);

    status(await owner.raw('PUT', url, { tipo: 'MAO_OBRA', precoUnitario: 120 }), 200);
    status(await owner.raw('PUT', url, { quantidade: 2 }), 200);
    expect(Number((await owner.buscarOs(osId)).total)).toBe(240);
  });
});
