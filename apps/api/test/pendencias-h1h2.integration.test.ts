import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { FastifyInstance } from 'fastify';

import { json, sufixo } from './helpers/api.js';
import { migrar } from './helpers/tenants.js';

// Anexo H1–H2 (j-20261206-de): data inexistente e JSON malformado devolviam 500.

vi.mock('@clerk/backend', () => ({
  async verifyToken(token: string) {
    const [prefixo, role, schema] = String(token).split(':');
    if (prefixo !== 'teste') throw new Error('token inválido (stub de teste)');
    return { sub: `teste-${role}`, role, tenantSchema: schema, tenantId: schema };
  },
}));
process.env.CLERK_JWT_KEY = 'chave-falsa-de-teste';

const T = `tenant_h12_${sufixo()}`;
let app: FastifyInstance;
const headers = { authorization: `Bearer teste:owner:${T}` };

beforeAll(async () => {
  migrar(T);
  app = (await import('../src/server.js')).app;
  await app.ready();
}, 180000);
afterAll(async () => {
  await app?.close();
});

const get = (url: string) => app.inject({ method: 'GET', url, headers });

describe('H1 — data real em de/ate', () => {
  const invalidas = ['2026-02-30', '2026-13-01', '2026-00-10', '0000-00-00', '2025-02-29'];

  it.each(invalidas)('preventivas ?de=%s → 400', async (d) => {
    const r = await get(`/api/v1/preventivas?de=${d}`);
    expect(r.statusCode, r.payload).toBe(400);
    expect((await get(`/api/v1/preventivas?ate=${d}`)).statusCode).toBe(400);
  });

  it.each(invalidas)('agenda ?de=%s → 400', async (d) => {
    expect((await get(`/api/v1/agenda?de=${d}&ate=2026-12-31`)).statusCode).toBe(400);
  });

  it.each(invalidas)('financeiro (títulos a receber) vencimentoDe=%s → 400', async (d) => {
    const r = await get(`/api/v1/financeiro/titulos?de=${d}`);
    expect(r.statusCode, r.payload).toBe(400);
  });

  it('data válida (bissexto) continua aceita', async () => {
    expect((await get('/api/v1/preventivas?de=2028-02-29')).statusCode).toBe(200);
  });
});

describe('H2 — corpo JSON malformado', () => {
  it('→ 400 com mensagem clara, não 500', async () => {
    const r = await app.inject({
      method: 'POST',
      url: '/api/v1/clientes',
      headers: { ...headers, 'content-type': 'application/json' },
      payload: '{"nome": "Fulano",',
    });
    expect(r.statusCode, r.payload).toBe(400);
    const body = json<{ error: { code: string; message: string } }>(r);
    expect(body.error.message).toMatch(/JSON/i);
  });
});
