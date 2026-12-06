import { execFileSync } from 'node:child_process';
import { cpSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';

import { PrismaClient } from '@prisma/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { sufixo } from './helpers/api.js';
import { API_DIR, migrar, urlDoSchema } from './helpers/tenants.js';

// W1-10 — a migração da preventiva é aditiva: tenant com produto, serviço e configuração de CRM existentes
// migra sem perder nada, com validade nula e os defaults do lembrete; os CHECKs valem.

const NOVA = '20261212120000_preventiva';
const T = `tenant_prev_mig_${sufixo()}`;
let db: PrismaClient;
const ids = { produto: randomUUID(), servico: randomUUID(), config: randomUUID() };

function migrarAteAntes(schema: string) {
  const dir = mkdtempSync(path.join(tmpdir(), 'mig-prev-'));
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
  const x = (sql: string, ...p: unknown[]) => db.$executeRawUnsafe(sql, ...p);
  await x(`INSERT INTO produtos (id, nome, categoria, updated_at) VALUES ($1, 'Filtro antigo', 'FILTRO', now())`, ids.produto);
  await x(`INSERT INTO tipos_servico (id, nome, categoria, updated_at) VALUES ($1, 'Serviço antigo', 'MOTOR', now())`, ids.servico);
  await x(`INSERT INTO configuracoes_crm (id, km_antecedencia, updated_at) VALUES ($1, 800, now())`, ids.config);
  migrar(T);
}, 180000);
afterAll(async () => {
  await db?.$disconnect();
});

describe('migração da preventiva em tenant com dados', () => {
  it('preserva os dados e nasce sem validade; config ganha os defaults do lembrete', async () => {
    const [p] = await db.$queryRawUnsafe<any[]>(`SELECT nome, validade_meses, validade_km FROM produtos WHERE id = $1`, ids.produto);
    expect(p).toMatchObject({ nome: 'Filtro antigo', validade_meses: null, validade_km: null });
    const [s] = await db.$queryRawUnsafe<any[]>(`SELECT nome, validade_meses, validade_km FROM tipos_servico WHERE id = $1`, ids.servico);
    expect(s).toMatchObject({ nome: 'Serviço antigo', validade_meses: null, validade_km: null });
    const cfg = await db.configuracaoCrm.findUniqueOrThrow({ where: { id: ids.config } });
    expect(cfg).toMatchObject({ kmAntecedencia: 800, diasAntecedenciaPreventiva: 7 });
    expect(cfg.mensagemPreventiva).toContain('{servico}');
    expect(await db.preventiva.count()).toBe(0);
  });

  it('CHECKs: validade fora do limite e preventiva sem data nem km são recusadas', async () => {
    const x = (sql: string) => db.$executeRawUnsafe(sql);
    await expect(x(`UPDATE produtos SET validade_meses = 121`)).rejects.toThrow();
    await expect(x(`UPDATE produtos SET validade_km = 0`)).rejects.toThrow();
    await expect(x(`UPDATE tipos_servico SET validade_km = 1000001`)).rejects.toThrow();
    await expect(x(`UPDATE tipos_servico SET validade_meses = 0`)).rejects.toThrow();
    await x(`UPDATE produtos SET validade_meses = 120, validade_km = 1000000`);
    await expect(
      x(`INSERT INTO preventivas (id, cliente_id, veiculo_id, ordem_servico_id, os_item_id, descricao, updated_at)
         VALUES ('a','a','a','a','a','x', now())`),
    ).rejects.toThrow();
  });
});
