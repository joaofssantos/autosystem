import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { FastifyInstance } from 'fastify';

import { json, makeApi, sufixo } from './helpers/api.js';
import { migrar } from './helpers/tenants.js';

// W2-9 / D-W29-2 — segredos da oficina: só o dono vê; os demais recebem o valor mascarado (últimos 4) ou null.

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
const T1 = `tenant_seg_${RUN}`;
let app: FastifyInstance;
const de = (role: string) => makeApi(() => app, { authorization: `Bearer teste:${role}:${T1}` });
const owner = de('owner');
const manager = de('manager');

const WHATS = 'wa-segredo-1234567890-ABCD';
const PLACA = 'placa-segredo-9876-WXYZ';

beforeAll(async () => {
  migrar(T1);
  app = (await import('../src/server.js')).app;
  await app.ready();
  await owner.call('/api/v1/configuracoes', { whatsappApiKey: WHATS, placaApiKey: PLACA }, 'PUT');
}, 120000);
afterAll(async () => {
  await app?.close();
});

describe('W2-9 segredos em /configuracoes', () => {
  it('dono recebe as chaves em claro', async () => {
    const c = (await owner.get('/api/v1/configuracoes')).data;
    expect(c.whatsappApiKey).toBe(WHATS);
    expect(c.placaApiKey).toBe(PLACA);
  });

  it('gerente (GET): chaves mascaradas com os últimos 4; nunca o valor', async () => {
    const res = await manager.raw('GET', '/api/v1/configuracoes');
    expect(res.statusCode).toBe(200);
    const c = json(res).data;
    expect(c.whatsappApiKey).toBe('••••ABCD');
    expect(c.placaApiKey).toBe('••••WXYZ');
    expect(res.payload).not.toContain(WHATS);
    expect(res.payload).not.toContain(PLACA);
  });

  it('gerente (PUT meta/início): resposta também mascarada', async () => {
    const res = await manager.raw('PUT', '/api/v1/configuracoes', { metaLucroEquipe: 30 });
    expect(res.statusCode).toBe(200);
    expect(res.payload).not.toContain(WHATS);
    expect(res.payload).not.toContain(PLACA);
    expect(json(res).data.whatsappApiKey).toBe('••••ABCD');
  });

  it('dono (PUT): resposta com o valor em claro', async () => {
    const res = await owner.raw('PUT', '/api/v1/configuracoes', { metaLucroEquipe: 31 });
    expect(json(res).data.whatsappApiKey).toBe(WHATS);
  });

  it('chave vazia → null para o gerente; curta demais não vaza', async () => {
    await owner.call('/api/v1/configuracoes', { whatsappApiKey: '', placaApiKey: 'abcd' }, 'PUT');
    const c = (await manager.get('/api/v1/configuracoes')).data;
    expect(c.whatsappApiKey).toBeNull();
    expect(c.placaApiKey).toBe('••••');
    await owner.call('/api/v1/configuracoes', { whatsappApiKey: WHATS, placaApiKey: PLACA }, 'PUT');
  });

  it('gerente continua sem poder gravar segredo (403)', async () => {
    const res = await manager.raw('PUT', '/api/v1/configuracoes', { whatsappApiKey: 'novo' });
    expect(res.statusCode).toBe(403);
    expect((await owner.get('/api/v1/configuracoes')).data.whatsappApiKey).toBe(WHATS);
  });
});
