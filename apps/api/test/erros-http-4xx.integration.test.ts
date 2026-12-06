import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';

import { AUTH, json } from './helpers/api.js';

// W2-9 / I1 — erro 4xx do Fastify (413 corpo grande, 415 media type) responde com o próprio status, nunca 500.

let app: FastifyInstance;
beforeAll(async () => {
  app = (await import('../src/server.js')).app;
  await app.ready();
});
afterAll(async () => {
  await app?.close();
});

describe('I1 — erros 4xx do Fastify não viram 500', () => {
  it('corpo maior que o limite → 413 PAYLOAD_TOO_LARGE', async () => {
    const grande = JSON.stringify({ nome: 'x'.repeat(2 * 1024 * 1024) });
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/clientes',
      headers: { ...AUTH, 'content-type': 'application/json' },
      payload: grande,
    });
    expect(res.statusCode).toBe(413);
    expect(json(res).error.code).toBe('PAYLOAD_TOO_LARGE');
  });

  it('media type não suportado → 415 UNSUPPORTED_MEDIA_TYPE', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/clientes',
      headers: { ...AUTH, 'content-type': 'application/xml' },
      payload: '<a/>',
    });
    expect(res.statusCode).toBe(415);
    expect(json(res).error.code).toBe('UNSUPPORTED_MEDIA_TYPE');
  });

  it('JSON malformado continua 400 INVALID_JSON', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/clientes',
      headers: { ...AUTH, 'content-type': 'application/json' },
      payload: '{ruim',
    });
    expect(res.statusCode).toBe(400);
    expect(json(res).error.code).toBe('INVALID_JSON');
  });
});
