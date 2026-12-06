import { execFileSync } from 'node:child_process';
import { cpSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';

import { PrismaClient } from '@prisma/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { sufixo } from './helpers/api.js';
import { API_DIR, migrar, urlDoSchema } from './helpers/tenants.js';

// W3-B — migração aditiva em tenant COM dados: tipos_os + tipo_os_id/prioridade/nivel_tanque/controle_interno na OS.
// Sem backfill além dos defaults; o resto das tabelas tem que ficar idêntico (md5) e `prisma migrate diff` vazio.

const NOVA = '20261222120000_os_tipo_prioridade_tanque';
const T = `tenant_tipo_${sufixo()}`;
const id = { cliente: randomUUID(), veiculo: randomUUID(), os: randomUUID(), os2: randomUUID(), item: randomUUID() };
let db: PrismaClient;

function migrarAteAntes(schema: string) {
  const dir = mkdtempSync(path.join(tmpdir(), 'mig-tipo-'));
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

/** md5 só das colunas que já existiam antes da migração (o "resto" tem que ficar igual). */
const md5Resto = async () => {
  const q = (t: string, cols: string) =>
    db.$queryRawUnsafe<Array<{ h: string }>>(`SELECT md5(COALESCE(string_agg(concat_ws(',', ${cols}), '|' ORDER BY id), '')) AS h FROM ${t}`).then((r) => r[0]!.h);
  return {
    clientes: await q('clientes', 'id, nome, created_at::text'),
    veiculos: await q('veiculos', 'id, cliente_id, placa'),
    ordens_servico: await q('ordens_servico', 'id, numero, cliente_id, veiculo_id, status::text, km_entrada::text, total::text, desconto::text, total_pecas::text, total_mao_obra::text, observacoes'),
    os_itens: await q('os_itens', 'id, ordem_servico_id, descricao, total::text, origem::text, aprovado::text'),
    comissoes: await q('comissoes', 'id'),
    titulos_receber: await q('titulos_receber', 'id'),
    movimentacoes_estoque: await q('movimentacoes_estoque', 'id'),
  };
};

let antes: Awaited<ReturnType<typeof md5Resto>>;

beforeAll(async () => {
  migrarAteAntes(T);
  db = new PrismaClient({ datasources: { db: { url: urlDoSchema(T) } } });
  await db.$executeRawUnsafe(`INSERT INTO clientes (id, nome, updated_at) VALUES ($1, 'Cliente antigo', now())`, id.cliente);
  await db.$executeRawUnsafe(
    `INSERT INTO veiculos (id, cliente_id, placa, marca, modelo, ano, updated_at) VALUES ($1, $2, 'MIG1A23', 'Fiat', 'Uno', 2020, now())`,
    id.veiculo, id.cliente,
  );
  for (const [i, n] of [[id.os, 'OS-MIG1'], [id.os2, 'OS-MIG2']] as const) {
    await db.$executeRawUnsafe(`INSERT INTO ordens_servico (id, numero, cliente_id, veiculo_id, km_entrada, total, updated_at) VALUES ($1, $2, $3, $4, 10, 123.45, now())`, i, n, id.cliente, id.veiculo);
  }
  await db.$executeRawUnsafe(
    `INSERT INTO os_itens (id, ordem_servico_id, tipo, descricao, quantidade, preco_unitario, desconto, total, updated_at)
     VALUES ($1, $2, 'MAO_OBRA'::"TipoOsItem", 'Item antigo', 1, 100, 0, 100, now())`,
    id.item, id.os,
  );
  antes = await md5Resto();
  migrar(T);
}, 180000);
afterAll(async () => {
  await db?.$disconnect();
});

describe('migração do tipo de OS / prioridade / tanque / controle interno (aditiva, tenant com dados)', () => {
  it('OS antigas ficam com tipo e tanque nulos, prioridade falsa e sem controle interno; sem seed de tipos', async () => {
    const rows = await db.$queryRawUnsafe<Array<{ tipo_os_id: string | null; prioridade: boolean; nivel_tanque: string | null; controle_interno: string | null }>>(
      `SELECT tipo_os_id, prioridade, nivel_tanque::text, controle_interno FROM ordens_servico`,
    );
    expect(rows).toHaveLength(2);
    for (const r of rows) expect(r).toEqual({ tipo_os_id: null, prioridade: false, nivel_tanque: null, controle_interno: null });
    const [{ n }] = await db.$queryRawUnsafe<Array<{ n: bigint }>>(`SELECT count(*)::bigint AS n FROM tipos_os`);
    expect(Number(n)).toBe(0);
  });

  it('nada mais muda: md5 do resto igual antes e depois', async () => {
    expect(await md5Resto()).toEqual(antes);
  });

  it('enum NivelTanque (0/25/50/75/100%) e CHECKs: controle interno até 40, nome 1..60', async () => {
    const falha = (sql: string, ...p: unknown[]) => expect(db.$executeRawUnsafe(sql, ...p)).rejects.toThrow();
    for (const n of ['VAZIO', 'QUARTO', 'MEIO', 'TRES_QUARTOS', 'CHEIO']) {
      await db.$executeRawUnsafe(`UPDATE ordens_servico SET nivel_tanque = $1::"NivelTanque" WHERE id = $2`, n, id.os);
    }
    await falha(`UPDATE ordens_servico SET nivel_tanque = 'METADE'::"NivelTanque" WHERE id = $1`, id.os);
    await db.$executeRawUnsafe(`UPDATE ordens_servico SET controle_interno = $1 WHERE id = $2`, 'x'.repeat(40), id.os);
    await falha(`UPDATE ordens_servico SET controle_interno = $1 WHERE id = $2`, 'x'.repeat(41), id.os);
    await falha(`INSERT INTO tipos_os (id, nome, updated_at) VALUES ($1, '', now())`, randomUUID());
    await falha(`INSERT INTO tipos_os (id, nome, updated_at) VALUES ($1, $2, now())`, randomUUID(), 'n'.repeat(61));
  });

  it('FK do tipo: não apaga tipo em uso (RESTRICT) e aceita tipo válido', async () => {
    const tipo = randomUUID();
    await db.$executeRawUnsafe(`INSERT INTO tipos_os (id, nome, updated_at) VALUES ($1, 'Revisão', now())`, tipo);
    await db.$executeRawUnsafe(`UPDATE ordens_servico SET tipo_os_id = $1 WHERE id = $2`, tipo, id.os);
    await expect(db.$executeRawUnsafe(`DELETE FROM tipos_os WHERE id = $1`, tipo)).rejects.toThrow();
    await expect(db.$executeRawUnsafe(`UPDATE ordens_servico SET tipo_os_id = $1 WHERE id = $2`, randomUUID(), id.os2)).rejects.toThrow();
  });

  it('prisma migrate diff vazio (schema.prisma == banco migrado)', () => {
    const saida = execFileSync(
      'npx',
      ['prisma', 'migrate', 'diff', '--from-url', urlDoSchema(T), '--to-schema-datamodel', path.join(API_DIR, 'prisma', 'schema.prisma'), '--exit-code'],
      { cwd: API_DIR, env: { ...process.env }, stdio: 'pipe' },
    ).toString();
    expect(saida).toContain('No difference');
  });
});
