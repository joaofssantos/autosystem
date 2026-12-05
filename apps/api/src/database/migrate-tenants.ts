import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import dotenv from 'dotenv';

import { assertSchemaTenant, listarSchemasTenant, urlDoTenant } from '../lib/prisma-tenant.js';

// Aplica as migrações (`prisma migrate deploy`) em cada schema de tenant.
//
//   npm run db:migrate:tenants -w apps/api                       # todos os tenants já migrados antes
//   npm run db:migrate:tenants -w apps/api -- oficina_a oficina_b # schemas informados (cria se não existir)
//
// Só aplica migrações (aditivas); nunca reseta nem apaga dados.

const API_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
dotenv.config({ path: path.join(API_DIR, '.env') });

export function migrarSchema(schema: string) {
  assertSchemaTenant(schema);
  // eslint-disable-next-line no-console
  console.log(`[migrate-tenants] ${schema}`);
  execFileSync('npx', ['prisma', 'migrate', 'deploy'], {
    cwd: API_DIR,
    env: { ...process.env, DATABASE_URL: urlDoTenant(schema) },
    stdio: 'inherit',
  });
}

async function main() {
  const informados = process.argv.slice(2);
  const schemas = informados.length ? informados : await listarSchemasTenant();
  if (!schemas.length) {
    // eslint-disable-next-line no-console
    console.log('[migrate-tenants] nenhum schema de tenant encontrado');
    return;
  }
  const falhas: string[] = [];
  for (const schema of schemas) {
    try {
      migrarSchema(schema);
    } catch (e) {
      falhas.push(schema);
      // eslint-disable-next-line no-console
      console.error(`[migrate-tenants] ${schema} falhou:`, e instanceof Error ? e.message : e);
    }
  }
  if (falhas.length) {
    // eslint-disable-next-line no-console
    console.error(`[migrate-tenants] falharam: ${falhas.join(', ')}`);
    process.exit(1);
  }
  process.exit(0);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  void main();
}
