import { PrismaClient } from '@prisma/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';

import { json } from './helpers/api.js';
import { migrar } from './helpers/tenants.js';

// M1/M2 (rodada 2 de j-20261205-bv): cada tenant tem um PrismaClient (pool próprio). Antes:
//  - M1: Host anônimo arbitrário (portal, DVI) criava cliente/pool para um schema que nem existe e
//    nunca fechava → "too many clients" no Postgres;
//  - M2: o cache de clientes não tinha limite.
// Agora o tenant precisa existir (schema com `_prisma_migrations`) e o cache é LRU com limite,
// desconectando o cliente expulso só depois que as requisições em voo terminam.

const LIMITE = 3;
process.env.TENANT_CLIENT_CACHE_MAX = String(LIMITE);
process.env.TENANT_DB_CONNECTION_LIMIT = '5';

const N_TENANTS = 30; // 30 × 5 conexões = 150 > max_connections padrão (100)
const PREFIXO = 'tenant_lru_';
const TENANT_HOST = 'oficina_iso_host';

let app: FastifyInstance;
let admin: PrismaClient;
let pt: typeof import('../src/lib/prisma-tenant.js');

const schemas = Array.from({ length: N_TENANTS }, (_, i) => `${PREFIXO}${String(i).padStart(2, '0')}`);

async function conexoesDoTenant(schema?: string) {
  const rows = await admin.$queryRawUnsafe<Array<{ n: bigint }>>(
    `SELECT count(*)::bigint AS n FROM pg_stat_activity WHERE datname = current_database() AND application_name ${
      schema ? '= $1' : "LIKE 'tenant:%'"
    }`,
    ...(schema ? [`tenant:${schema}`] : []),
  );
  return Number(rows[0]!.n);
}

async function conexoesTotais() {
  const rows = await admin.$queryRawUnsafe<Array<{ n: bigint }>>(
    `SELECT count(*)::bigint AS n FROM pg_stat_activity WHERE datname = current_database()`,
  );
  return Number(rows[0]!.n);
}

async function ate(cond: () => Promise<boolean>, ms = 5000) {
  const fim = Date.now() + ms;
  while (Date.now() < fim) {
    if (await cond()) return true;
    await new Promise((r) => setTimeout(r, 50));
  }
  return cond();
}

beforeAll(async () => {
  admin = new PrismaClient({ datasourceUrl: process.env.DATABASE_URL });
  // Tenants "baratos": só a tabela de migrações (é o que marca um schema como tenant).
  for (const s of schemas) {
    await admin.$executeRawUnsafe(`CREATE SCHEMA IF NOT EXISTS "${s}"`);
    await admin.$executeRawUnsafe(`CREATE TABLE IF NOT EXISTS "${s}"."_prisma_migrations" (id varchar(36) PRIMARY KEY)`);
  }
  migrar(TENANT_HOST);

  pt = await import('../src/lib/prisma-tenant.js');
  const serverMod = await import('../src/server.js');
  app = serverMod.app;
  await app.ready();
}, 120000);

afterAll(async () => {
  await app?.close();
  // Os tenants "baratos" não têm tabelas: não podem sobrar para os jobs de outros testes.
  for (const s of schemas) await admin?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${s}" CASCADE`);
  await admin?.$disconnect();
});

describe('M1: Host anônimo só abre cliente para tenant que existe', () => {
  it('DVI e portal com hosts inexistentes respondem 404 sem criar cliente nem conexão', async () => {
    const antesCache = pt.clientesEmCache().length;
    const antesConn = await conexoesTotais();
    for (let i = 0; i < 40; i++) {
      const dvi = await app.inject({
        method: 'GET',
        url: '/dvi/00000000-0000-0000-0000-000000000000',
        headers: { host: `x${i}.evil.test` },
      });
      expect(dvi.statusCode, dvi.payload).toBe(404);
      const otp = await app.inject({
        method: 'POST',
        url: '/api/v1/portal/auth/solicitar-otp',
        headers: { host: `y${i}.evil.test` },
        payload: { telefone: '11999990000' },
      });
      expect(otp.statusCode, otp.payload).toBe(404);
    }
    expect(pt.clientesEmCache().length).toBe(antesCache);
    expect(pt.clientesEmCache().some((s) => s.startsWith('oficina_x') || s.startsWith('oficina_y'))).toBe(false);
    // Só o cliente administrativo (pool mínimo) pode ter aberto conexão para checar existência.
    expect(await conexoesTotais()).toBeLessThanOrEqual(antesConn + 2);
  });

  it('host com caracteres inválidos é 404 (não 403/500)', async () => {
    for (const host of ['ev!l.x.test', 'pg_catalog.x.test', 'a%20b.x.test']) {
      const res = await app.inject({ method: 'GET', url: '/dvi/00000000-0000-0000-0000-000000000000', headers: { host } });
      expect(res.statusCode, `${host}: ${res.payload}`).toBe(404);
    }
  });

  it('host de oficina existente chega ao serviço (404 é do token, não do tenant)', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/dvi/00000000-0000-0000-0000-000000000000',
      headers: { host: 'iso-host.oficina.test' },
    });
    expect(res.statusCode).toBe(404);
    expect(json(res).error.message).toMatch(/token/i);
    expect(pt.clientesEmCache()).toContain(TENANT_HOST);
  });
});

describe('M2: cache de clientes é LRU com limite', () => {
  it(`${N_TENANTS} tenants (> limite) não esgotam o Postgres; cache fica no limite`, async () => {
    for (const s of schemas) {
      // 5 consultas em paralelo: força o pool do tenant a abrir várias conexões.
      const r = await pt.comClienteTenant(s, (prisma) =>
        Promise.all(
          Array.from({ length: 5 }, () =>
            prisma.$queryRawUnsafe<Array<{ s: string }>>(`SELECT current_schema() AS s, pg_sleep(0.02)::text AS z`),
          ),
        ),
      );
      expect(r.every((x) => x[0]!.s === s)).toBe(true);
      expect(pt.clientesEmCache().length).toBeLessThanOrEqual(LIMITE);
    }
    expect(await ate(async () => (await conexoesDoTenant()) <= LIMITE * 5)).toBe(true);
    // Os expulsos foram desconectados.
    expect(await ate(async () => (await conexoesDoTenant(schemas[0])) === 0)).toBe(true);
  }, 120000);

  it('prefere expulsar cliente ocioso a um em uso', async () => {
    const [ocupado, ...resto] = schemas.slice(10, 10 + LIMITE + 1);
    const lease = pt.adquirirClienteTenant(ocupado!);
    for (const s of resto) await pt.comClienteTenant(s, (p) => p.$queryRawUnsafe(`SELECT 1`));
    expect(pt.clientesEmCache()).toContain(ocupado);
    lease.liberar();
  });

  it('cliente expulso com consulta em voo termina a consulta e só depois desconecta', async () => {
    // Todos os clientes do cache ocupados: o próximo tenant expulsa o mais antigo (o alvo), em voo.
    const [alvo, ...outros] = schemas.slice(0, LIMITE + 1);
    const lease = pt.adquirirClienteTenant(alvo!);
    const emVoo = lease.prisma.$queryRawUnsafe<Array<{ s: string }>>(`SELECT current_schema() AS s, pg_sleep(0.6)::text AS z`);
    await new Promise((r) => setTimeout(r, 100));
    const ocupados = outros.map((s) => pt.adquirirClienteTenant(s));
    await Promise.all(ocupados.map((l) => l.prisma.$queryRawUnsafe(`SELECT 1`)));
    expect(pt.clientesEmCache()).not.toContain(alvo);
    expect(pt.clientesEmUso()[alvo!]).toBe(1);

    const r = await emVoo;
    expect(r[0]!.s).toBe(alvo);
    expect(await conexoesDoTenant(alvo)).toBeGreaterThan(0);

    lease.liberar();
    expect(await ate(async () => (await conexoesDoTenant(alvo)) === 0)).toBe(true);
    for (const l of ocupados) l.liberar();
    expect(pt.clientesEmUso()).toEqual({});
  });

  it('requisição autenticada libera o cliente ao responder', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/v1/clientes', headers: { authorization: 'Bearer dev-token' } });
    expect(res.statusCode, res.payload).toBe(200);
    expect(pt.clientesEmUso()).toEqual({});
  });
});
