import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';

import { makeApi, sufixo } from './helpers/api.js';

// Anexo E1 da W1-11 (pendência da W1-12): preço gigante com lucro padrão dava 500 → agora 400 (teto 1e12).

let app: FastifyInstance;
const api = makeApi(() => app);

beforeAll(async () => {
  app = (await import('../src/server.js')).app;
  await app.ready();
}, 60000);
afterAll(async () => {
  await app?.close();
});

describe('E1 — teto nos campos de dinheiro do produto', () => {
  const base = () => ({ nome: `Peça E1 ${sufixo()}`, categoria: 'PECA' });

  it('criar com precoCompra >= 1e21 e lucro padrão → 400 (não 500)', async () => {
    const r = await api.raw('POST', '/api/v1/estoque/produtos', { ...base(), precoCompra: 1e21, lucroPadrao: 30 });
    expect(r.statusCode).toBe(400);
  });

  it('criar com precoVenda acima do teto → 400; logo abaixo → 200', async () => {
    expect((await api.raw('POST', '/api/v1/estoque/produtos', { ...base(), precoVenda: 1e12 + 1 })).statusCode).toBe(400);
    expect((await api.raw('POST', '/api/v1/estoque/produtos', { ...base(), precoVenda: 999999999999.99 })).statusCode).toBe(200);
  });

  it('m1 (rodada 2): teto exclusivo — precoCompra ou precoVenda = 1e12 → 400', async () => {
    expect((await api.raw('POST', '/api/v1/estoque/produtos', { ...base(), precoVenda: 1e12 })).statusCode).toBe(400);
    expect((await api.raw('POST', '/api/v1/estoque/produtos', { ...base(), precoCompra: 1e12 })).statusCode).toBe(400);
    const p = await api.call('/api/v1/estoque/produtos', { ...base(), precoCompra: 10 });
    expect((await api.raw('PUT', `/api/v1/estoque/produtos/${p.id}`, { precoVenda: 1e12 })).statusCode).toBe(400);
  });

  it('m2 (rodada 2): custo da movimentação segue o mesmo teto (< 1e12)', async () => {
    const p = await api.call('/api/v1/estoque/produtos', { ...base(), precoCompra: 10 });
    const mov = (custo: number) =>
      api.raw('POST', '/api/v1/estoque/movimentacoes', { produtoId: p.id, tipo: 'ENTRADA', quantidade: 1, custo });
    expect((await mov(1e21)).statusCode).toBe(400);
    expect((await mov(1e12)).statusCode).toBe(400);
    expect((await mov(999999999999.99)).statusCode).toBe(200);
  });

  it('atualizar com precoCompra gigante → 400', async () => {
    const p = await api.call('/api/v1/estoque/produtos', { ...base(), precoCompra: 10 });
    const r = await api.raw('PUT', `/api/v1/estoque/produtos/${p.id}`, { precoCompra: 5e21, lucroPadrao: 40 });
    expect(r.statusCode).toBe(400);
  });
});
