import { readdirSync, readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { FastifyInstance } from 'fastify';

import { API_DIR } from './helpers/tenants.js';

// Token válido de uma oficina que não existe: toda rota autenticada responde 404, nunca 500.

vi.mock('@clerk/backend', () => ({
  verifyToken: async () => ({ sub: 'u', role: 'owner', tenantSchema: 'oficina_nao_existe', tenantId: 'x' }),
}));
// O verificador está simulado; só precisa existir alguma chave configurada.
process.env.CLERK_JWT_KEY = 'chave-falsa-de-teste';
process.env.JWT_PORTAL_SECRET = 'segredo-descartavel-de-teste';

type Rota = { method: 'GET' | 'POST' | 'PUT' | 'DELETE' | 'PATCH'; url: string };
const ID = '00000000-0000-4000-8000-000000000000';

/** Todas as rotas declaradas nos módulos (menos as públicas). */
function rotas(): Rota[] {
  const modulos = path.join(API_DIR, 'src/modules');
  const lista: Rota[] = [];
  for (const m of readdirSync(modulos)) {
    for (const arquivo of readdirSync(path.join(modulos, m)).filter((a) => a.endsWith('.routes.ts'))) {
      const fonte = readFileSync(path.join(modulos, m, arquivo), 'utf8');
      for (const [, method, url] of fonte.matchAll(/app\.(get|post|put|delete|patch)(?:<[^(]*>)?\(\s*'([^']+)'/g)) {
        if (url!.startsWith('/dvi/') || url!.startsWith('/portal/auth/')) continue;
        lista.push({ method: method!.toUpperCase() as Rota['method'], url: `/api/v1${url!.replace(/:\w+/g, ID)}` });
      }
    }
  }
  return lista;
}

let app: FastifyInstance;

beforeAll(async () => {
  expect(existsSync(path.join(API_DIR, 'src/modules'))).toBe(true);
  app = (await import('../src/server.js')).app;
  await app.ready();
});
afterAll(async () => {
  await app?.close();
});

describe('oficina inexistente', () => {
  it('rotas autenticadas → 404', async () => {
    const { signJwt } = await import('../src/modules/portal/portal.jwt.js');
    const portal = signJwt({ tenantSchema: 'oficina_nao_existe', clienteId: ID }, process.env.JWT_PORTAL_SECRET!, 60);
    const todas = rotas();
    expect(todas.length).toBeGreaterThan(80);

    const erradas: string[] = [];
    for (const r of todas) {
      const bearer = r.url.startsWith('/api/v1/portal/') ? portal : 'token-clerk';
      const res = await app.inject({ method: r.method, url: r.url, headers: { authorization: `Bearer ${bearer}` } });
      if (res.statusCode !== 404 || !res.payload.includes('Oficina não encontrada')) {
        erradas.push(`${r.method} ${r.url} → ${res.statusCode} ${res.payload.slice(0, 100)}`);
      }
    }
    expect(erradas).toEqual([]);
  }, 60000);
});
