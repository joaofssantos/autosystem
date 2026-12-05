import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';

// Cliente que aborta a conexão não pode deixar o lease do tenant preso — nem soltá-lo enquanto o
// handler ainda está usando o cliente.

let app: FastifyInstance;
let porta: number;
let pt: typeof import('../src/lib/prisma-tenant.js');
let abrir: () => void;
let entrou: () => void;
let consultou = false;

const espera = (ms: number) => new Promise((r) => setTimeout(r, ms));

beforeAll(async () => {
  pt = await import('../src/lib/prisma-tenant.js');
  app = (await import('../src/server.js')).app;
  const { authMiddleware, tenantMiddleware } = await import('../src/middleware/tenant.middleware.js');
  app.get('/__teste/lento', { preHandler: [authMiddleware, tenantMiddleware] }, async (req) => {
    const portao = new Promise<void>((r) => (abrir = r));
    entrou();
    await portao;
    await req.prisma!.$queryRaw`SELECT 1`;
    consultou = true;
    return { ok: true };
  });
  await app.listen({ port: 0, host: '127.0.0.1' });
  porta = (app.server.address() as AddressInfo).port;
});
afterAll(async () => {
  await app?.close();
});

describe('lease do tenant com abort do cliente', () => {
  it('segura o cliente enquanto o handler roda e libera quando ele termina', async () => {
    const dentro = new Promise<void>((r) => (entrou = r));
    const req = http.get({ host: '127.0.0.1', port: porta, path: '/__teste/lento', headers: { authorization: 'Bearer dev-token' } });
    req.on('error', () => {});
    await dentro;
    expect(pt.clientesEmUso()).toEqual({ public: 1 });

    req.destroy();
    await espera(200);
    expect(pt.clientesEmUso(), 'handler ainda em execução').toEqual({ public: 1 });

    abrir();
    await espera(300);
    expect(consultou).toBe(true);
    expect(pt.clientesEmUso()).toEqual({});
  });
});
