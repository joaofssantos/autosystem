import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Schemas de tenant reais para testes de integração (o CI só migra o `public`).

export const API_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

export function urlDoSchema(schema: string) {
  const url = new URL(process.env.DATABASE_URL!);
  url.searchParams.set('schema', schema);
  return url.toString();
}

/** `prisma migrate deploy` no schema (idempotente). */
export function migrar(schema: string) {
  execFileSync('npx', ['prisma', 'migrate', 'deploy'], {
    cwd: API_DIR,
    env: { ...process.env, DATABASE_URL: urlDoSchema(schema) },
    stdio: 'pipe',
  });
}
