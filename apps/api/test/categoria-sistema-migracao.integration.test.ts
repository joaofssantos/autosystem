import { execFileSync } from 'node:child_process';
import { cpSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';

import { PrismaClient } from '@prisma/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { sufixo } from './helpers/api.js';
import { API_DIR, migrar, urlDoSchema } from './helpers/tenants.js';

// W2-9 / I5 — migração aditiva: categorias_financeiras.chave_sistema; backfill marca a "Comissão funcionário" existente.

const NOVA = '20261215120000_categoria_sistema';
const T = `tenant_catsis_${sufixo()}`;
const [ID_COMISSAO, ID_OUTRA, ID_COMISSAO_EXCLUIDA] = [randomUUID(), randomUUID(), randomUUID()];
let db: PrismaClient;

function migrarAteAntes(schema: string) {
  const dir = mkdtempSync(path.join(tmpdir(), 'mig-catsis-'));
  try {
    // Fora esta migration e as posteriores (as do W2-6 dependem de chave_sistema).
    const posterior = (src: string) => /migrations\/\d{14}_[^/]+$/.test(src) && path.basename(src) >= NOVA;
    cpSync(path.join(API_DIR, 'prisma'), dir, { recursive: true, filter: (src) => !posterior(src) && !src.includes(NOVA) });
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
  const ins = (id: string, titulo: string, deleted: string | null) =>
    db.$executeRawUnsafe(
      `INSERT INTO categorias_financeiras (id, titulo, tipo, natureza, updated_at, deleted_at) VALUES ($1, $2, 'DESPESA', 'VARIAVEL', now(), ${deleted ? 'now()' : 'NULL'})`,
      id,
      titulo,
    );
  await ins(ID_COMISSAO_EXCLUIDA, 'Comissão funcionário', 'x');
  await ins(ID_COMISSAO, 'Comissão funcionário', null);
  await ins(ID_OUTRA, 'Aluguel', null);
  migrar(T);
}, 180000);
afterAll(async () => {
  await db?.$disconnect();
});

describe('migração da categoria de sistema (aditiva)', () => {
  it('marca só a "Comissão funcionário" ativa existente; as outras ficam sem marca', async () => {
    const rows = await db.$queryRawUnsafe<Array<{ id: string; chave_sistema: string | null }>>(`SELECT id, chave_sistema FROM categorias_financeiras`);
    const por = new Map(rows.map((r) => [r.id, r.chave_sistema]));
    expect(por.get(ID_COMISSAO)).toBe('COMISSAO_FUNCIONARIO');
    expect(por.get(ID_OUTRA)).toBeNull();
    expect(por.get(ID_COMISSAO_EXCLUIDA)).toBeNull();
  });

  it('a chave é única entre categorias', async () => {
    await expect(
      db.$executeRawUnsafe(`UPDATE categorias_financeiras SET chave_sistema = 'COMISSAO_FUNCIONARIO' WHERE id = $1`, ID_OUTRA),
    ).rejects.toThrow();
  });
});

describe('backfill não depende de collation nem de acento/caixa do título', () => {
  for (const titulo of ['COMISSÃO FUNCIONÁRIO', 'Comissao funcionario', ' comissão Funcionário ']) {
    it(`marca "${titulo}"`, async () => {
      const schema = `tenant_catsis_${sufixo()}`;
      migrarAteAntes(schema);
      const d = new PrismaClient({ datasources: { db: { url: urlDoSchema(schema) } } });
      try {
        const id = randomUUID();
        await d.$executeRawUnsafe(
          `INSERT INTO categorias_financeiras (id, titulo, tipo, natureza, updated_at) VALUES ($1, $2, 'DESPESA', 'VARIAVEL', now())`,
          id,
          titulo,
        );
        migrar(schema);
        const [r] = await d.$queryRawUnsafe<Array<{ chave_sistema: string | null }>>(`SELECT chave_sistema FROM categorias_financeiras WHERE id = $1`, id);
        expect(r.chave_sistema).toBe('COMISSAO_FUNCIONARIO');
      } finally {
        await d.$disconnect();
      }
    }, 180000);
  }
});
