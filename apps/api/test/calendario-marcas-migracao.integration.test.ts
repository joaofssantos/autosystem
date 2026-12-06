import { execFileSync } from 'node:child_process';
import { cpSync, mkdtempSync, rmSync } from 'node:fs';
import { readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';

import { PrismaClient } from '@prisma/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { sufixo } from './helpers/api.js';
import { API_DIR, migrar, urlDoSchema } from './helpers/tenants.js';

// W2-6 — migrations aditivas, em tenants com dados: tabela calendarios_uteis e backfill K1
// (FORNECEDOR_PECAS / IMPOSTOS só onde não há ambiguidade; idempotente).

const NOVAS = ['20261217120000_calendario_util', '20261218120000_categorias_marcas_dre'];
const SQL_K1 = path.join(API_DIR, 'prisma', 'migrations', NOVAS[1]!, 'migration.sql');
const dbs: PrismaClient[] = [];

function migrarAteAntes(schema: string) {
  const dir = mkdtempSync(path.join(tmpdir(), 'mig-w26-'));
  try {
    cpSync(path.join(API_DIR, 'prisma'), dir, { recursive: true, filter: (src) => !NOVAS.some((n) => src.includes(n)) });
    execFileSync('npx', ['prisma', 'migrate', 'deploy', '--schema', path.join(dir, 'schema.prisma')], {
      cwd: API_DIR,
      env: { ...process.env, DATABASE_URL: urlDoSchema(schema) },
      stdio: 'pipe',
    });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

async function tenantAntigo(categorias: Array<[string, string, string | null]>) {
  const schema = `tenant_w26mig_${sufixo()}`;
  migrarAteAntes(schema);
  const d = new PrismaClient({ datasources: { db: { url: urlDoSchema(schema) } } });
  dbs.push(d);
  const ids = new Map<string, string>();
  for (const [rotulo, titulo, deleted] of categorias) {
    const id = randomUUID();
    ids.set(rotulo, id);
    await d.$executeRawUnsafe(
      `INSERT INTO categorias_financeiras (id, titulo, tipo, natureza, updated_at, deleted_at) VALUES ($1, $2, 'DESPESA', 'VARIAVEL', now(), ${deleted ? 'now()' : 'NULL'})`,
      id,
      titulo,
    );
  }
  await d.$executeRawUnsafe(`INSERT INTO clientes (id, nome, updated_at) VALUES ($1, 'Cliente existente', now())`, randomUUID());
  return { schema, d, ids };
}
/** Reexecuta os UPDATEs da migration (um por vez: o driver não aceita vários comandos num só). */
async function reaplicarK1(d: PrismaClient) {
  const comandos = readFileSync(SQL_K1, 'utf8').split('\n').filter((l) => !l.startsWith('--')).join('\n').split(';').map((c) => c.trim()).filter(Boolean);
  for (const c of comandos) await d.$executeRawUnsafe(c);
}
const chaves = async (d: PrismaClient) =>
  new Map((await d.$queryRawUnsafe<Array<{ id: string; chave_sistema: string | null }>>(`SELECT id, chave_sistema FROM categorias_financeiras`)).map((r) => [r.id, r.chave_sistema]));

afterAll(async () => {
  for (const d of dbs) await d.$disconnect();
});

describe('migrações do W2-6 em tenant com dados', () => {
  let t: Awaited<ReturnType<typeof tenantAntigo>>;
  beforeAll(async () => {
    t = await tenantAntigo([
      ['fornecedor', 'FORNECEDOR ', null],
      ['impostos', 'Impostos', null],
      ['fornecedor-excluido', 'Fornecedor', 'x'],
      ['outra', 'Aluguel', null],
    ]);
    migrar(t.schema);
  }, 240000);

  it('mantém os dados e cria a tabela do calendário vazia (sem calendário = não informado)', async () => {
    const [c] = await t.d.$queryRawUnsafe<Array<{ n: bigint }>>(`SELECT count(*) AS n FROM clientes`);
    expect(Number(c!.n)).toBe(1);
    const [cal] = await t.d.$queryRawUnsafe<Array<{ n: bigint }>>(`SELECT count(*) AS n FROM calendarios_uteis`);
    expect(Number(cal!.n)).toBe(0);
    await expect(
      t.d.$executeRawUnsafe(`INSERT INTO calendarios_uteis (id, mes, dias, updated_at) VALUES ($1, '2026-06', ARRAY[1,2], now()), ($2, '2026-06', ARRAY[3], now())`, randomUUID(), randomUUID()),
    ).rejects.toThrow(); // mês único
  });

  it('K1: marca só as categorias ativas e sem ambiguidade (título normalizado)', async () => {
    const m = await chaves(t.d);
    expect(m.get(t.ids.get('fornecedor')!)).toBe('FORNECEDOR_PECAS');
    expect(m.get(t.ids.get('impostos')!)).toBe('IMPOSTOS');
    expect(m.get(t.ids.get('fornecedor-excluido')!)).toBeNull();
    expect(m.get(t.ids.get('outra')!)).toBeNull();
  });

  it('K1: reaplicar o backfill é idempotente e não toma a marca já movida pelo dono', async () => {
    const antes = await chaves(t.d);
    await reaplicarK1(t.d);
    expect(await chaves(t.d)).toEqual(antes);
    // O dono move a marca de fornecedor para outra categoria; o backfill não a retoma.
    await t.d.$executeRawUnsafe(`UPDATE categorias_financeiras SET chave_sistema = NULL WHERE id = $1`, t.ids.get('fornecedor'));
    await t.d.$executeRawUnsafe(`UPDATE categorias_financeiras SET chave_sistema = 'FORNECEDOR_PECAS' WHERE id = $1`, t.ids.get('outra'));
    await reaplicarK1(t.d);
    const m = await chaves(t.d);
    expect(m.get(t.ids.get('outra')!)).toBe('FORNECEDOR_PECAS');
    expect(m.get(t.ids.get('fornecedor')!)).toBeNull();
  });
});

describe('K1: ambiguidade → ninguém é marcado', () => {
  it('duas categorias ativas com o mesmo título normalizado ("Fornecedor" e "Fornecédor ") ficam sem marca; uma marca já existente é preservada', async () => {
    const t = await tenantAntigo([
      ['a', 'Fornecedor', null],
      ['b', 'Fornecédor ', null],
      ['imp', 'Impostos', null],
      ['imp2', 'Outro', null],
    ]);
    await t.d.$executeRawUnsafe(`UPDATE categorias_financeiras SET chave_sistema = 'COMISSAO_FUNCIONARIO' WHERE id = $1`, t.ids.get('imp'));
    migrar(t.schema);
    const m = await chaves(t.d);
    expect(m.get(t.ids.get('a')!)).toBeNull();
    expect(m.get(t.ids.get('b')!)).toBeNull();
    expect(m.get(t.ids.get('imp')!)).toBe('COMISSAO_FUNCIONARIO'); // já tinha outra marca: preservada
  }, 240000);
});

describe('K1: só categoria ATIVA (e não excluída) é marcada', () => {
  it('"Impostos" inativa e única não é marcada; "Fornecedor" inativa + "Fornecédor" ativa → só a ativa recebe a marca', async () => {
    const t = await tenantAntigo([
      ['imp-inativa', 'Impostos', null],
      ['forn-inativa', 'Fornecedor', null],
      ['forn-ativa', 'Fornecédor', null],
    ]);
    await t.d.$executeRawUnsafe(`UPDATE categorias_financeiras SET ativa = false WHERE id IN ($1, $2)`, t.ids.get('imp-inativa'), t.ids.get('forn-inativa'));
    migrar(t.schema);
    const m = await chaves(t.d);
    expect(m.get(t.ids.get('imp-inativa')!)).toBeNull();
    expect(m.get(t.ids.get('forn-inativa')!)).toBeNull();
    expect(m.get(t.ids.get('forn-ativa')!)).toBe('FORNECEDOR_PECAS');
  }, 240000);
});
