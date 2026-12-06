import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';

// M1 (anexo W3-A): estourar o rate limit devolve 429 com Retry-After e mensagem clara (antes: 500).
// RATE_LIMIT_MAX pequeno, definido antes do import do servidor (o env é lido na carga do módulo).

process.env.RATE_LIMIT_MAX = '4';

let app: FastifyInstance;

beforeAll(async () => {
  app = (await import('../src/server.js')).app;
  await app.ready();
}, 30000);
afterAll(async () => {
  await app.close();
});

describe('M1 — rate limit estourado', () => {
  it('a 5ª chamada na janela devolve 429 (não 500), com Retry-After e mensagem clara', async () => {
    const AUTH = { authorization: 'Bearer dev-token' };
    const respostas = [];
    for (let i = 0; i < 6; i += 1) {
      respostas.push(await app.inject({ method: 'GET', url: '/api/v1/estoque/produtos', headers: AUTH }));
    }
    const codigos = respostas.map((r) => r.statusCode);
    expect(codigos.slice(0, 4).every((c) => c === 200)).toBe(true);
    const estourada = respostas[4]!;
    expect(estourada.statusCode, estourada.payload).toBe(429);
    expect(Number(estourada.headers['retry-after'])).toBeGreaterThan(0);
    const corpo = JSON.parse(estourada.payload);
    expect(corpo.error.code).toBe('TOO_MANY_REQUESTS');
    expect(corpo.error.message).toMatch(/muitas requisições/i);
    expect(respostas[5]!.statusCode).toBe(429);
  });
});
