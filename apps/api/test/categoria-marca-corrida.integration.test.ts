import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { PrismaClient } from '@prisma/client';

import { makeApi, sufixo } from './helpers/api.js';
import { migrar, urlDoSchema } from './helpers/tenants.js';

// L1 (W2-4, Minor do QA da W2-6) — TOCTOU em definirMarca: a checagem "esta categoria já tem outra marca" lia a
// linha ANTES da transação e do lock consultivo. Duas marcações simultâneas de chaves diferentes na MESMA categoria
// passavam as duas, uma sobrescrevia a outra e o tenant ficava sem a categoria da chave que perdeu.

vi.mock('@clerk/backend', () => ({
  async verifyToken(token: string) {
    const [prefixo, role, schema, sub] = String(token).split(':');
    if (prefixo !== 'teste') throw new Error('token inválido (stub de teste)');
    return { sub: sub ?? `teste-${role}`, role, tenantSchema: schema, tenantId: schema };
  },
}));
process.env.CLERK_JWT_KEY = 'chave-falsa-de-teste';
process.env.JWT_PORTAL_SECRET = 'segredo-descartavel-de-teste';

const T = `tenant_marca_${sufixo()}`;
const RODADAS = 40;
let app: FastifyInstance;
let db: PrismaClient;

beforeAll(async () => {
  migrar(T);
  db = new PrismaClient({ datasources: { db: { url: urlDoSchema(T) } } });
  app = (await import('../src/server.js')).app;
  await app.ready();
}, 180000);
afterAll(async () => {
  await app?.close();
  await db?.$disconnect();
});

describe('L1 — marcações concorrentes de chaves diferentes na mesma categoria', () => {
  it(`${RODADAS} rodadas cruzadas: no máximo um 200 por rodada, o outro 422, e nenhuma marca se perde`, async () => {
    const api = makeApi(() => app, { authorization: `Bearer teste:owner:${T}` });
    const nova = (titulo: string, chave: string | null) =>
      db.categoriaFinanceira.create({
        data: { id: randomUUID(), titulo, tipo: 'DESPESA', natureza: 'VARIAVEL', chaveSistema: chave },
      });

    for (let i = 0; i < RODADAS; i++) {
      await db.categoriaFinanceira.deleteMany({});
      const a = await nova(`Peças ${i}`, 'FORNECEDOR_PECAS');
      const b = await nova(`Impostos ${i}`, 'IMPOSTOS');
      const x = await nova(`Livre ${i}`, null);

      const [r1, r2] = await Promise.all([
        api.raw('PUT', `/api/v1/financeiro/categorias/${x.id}/marca`, { chave: 'FORNECEDOR_PECAS', marcada: true }),
        api.raw('PUT', `/api/v1/financeiro/categorias/${x.id}/marca`, { chave: 'IMPOSTOS', marcada: true }),
      ]);
      const codigos = [r1.statusCode, r2.statusCode].sort();
      expect(codigos, `rodada ${i}: ${r1.payload} | ${r2.payload}`).toEqual([200, 422]);

      const marcadas = await db.categoriaFinanceira.findMany({ where: { chaveSistema: { not: null } } });
      const chaves = marcadas.map((c) => c.chaveSistema).sort();
      // A vencedora ocupou a categoria; a outra chave continua em alguma categoria (nenhum tenant perde a marca).
      expect(chaves, `rodada ${i}`).toEqual(['FORNECEDOR_PECAS', 'IMPOSTOS']);
      expect(a.id).toBeTruthy();
      expect(b.id).toBeTruthy();
    }
  }, 120000);
});
