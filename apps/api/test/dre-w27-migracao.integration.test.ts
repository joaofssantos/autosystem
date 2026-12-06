import { execFileSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';

import { PrismaClient } from '@prisma/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { sufixo } from './helpers/api.js';
import { API_DIR, migrar, urlDoSchema } from './helpers/tenants.js';

// W2-7 — migração aditiva em tenant COM dados: categorias_financeiras.grupo_dre (backfill só onde não há
// ambiguidade) e configuracoes.aliquota_servicos/aliquota_pecas (+ CHECK 0 ≤ x < 100).

const NOVA = '20261216120000_dre_grupos_aliquotas';
const T = `tenant_dremig_${sufixo()}`;
const ids = { variavel: randomUUID(), custoFixo: randomUUID(), fixaDespesa: randomUUID(), receita: randomUUID(), comissao: randomUUID() };
let db: PrismaClient;

function migrarAteAntes(schema: string) {
  const dir = mkdtempSync(path.join(tmpdir(), 'mig-dre-'));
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

const grupos = async () => {
  const rows = await db.$queryRawUnsafe<Array<{ id: string; grupo_dre: string | null }>>(`SELECT id, grupo_dre::text FROM categorias_financeiras`);
  return new Map(rows.map((r) => [r.id, r.grupo_dre]));
};

beforeAll(async () => {
  migrarAteAntes(T);
  db = new PrismaClient({ datasources: { db: { url: urlDoSchema(T) } } });
  const ins = (id: string, titulo: string, tipo: string, natureza: string | null, tipoGasto: string | null) =>
    db.$executeRawUnsafe(
      `INSERT INTO categorias_financeiras (id, titulo, tipo, natureza, tipo_gasto, updated_at) VALUES ($1, $2, $3::"TipoCategoriaFinanceira", $4::"NaturezaGasto", $5::"TipoGasto", now())`,
      id, titulo, tipo, natureza, tipoGasto,
    );
  await ins(ids.variavel, 'Peças', 'DESPESA', 'VARIAVEL', 'DESPESA'); // variável → operacional
  await ins(ids.custoFixo, 'Salários', 'DESPESA', 'FIXA', 'CUSTO'); // custo → operacional
  await ins(ids.fixaDespesa, 'Aluguel', 'DESPESA', 'FIXA', 'DESPESA'); // ambígua → fica nula
  await ins(ids.receita, 'Outras receitas', 'RECEITA', null, null); // receita → fica nula
  await ins(ids.comissao, 'Sem natureza', 'DESPESA', null, null); // sem classificação → nula
  await db.$executeRawUnsafe(`INSERT INTO configuracoes (id, nome_oficina, updated_at) VALUES ($1, 'Oficina antiga', now())`, randomUUID());
  migrar(T);
}, 180000);
afterAll(async () => {
  await db?.$disconnect();
});

describe('migração do DRE (aditiva, tenant com dados)', () => {
  it('backfill conservador: só variável ou de custo vira OPERACIONAL; o resto fica nulo', async () => {
    const g = await grupos();
    expect(g.get(ids.variavel)).toBe('OPERACIONAL');
    expect(g.get(ids.custoFixo)).toBe('OPERACIONAL');
    expect(g.get(ids.fixaDespesa)).toBeNull();
    expect(g.get(ids.receita)).toBeNull();
    expect(g.get(ids.comissao)).toBeNull();
  });

  it('configuração existente preservada; alíquotas nulas', async () => {
    const [c] = await db.$queryRawUnsafe<Array<{ nome_oficina: string; aliquota_servicos: unknown; aliquota_pecas: unknown }>>(
      `SELECT nome_oficina, aliquota_servicos, aliquota_pecas FROM configuracoes`,
    );
    expect(c!.nome_oficina).toBe('Oficina antiga');
    expect(c!.aliquota_servicos).toBeNull();
    expect(c!.aliquota_pecas).toBeNull();
  });

  it('CHECK 0 ≤ alíquota < 100', async () => {
    for (const col of ['aliquota_servicos', 'aliquota_pecas']) {
      for (const v of ['100', '-0.01']) {
        await expect(db.$executeRawUnsafe(`UPDATE configuracoes SET ${col} = ${v}`)).rejects.toThrow();
      }
      await db.$executeRawUnsafe(`UPDATE configuracoes SET ${col} = 99.99`);
      await db.$executeRawUnsafe(`UPDATE configuracoes SET ${col} = NULL`);
    }
  });

  it('idempotente: reexecutar o backfill não sobrescreve a escolha do dono, e migrate deploy de novo é no-op', async () => {
    await db.$executeRawUnsafe(`UPDATE categorias_financeiras SET grupo_dre = 'ADMINISTRATIVA' WHERE id = $1`, ids.variavel);
    const sql = readFileSync(path.join(API_DIR, 'prisma/migrations', NOVA, 'migration.sql'), 'utf8').replace(/^--.*$/gm, '');
    const update = sql.split(';').map((s) => s.trim()).find((s) => s.startsWith('UPDATE'))!;
    await db.$executeRawUnsafe(update);
    expect((await grupos()).get(ids.variavel)).toBe('ADMINISTRATIVA');
    migrar(T);
    expect((await grupos()).get(ids.variavel)).toBe('ADMINISTRATIVA');
  });
});
