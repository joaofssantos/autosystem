import { execFileSync } from 'node:child_process';
import { cpSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';

import { PrismaClient } from '@prisma/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { sufixo } from './helpers/api.js';
import { API_DIR, migrar, urlDoSchema } from './helpers/tenants.js';

// W1-6 — migração aditiva: tenant com config de CRM e interações existentes migra sem perder nada,
// com cobrança automática DESLIGADA e os defaults de intervalo/atraso mínimo.

const NOVA = '20261213120000_cobranca';
const T = `tenant_cob_mig_${sufixo()}`;
let db: PrismaClient;
const ids = { config: randomUUID(), cliente: randomUUID(), inter: randomUUID() };

function migrarAteAntes(schema: string) {
  const dir = mkdtempSync(path.join(tmpdir(), 'mig-cob-'));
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
  await x(`INSERT INTO configuracoes_crm (id, km_antecedencia, updated_at) VALUES ($1, 800, now())`, ids.config);
  await x(`INSERT INTO clientes (id, nome, tipo, updated_at) VALUES ($1, 'Antigo', 'PF', now())`, ids.cliente);
  await x(
    `INSERT INTO interacoes_crm (id, cliente_id, tipo, canal, mensagem) VALUES ($1, $2, 'MANUAL', 'whatsapp', 'oi')`,
    ids.inter,
    ids.cliente,
  );
  migrar(T);
}, 180000);
afterAll(async () => {
  await db?.$disconnect();
});

describe('migração da cobrança em tenant com dados', () => {
  it('preserva os dados; config ganha defaults seguros (automática desligada)', async () => {
    const cfg = await db.configuracaoCrm.findUniqueOrThrow({ where: { id: ids.config } });
    expect(cfg).toMatchObject({ kmAntecedencia: 800, cobrancaAutomatica: false, diasEntreCobrancas: 7, diasAtrasoMinimo: 3 });
    expect(cfg.mensagemCobranca).toContain('{valor}');
    expect((await db.interacaoCrm.findUniqueOrThrow({ where: { id: ids.inter } })).tipo).toBe('MANUAL');
    await db.interacaoCrm.create({ data: { clienteId: ids.cliente, tipo: 'COBRANCA', canal: 'whatsapp', mensagem: 'x' } });
  });

  it('CHECKs: intervalo fora de 1–90 e atraso mínimo fora de 0–365 são recusados', async () => {
    const x = (sql: string) => db.$executeRawUnsafe(sql);
    await expect(x(`UPDATE configuracoes_crm SET dias_entre_cobrancas = 0`)).rejects.toThrow();
    await expect(x(`UPDATE configuracoes_crm SET dias_entre_cobrancas = 91`)).rejects.toThrow();
    await expect(x(`UPDATE configuracoes_crm SET dias_atraso_minimo = -1`)).rejects.toThrow();
    await x(`UPDATE configuracoes_crm SET dias_entre_cobrancas = 90, dias_atraso_minimo = 365`);
  });
});
