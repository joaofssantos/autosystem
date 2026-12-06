import { execFileSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';

import { PrismaClient } from '@prisma/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { sufixo } from './helpers/api.js';
import { API_DIR, migrar, urlDoSchema } from './helpers/tenants.js';

// W3-A — migração aditiva em tenant COM dados: os_itens.origem / fornecedor_id / custo_unitario.
// Backfill idempotente (PECA cliente → CLIENTE, demais PECA → ESTOQUE; mão de obra fica nula) e nada mais muda.

const NOVA = '20261220120000_os_item_origem_peca';
const T = `tenant_origem_${sufixo()}`;
const id = { cliente: randomUUID(), veiculo: randomUUID(), os: randomUUID(), estoque: randomUUID(), cli: randomUUID(), mo: randomUUID(), moFlag: randomUUID() };
let db: PrismaClient;

function migrarAteAntes(schema: string) {
  const dir = mkdtempSync(path.join(tmpdir(), 'mig-origem-'));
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

/** md5 das linhas só com as colunas que existiam antes da migração (o "resto" tem que ficar igual). */
const md5Resto = async () => {
  const tabelas = ['clientes', 'veiculos', 'ordens_servico'];
  const out: Record<string, string> = {};
  for (const t of tabelas) {
    const [r] = await db.$queryRawUnsafe<Array<{ h: string }>>(`SELECT md5(COALESCE(string_agg(x::text, '|' ORDER BY id), '')) AS h FROM ${t} x`);
    out[t] = r!.h;
  }
  const [r] = await db.$queryRawUnsafe<Array<{ h: string }>>(
    `SELECT md5(COALESCE(string_agg(concat_ws(',', id, ordem_servico_id, tipo::text, descricao, quantidade::text, preco_unitario::text, desconto::text, total::text, fornecido_pelo_cliente::text, aprovado::text), '|' ORDER BY id), '')) AS h FROM os_itens`,
  );
  out['os_itens'] = r!.h;
  return out;
};

const origens = async () => {
  const rows = await db.$queryRawUnsafe<Array<{ id: string; origem: string | null; fornecedor_id: string | null; custo_unitario: unknown }>>(
    `SELECT id, origem::text, fornecedor_id, custo_unitario FROM os_itens`,
  );
  return new Map(rows.map((r) => [r.id, r]));
};

let antes: Record<string, string>;

beforeAll(async () => {
  migrarAteAntes(T);
  db = new PrismaClient({ datasources: { db: { url: urlDoSchema(T) } } });
  await db.$executeRawUnsafe(`INSERT INTO clientes (id, nome, updated_at) VALUES ($1, 'Cliente antigo', now())`, id.cliente);
  await db.$executeRawUnsafe(
    `INSERT INTO veiculos (id, cliente_id, placa, marca, modelo, ano, updated_at) VALUES ($1, $2, 'MIG1A23', 'Fiat', 'Uno', 2020, now())`,
    id.veiculo, id.cliente,
  );
  await db.$executeRawUnsafe(`INSERT INTO ordens_servico (id, numero, cliente_id, veiculo_id, km_entrada, updated_at) VALUES ($1, 'OS-MIG', $2, $3, 10, now())`, id.os, id.cliente, id.veiculo);
  const item = (i: string, tipo: string, flag: boolean) =>
    db.$executeRawUnsafe(
      `INSERT INTO os_itens (id, ordem_servico_id, tipo, descricao, quantidade, preco_unitario, desconto, total, fornecido_pelo_cliente, updated_at)
       VALUES ($1, $2, $3::"TipoOsItem", 'Item antigo', 2, 100, 0, 200, $4, now())`,
      i, id.os, tipo, flag,
    );
  await item(id.estoque, 'PECA', false);
  await item(id.cli, 'PECA', true);
  await item(id.mo, 'MAO_OBRA', false);
  await item(id.moFlag, 'MAO_OBRA', true); // legado: flag em mão de obra não vira origem
  antes = await md5Resto();
  migrar(T);
}, 180000);
afterAll(async () => {
  await db?.$disconnect();
});

describe('migração da origem da peça (aditiva, tenant com dados)', () => {
  it('backfill: peça do cliente → CLIENTE, demais peças → ESTOQUE, mão de obra fica nula; sem fornecedor nem custo', async () => {
    const o = await origens();
    expect(o.get(id.estoque)!.origem).toBe('ESTOQUE');
    expect(o.get(id.cli)!.origem).toBe('CLIENTE');
    expect(o.get(id.mo)!.origem).toBeNull();
    expect(o.get(id.moFlag)!.origem).toBeNull();
    for (const r of o.values()) {
      expect(r.fornecedor_id).toBeNull();
      expect(r.custo_unitario).toBeNull();
    }
  });

  it('nada mais muda: md5 do resto igual antes e depois', async () => {
    expect(await md5Resto()).toEqual(antes);
  });

  it('backfill idempotente: reexecutar o UPDATE não altera nada, nem o que já foi trocado pela API', async () => {
    const sql = readFileSync(path.join(API_DIR, 'prisma', 'migrations', NOVA, 'migration.sql'), 'utf8');
    const updates = sql
      .split(';')
      .map((s) => s.replace(/^\s*--.*$/gm, '').trim())
      .filter((s) => /^UPDATE\b/i.test(s));
    expect(updates.length).toBeGreaterThan(0);
    // Uma troca feita depois da migração (ESTOQUE → COMPRA_OS) não pode ser desfeita por um novo backfill.
    await db.$executeRawUnsafe(`UPDATE os_itens SET origem = 'COMPRA_OS', custo_unitario = 12.3456 WHERE id = $1`, id.estoque);
    const antesRerun = await origens();
    for (const u of updates) await db.$executeRawUnsafe(u);
    expect(await origens()).toEqual(antesRerun);
    expect((await origens()).get(id.estoque)!.origem).toBe('COMPRA_OS');
  });

  it('CHECKs: origem só em peça; fornecedor e custo só em COMPRA_OS; custo ≥ 0 com 4 casas', async () => {
    const falha = (sql: string, ...p: unknown[]) => expect(db.$executeRawUnsafe(sql, ...p)).rejects.toThrow();
    await falha(`UPDATE os_itens SET origem = 'ESTOQUE' WHERE id = $1`, id.mo); // mão de obra com origem
    await falha(`UPDATE os_itens SET origem = NULL WHERE id = $1`, id.cli); // peça sem origem
    await falha(`UPDATE os_itens SET custo_unitario = 5 WHERE id = $1`, id.cli); // custo fora de COMPRA_OS
    await falha(`UPDATE os_itens SET custo_unitario = -1 WHERE id = $1`, id.estoque); // custo negativo (COMPRA_OS)
    await db.$executeRawUnsafe(`UPDATE os_itens SET custo_unitario = 7.123456 WHERE id = $1`, id.estoque);
    const [r] = await db.$queryRawUnsafe<Array<{ c: string }>>(`SELECT custo_unitario::text AS c FROM os_itens WHERE id = $1`, id.estoque);
    expect(r!.c).toBe('7.1235'); // 4 casas
  });
});
