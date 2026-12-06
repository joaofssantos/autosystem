import { execFileSync } from 'node:child_process';
import { cpSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';

import { PrismaClient } from '@prisma/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { sufixo } from './helpers/api.js';
import { API_DIR, migrar, urlDoSchema } from './helpers/tenants.js';

// W2-4 — migração aditiva (importacoes_nfe + vínculos): tenant com dados antes continua igual depois.

const NOVA = '20261219120000_importacao_nfe';
const T = `tenant_nfemig_${sufixo()}`;
const id = { forn: randomUUID(), prod: randomUUID(), mov: randomUUID(), cat: randomUUID(), lanc: randomUUID(), tit: randomUUID() };
let db: PrismaClient;

function migrarAteAntes(schema: string) {
  const dir = mkdtempSync(path.join(tmpdir(), 'mig-nfe-'));
  try {
    const posterior = (src: string) => /migrations\/\d{14}_[^/]+$/.test(src) && path.basename(src) >= NOVA;
    cpSync(path.join(API_DIR, 'prisma'), dir, { recursive: true, filter: (src) => !posterior(src) });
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
  const sql = (q: string, ...p: unknown[]) => db.$executeRawUnsafe(q, ...p);
  await sql(`INSERT INTO fornecedores (id, nome, updated_at) VALUES ($1, 'Forn antigo', now())`, id.forn);
  await sql(`INSERT INTO produtos (id, nome, categoria, preco_compra, preco_venda, estoque, updated_at) VALUES ($1, 'Peça antiga', 'PECA', 10, 20, 7, now())`, id.prod);
  await sql(`INSERT INTO movimentacoes_estoque (id, produto_id, tipo, quantidade, custo, user_id) VALUES ($1, $2, 'ENTRADA', 7, 10, 'u1')`, id.mov, id.prod);
  await sql(`INSERT INTO categorias_financeiras (id, titulo, tipo, natureza, updated_at) VALUES ($1, 'Fornecedor', 'DESPESA', 'VARIAVEL', now())`, id.cat);
  await sql(
    `INSERT INTO despesas_lancamentos (id, descricao, fornecedor_id, categoria_id, valor, data_competencia, primeiro_vencimento, modo, total_parcelas, updated_at) VALUES ($1, 'Compra antiga', $2, $3, 100, '2026-01-10', '2026-02-10', 'AVISTA', 1, now())`,
    id.lanc, id.forn, id.cat,
  );
  await sql(
    `INSERT INTO titulos_pagar (id, lancamento_id, numero_parcela, descricao, categoria_id, valor, vencimento, data_competencia, updated_at) VALUES ($1, $2, 1, 'Compra antiga', $3, 100, '2026-02-10', '2026-01-10', now())`,
    id.tit, id.lanc, id.cat,
  );
  migrar(T);
}, 180000);
afterAll(async () => {
  await db?.$disconnect();
});

describe('migração da importação de NF-e (aditiva)', () => {
  it('os dados existentes continuam intactos e os vínculos novos nascem nulos', async () => {
    const p = (await db.$queryRawUnsafe<any[]>(`SELECT estoque, preco_compra, ncm FROM produtos WHERE id = $1`, id.prod))[0];
    expect([Number(p.estoque), Number(p.preco_compra), p.ncm]).toEqual([7, 10, null]);
    const m = (await db.$queryRawUnsafe<any[]>(`SELECT custo, importacao_nfe_id FROM movimentacoes_estoque WHERE id = $1`, id.mov))[0];
    expect([Number(m.custo), m.importacao_nfe_id]).toEqual([10, null]);
    const t = (await db.$queryRawUnsafe<any[]>(`SELECT valor, importacao_nfe_id FROM titulos_pagar WHERE id = $1`, id.tit))[0];
    expect([Number(t.valor), t.importacao_nfe_id]).toEqual([100, null]);
    expect(Number((await db.$queryRawUnsafe<any[]>(`SELECT count(*) AS n FROM importacoes_nfe`))[0].n)).toBe(0);
  });

  it('a chave é única, tem 44 dígitos, e a importação tem FK de restrição nos vínculos', async () => {
    const ins = (chave: string, uid = randomUUID()) =>
      db.$executeRawUnsafe(
        `INSERT INTO importacoes_nfe (id, chave, numero, serie, emissao, fornecedor_id, fornecedor_nome, valor_nf, parametros, xml, user_id) VALUES ($1, $2, '1', '1', '2026-12-05', $3, 'F', 10, '{}', '<x/>', 'u')`,
        uid, chave, id.forn,
      );
    const chave = '3'.repeat(44);
    await ins(chave, randomUUID());
    await expect(ins(chave)).rejects.toThrow();
    await expect(ins('123')).rejects.toThrow();
    await expect(ins('a'.repeat(44))).rejects.toThrow();
    const imp = (await db.$queryRawUnsafe<any[]>(`SELECT id FROM importacoes_nfe WHERE chave = $1`, chave))[0].id as string;
    await db.$executeRawUnsafe(`UPDATE titulos_pagar SET importacao_nfe_id = $1 WHERE id = $2`, imp, id.tit);
    await expect(db.$executeRawUnsafe(`DELETE FROM importacoes_nfe WHERE id = $1`, imp)).rejects.toThrow();
  });
});
