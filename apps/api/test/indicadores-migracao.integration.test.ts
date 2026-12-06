import { execFileSync } from 'node:child_process';
import { cpSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';

import { PrismaClient } from '@prisma/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { sufixo } from './helpers/api.js';
import { API_DIR, migrar, urlDoSchema } from './helpers/tenants.js';

// W2-5 — migração aditiva de configuracoes (inicio_apuracao, meta_lucro_equipe): configuração
// existente preservada, colunas novas nulas, CHECK 0 ≤ meta < 100.

const NOVA = '20261214120000_indicadores_config';
const T = `tenant_ind_mig_${sufixo()}`;
const CONFIG_ID = randomUUID();
let db: PrismaClient;

function migrarAteAntes(schema: string) {
  const dir = mkdtempSync(path.join(tmpdir(), 'mig-ind-'));
  try {
    cpSync(path.join(API_DIR, 'prisma'), dir, { recursive: true, filter: (src) => !src.includes(NOVA) });
    execFileSync('npx', ['prisma', 'migrate', 'deploy', '--schema', path.join(dir, 'schema.prisma')], {
      cwd: API_DIR,
      env: { ...process.env, DATABASE_URL: urlDoSchema(schema) },
      stdio: 'pipe',
    });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

beforeAll(async () => {
  migrarAteAntes(T);
  db = new PrismaClient({ datasources: { db: { url: urlDoSchema(T) } } });
  await db.$executeRawUnsafe(
    `INSERT INTO configuracoes (id, nome_oficina, dias_garantia, updated_at) VALUES ($1, 'Oficina Antiga', 120, now())`,
    CONFIG_ID,
  );
  migrar(T);
}, 180000);
afterAll(async () => {
  await db?.$disconnect();
});

describe('migração dos indicadores (aditiva)', () => {
  it('preserva a configuração existente e deixa as colunas novas nulas', async () => {
    const [c] = await db.$queryRawUnsafe<any[]>(
      `SELECT nome_oficina, dias_garantia, inicio_apuracao, meta_lucro_equipe FROM configuracoes WHERE id = $1`,
      CONFIG_ID,
    );
    expect(c).toEqual({ nome_oficina: 'Oficina Antiga', dias_garantia: 120, inicio_apuracao: null, meta_lucro_equipe: null });
  });

  it('CHECK: meta entre 0 e 100 (exclusivo)', async () => {
    for (const ruim of [-1, 100, 150]) {
      await expect(
        db.$executeRawUnsafe(`UPDATE configuracoes SET meta_lucro_equipe = $1 WHERE id = $2`, ruim, CONFIG_ID),
      ).rejects.toThrow(/configuracoes_meta_lucro_check/);
    }
    for (const ok of [0, 20, 99.99]) {
      await db.$executeRawUnsafe(`UPDATE configuracoes SET meta_lucro_equipe = $1 WHERE id = $2`, ok, CONFIG_ID);
    }
  });
});
