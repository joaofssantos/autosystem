import { execFileSync } from 'node:child_process';
import { cpSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';

import { PrismaClient } from '@prisma/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { sufixo } from './helpers/api.js';
import { API_DIR, migrar, urlDoSchema } from './helpers/tenants.js';

// W1-11 — a migração da venda de balcão é aditiva: um tenant com dados de OS (pagamento, título, comissão,
// saída de estoque) migra sem perder nada, e os CHECKs de "OS ou venda" passam a valer.

const NOVA = '20261211120000_venda_balcao';
const T = `tenant_balcao_mig_${sufixo()}`;
let db: PrismaClient;
const ids = {
  cliente: randomUUID(),
  veiculo: randomUUID(),
  os: randomUUID(),
  forma: randomUUID(),
  pagamento: randomUUID(),
  titulo: randomUUID(),
  funcionario: randomUUID(),
  comissao: randomUUID(),
  produto: randomUUID(),
  mov: randomUUID(),
};

/** Aplica todas as migrações MENOS a da venda (estado do tenant antes deste deploy). */
function migrarAteAntes(schema: string) {
  const dir = mkdtempSync(path.join(tmpdir(), 'mig-balcao-'));
  try {
    cpSync(path.join(API_DIR, 'prisma'), dir, {
      recursive: true,
      filter: (src) => !src.includes(NOVA),
    });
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
  const x = (sql: string, ...p: unknown[]) => db.$executeRawUnsafe(sql, ...p);
  await x(`INSERT INTO clientes (id, nome, updated_at) VALUES ($1, 'Cliente antigo', now())`, ids.cliente);
  await x(
    `INSERT INTO veiculos (id, cliente_id, placa, marca, modelo, ano, updated_at) VALUES ($1, $2, 'MIG1A23', 'Fiat', 'Uno', 2020, now())`,
    ids.veiculo,
    ids.cliente,
  );
  await x(
    `INSERT INTO ordens_servico (id, numero, cliente_id, veiculo_id, km_entrada, total, updated_at) VALUES ($1, 'OS-0001', $2, $3, 10, 100, now())`,
    ids.os,
    ids.cliente,
    ids.veiculo,
  );
  await x(`INSERT INTO formas_pagamento (id, nome, tipo, updated_at) VALUES ($1, 'Pix', 'PIX', now())`, ids.forma);
  await x(
    `INSERT INTO pagamentos_os (id, ordem_servico_id, forma_pagamento_id, valor, efetuado_em, updated_at) VALUES ($1, $2, $3, 100, '2026-12-01', now())`,
    ids.pagamento,
    ids.os,
    ids.forma,
  );
  await x(
    `INSERT INTO titulos_receber (id, pagamento_id, ordem_servico_id, cliente_id, forma_pagamento_id, numero_parcela, total_parcelas, valor, vencimento, updated_at)
     VALUES ($1, $2, $3, $4, $5, 1, 1, 100, '2026-12-01', now())`,
    ids.titulo,
    ids.pagamento,
    ids.os,
    ids.cliente,
    ids.forma,
  );
  await x(`INSERT INTO funcionarios (id, nome, updated_at) VALUES ($1, 'Mecânico', now())`, ids.funcionario);
  await x(
    `INSERT INTO comissoes (id, ordem_servico_id, funcionario_id, updated_at) VALUES ($1, $2, $3, now())`,
    ids.comissao,
    ids.os,
    ids.funcionario,
  );
  await x(
    `INSERT INTO produtos (id, nome, categoria, updated_at) VALUES ($1, 'Filtro', 'FILTRO', now())`,
    ids.produto,
  );
  await x(
    `INSERT INTO movimentacoes_estoque (id, produto_id, tipo, quantidade, os_id, user_id) VALUES ($1, $2, 'SAIDA', 1, $3, 'u')`,
    ids.mov,
    ids.produto,
    ids.os,
  );
  migrar(T);
}, 180000);

afterAll(async () => {
  await db?.$disconnect();
});

describe('migração da venda de balcão (aditiva)', () => {
  it('mantém pagamento, título, comissão e saída da OS, com venda_id nulo', async () => {
    const [p] = await db.$queryRawUnsafe<any[]>(`SELECT ordem_servico_id, venda_id FROM pagamentos_os WHERE id = $1`, ids.pagamento);
    const [t] = await db.$queryRawUnsafe<any[]>(
      `SELECT ordem_servico_id, cliente_id, venda_id FROM titulos_receber WHERE id = $1`,
      ids.titulo,
    );
    const [c] = await db.$queryRawUnsafe<any[]>(`SELECT ordem_servico_id, venda_id FROM comissoes WHERE id = $1`, ids.comissao);
    const [m] = await db.$queryRawUnsafe<any[]>(`SELECT os_id, venda_id FROM movimentacoes_estoque WHERE id = $1`, ids.mov);
    expect(p).toEqual({ ordem_servico_id: ids.os, venda_id: null });
    expect(t).toEqual({ ordem_servico_id: ids.os, cliente_id: ids.cliente, venda_id: null });
    expect(c).toEqual({ ordem_servico_id: ids.os, venda_id: null });
    expect(m).toEqual({ os_id: ids.os, venda_id: null });
    const [v] = await db.$queryRawUnsafe<any[]>(`SELECT count(*)::int AS n FROM vendas`);
    expect(v.n).toBe(0);
  });

  it('CHECK: pagamento e comissão precisam de exatamente um dono', async () => {
    await expect(
      db.$executeRawUnsafe(
        `INSERT INTO pagamentos_os (id, forma_pagamento_id, valor, efetuado_em, updated_at) VALUES ($1, $2, 1, '2026-12-01', now())`,
        randomUUID(),
        ids.forma,
      ),
    ).rejects.toThrow(/pagamentos_os_dono_check/);
    await expect(
      db.$executeRawUnsafe(`INSERT INTO comissoes (id, funcionario_id, updated_at) VALUES ($1, $2, now())`, randomUUID(), ids.funcionario),
    ).rejects.toThrow(/comissoes_dono_check/);
  });

  it('CHECK: título de OS sem cliente é recusado', async () => {
    await expect(
      db.$executeRawUnsafe(
        `INSERT INTO titulos_receber (id, pagamento_id, ordem_servico_id, forma_pagamento_id, numero_parcela, total_parcelas, valor, vencimento, situacao, updated_at)
         VALUES ($1, $2, $3, $4, 1, 1, 1, '2026-12-01', 'PAGO', now())`,
        randomUUID(),
        ids.pagamento,
        ids.os,
        ids.forma,
      ),
    ).rejects.toThrow(/titulos_receber_cliente_check/);
  });
});
