import { PrismaClient } from '@prisma/client';

// Isolamento por schema (uma oficina = um schema PostgreSQL).
//
// Cada tenant tem o PRÓPRIO PrismaClient, criado com a DATABASE_URL apontando para o schema do tenant
// (`?schema=<tenant>`). Com isso o Prisma:
//   - qualifica todas as tabelas das queries geradas com o schema do tenant; e
//   - define `search_path = "<tenant>"` em TODA conexão do pool desse cliente, então SQL cru
//     (`$queryRaw`/`$executeRaw`, `FOR UPDATE`, relatórios) e transações interativas também resolvem
//     as tabelas no schema certo.
// Não há fallback para `public`: o `public` só é aceito como tenant no modo dev explícito
// (`DEV_TENANT_SCHEMA=public` fora de produção), que é como o dev local e o CI rodam.
//
// Antes (bug j-20261205-bv): um único cliente por schema com `DATABASE_URL` (schema=public) e um
// `SET search_path` executado por operação — em outra conexão do pool e com `public` no fim. As queries
// do Prisma saíam qualificadas como `"public"."tabela"`, então todo tenant lia e gravava no `public`.

/** Nome de schema aceito: minúsculas, dígitos e `_`, começando por letra ou `_`, até 63 caracteres. */
const SCHEMA_VALIDO = /^[a-z_][a-z0-9_]{0,62}$/;
const SCHEMAS_RESERVADOS = new Set(['information_schema']);

export class TenantInvalidoError extends Error {
  readonly code = 'TENANT_INVALIDO';
  constructor(schema: string) {
    super(`Schema de tenant inválido: ${JSON.stringify(schema).slice(0, 80)}`);
  }
}

/** `public` só vale como tenant no modo dev explícito (dev local / CI). */
export function publicPermitido(): boolean {
  return process.env.NODE_ENV !== 'production' && process.env.DEV_TENANT_SCHEMA === 'public';
}

export function schemaTenantValido(schema: unknown): schema is string {
  if (typeof schema !== 'string' || !SCHEMA_VALIDO.test(schema)) return false;
  if (schema.startsWith('pg_') || SCHEMAS_RESERVADOS.has(schema)) return false;
  if (schema === 'public') return publicPermitido();
  return true;
}

export function assertSchemaTenant(schema: unknown): asserts schema is string {
  if (!schemaTenantValido(schema)) throw new TenantInvalidoError(String(schema));
}

function limiteConexoes(): number {
  const n = Number(process.env.TENANT_DB_CONNECTION_LIMIT);
  return Number.isInteger(n) && n > 0 ? n : 5;
}

/** DATABASE_URL com o schema do tenant (e um pool pequeno por tenant). */
export function urlDoTenant(schema: string, base = process.env.DATABASE_URL): string {
  assertSchemaTenant(schema);
  if (!base) throw new Error('DATABASE_URL não configurada');
  const url = new URL(base);
  url.searchParams.set('schema', schema);
  if (!url.searchParams.has('connection_limit')) {
    url.searchParams.set('connection_limit', String(limiteConexoes()));
  }
  return url.toString();
}

const clientCache = new Map<string, PrismaClient>();

export function getPrismaClient(schema: string): PrismaClient {
  assertSchemaTenant(schema);
  const cached = clientCache.get(schema);
  if (cached) return cached;

  const client = new PrismaClient({ datasourceUrl: urlDoTenant(schema) });
  clientCache.set(schema, client);
  return client;
}

let adminClient: PrismaClient | undefined;

/** Cliente sem tenant, só para metadados do banco (descobrir schemas). Nunca para dados de oficina. */
function getAdminClient(): PrismaClient {
  adminClient ??= new PrismaClient({ datasourceUrl: process.env.DATABASE_URL });
  return adminClient;
}

/**
 * Schemas de tenant conhecidos: os que têm a tabela de migrações do Prisma (`migrate deploy` por
 * tenant — ver `db:migrate:tenants`). Não há tabela de tenants (schema "platform") ainda.
 */
export async function listarSchemasTenant(): Promise<string[]> {
  const rows = await getAdminClient().$queryRaw<Array<{ schema: string }>>`
    SELECT table_schema AS schema
    FROM information_schema.tables
    WHERE table_name = '_prisma_migrations'
    ORDER BY table_schema
  `;
  return rows.map((r) => r.schema).filter((s) => schemaTenantValido(s));
}

export type ResultadoPorTenant<T> = {
  ok: Array<{ schema: string; resultado: T }>;
  falhas: Array<{ schema: string; erro: unknown }>;
};

/**
 * Roda `fn` para cada tenant, um de cada vez, com o cliente do próprio tenant. Erro de um tenant é
 * registrado e não impede os demais.
 */
export async function paraCadaTenant<T>(
  fn: (prisma: PrismaClient, schema: string) => Promise<T>,
  opts: { schemas?: string[]; nome?: string } = {},
): Promise<ResultadoPorTenant<T>> {
  const schemas = opts.schemas ?? (await listarSchemasTenant());
  const res: ResultadoPorTenant<T> = { ok: [], falhas: [] };
  for (const schema of schemas) {
    try {
      res.ok.push({ schema, resultado: await fn(getPrismaClient(schema), schema) });
    } catch (erro) {
      res.falhas.push({ schema, erro });
      // eslint-disable-next-line no-console
      console.error(`[${opts.nome ?? 'job'}] tenant=${schema} falhou:`, erro instanceof Error ? erro.message : erro);
    }
  }
  return res;
}

/** Usado ao final de um job agendado: marca o job como falho se algum tenant falhou (sem refazer os outros). */
export function falharSeAlgumTenantFalhou(nome: string, res: ResultadoPorTenant<unknown>) {
  if (res.falhas.length) {
    throw new Error(`[${nome}] ${res.falhas.length} tenant(s) falharam: ${res.falhas.map((f) => f.schema).join(', ')}`);
  }
}
