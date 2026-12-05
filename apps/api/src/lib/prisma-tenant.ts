import { PrismaClient } from '@prisma/client';

import { NotFoundError } from './errors.js';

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

function inteiroPositivo(valor: string | undefined, padrao: number): number {
  const n = Number(valor);
  return Number.isInteger(n) && n > 0 ? n : padrao;
}

/** Conexões por tenant (pool do PrismaClient de cada oficina). */
function limiteConexoes(): number {
  return inteiroPositivo(process.env.TENANT_DB_CONNECTION_LIMIT, 5);
}

/** Quantos clientes (pools) de tenant ficam abertos ao mesmo tempo — LRU. */
export function maxClientesTenant(): number {
  return inteiroPositivo(process.env.TENANT_CLIENT_CACHE_MAX, 10);
}

/** Prazo máximo para um cliente expulso com requisição em voo (lease nunca liberado) ser fechado. */
function graceExpulsoMs(): number {
  return inteiroPositivo(process.env.TENANT_CLIENT_EVICT_GRACE_MS, 60_000);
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
  // Identifica as conexões do tenant no `pg_stat_activity` (operação e testes).
  url.searchParams.set('application_name', `tenant:${schema}`);
  return url.toString();
}

// ---------------------------------------------------------------------------------------------
// Cache de clientes por tenant: LRU com limite (M2, rodada 2 de j-20261205-bv).
//
// Cada cliente é um pool de até `TENANT_DB_CONNECTION_LIMIT` conexões; sem limite, N oficinas
// ativas = N pools abertos para sempre. Quem usa o cliente pega um "lease" (`adquirirClienteTenant`
// / `comClienteTenant`; nas rotas, `vincularTenant` + hook onResponse). Ao passar do limite, o
// cliente usado há mais tempo sai do cache: se ninguém o está usando, `$disconnect` na hora; senão,
// quando o último lease for liberado (ou após `TENANT_CLIENT_EVICT_GRACE_MS`, se um lease vazar).
// Teto de conexões ≈ TENANT_CLIENT_CACHE_MAX × TENANT_DB_CONNECTION_LIMIT (+ expulsos em voo + admin).

type Entrada = {
  schema: string;
  client: PrismaClient;
  emUso: number;
  expulso: boolean;
  timer?: NodeJS.Timeout;
};

// Ordem de inserção do Map = ordem de uso (o mais antigo primeiro).
const clientCache = new Map<string, Entrada>();
// Expulsos que ainda têm requisição em voo.
const expulsosEmVoo = new Set<Entrada>();

function desconectar(e: Entrada) {
  if (e.timer) clearTimeout(e.timer);
  expulsosEmVoo.delete(e);
  e.client.$disconnect().catch((err: unknown) => {
    // eslint-disable-next-line no-console
    console.error(`[prisma-tenant] falha ao desconectar tenant=${e.schema}:`, err instanceof Error ? err.message : err);
  });
}

function expulsar(e: Entrada) {
  clientCache.delete(e.schema);
  e.expulso = true;
  if (e.emUso === 0) return desconectar(e);
  expulsosEmVoo.add(e);
  e.timer = setTimeout(() => desconectar(e), graceExpulsoMs());
  e.timer.unref?.();
}

function aplicarLimite(protegido: Entrada) {
  const max = maxClientesTenant();
  while (clientCache.size > max) {
    // Prefere o mais antigo sem uso; se todos estão em uso, o mais antigo (desconecta ao liberar).
    let vitima: Entrada | undefined;
    for (const e of clientCache.values()) {
      if (e === protegido) continue;
      if (e.emUso === 0) { vitima = e; break; }
      vitima ??= e;
    }
    if (!vitima) break;
    expulsar(vitima);
  }
}

function entradaDoTenant(schema: string): Entrada {
  assertSchemaTenant(schema);
  let e = clientCache.get(schema);
  if (e) {
    // Marca como usado agora (vai para o fim da ordem).
    clientCache.delete(schema);
    clientCache.set(schema, e);
    return e;
  }
  e = { schema, client: new PrismaClient({ datasourceUrl: urlDoTenant(schema) }), emUso: 0, expulso: false };
  clientCache.set(schema, e);
  aplicarLimite(e);
  return e;
}

export type LeaseTenant = { prisma: PrismaClient; schema: string; liberar: () => void };

/** Cliente do tenant reservado até `liberar()` (o cliente não é desconectado enquanto reservado). */
export function adquirirClienteTenant(schema: string): LeaseTenant {
  const e = entradaDoTenant(schema);
  e.emUso += 1;
  let liberado = false;
  return {
    prisma: e.client,
    schema,
    liberar() {
      if (liberado) return;
      liberado = true;
      e.emUso -= 1;
      if (e.expulso && e.emUso === 0) desconectar(e);
    },
  };
}

/** Roda `fn` com o cliente do tenant reservado durante a execução. */
export async function comClienteTenant<T>(schema: string, fn: (prisma: PrismaClient) => Promise<T>): Promise<T> {
  const lease = adquirirClienteTenant(schema);
  try {
    return await fn(lease.prisma);
  } finally {
    lease.liberar();
  }
}

/**
 * Cliente do tenant sem reserva. Só para processos de um tenant só (scripts/CLI) — em rotas e jobs
 * use `vincularTenant`/`comClienteTenant`, senão o cliente pode ser expulso e desconectado em uso.
 */
export function getPrismaClient(schema: string): PrismaClient {
  return entradaDoTenant(schema).client;
}

/** Schemas com cliente aberto no cache (diagnóstico/testes). */
export function clientesEmCache(): string[] {
  return [...clientCache.keys()];
}

/** Reservas ativas por schema, incluindo expulsos em voo (diagnóstico/testes). */
export function clientesEmUso(): Record<string, number> {
  const uso: Record<string, number> = {};
  for (const e of [...clientCache.values(), ...expulsosEmVoo]) {
    if (e.emUso > 0) uso[e.schema] = (uso[e.schema] ?? 0) + e.emUso;
  }
  return uso;
}

let adminClient: PrismaClient | undefined;

/** Cliente sem tenant, só para metadados do banco (descobrir schemas). Nunca para dados de oficina. */
function getAdminClient(): PrismaClient {
  if (!adminClient) {
    const url = new URL(process.env.DATABASE_URL ?? '');
    if (!url.searchParams.has('connection_limit')) url.searchParams.set('connection_limit', '2');
    url.searchParams.set('application_name', 'tenant-admin');
    adminClient = new PrismaClient({ datasourceUrl: url.toString() });
  }
  return adminClient;
}

// ---------------------------------------------------------------------------------------------
// Existência do tenant (M1, rodada 2 de j-20261205-bv): um nome válido não basta — Host anônimo
// arbitrário (portal, DVI) não pode criar cliente/pool para um schema que não existe. Um schema é
// tenant quando tem a tabela de migrações do Prisma. Cache curto e com tamanho limitado (positivo
// mais longo que o negativo); consultas concorrentes ao mesmo schema compartilham a mesma promessa.

const EXISTENCIA_MAX = 1000;
const EXISTE_TTL_MS = 60_000;
const NAO_EXISTE_TTL_MS = 5_000;
const existenciaCache = new Map<string, { existe: boolean; ate: number }>();
const existenciaEmCurso = new Map<string, Promise<boolean>>();

export class TenantInexistenteError extends NotFoundError {
  constructor() {
    super('Oficina não encontrada');
  }
}

async function consultarExistencia(schema: string): Promise<boolean> {
  const rows = await getAdminClient().$queryRaw<Array<{ n: bigint }>>`
    SELECT count(*)::bigint AS n
    FROM information_schema.tables
    WHERE table_schema = ${schema} AND table_name = '_prisma_migrations'
  `;
  return Number(rows[0]?.n ?? 0) > 0;
}

/** O schema é um tenant válido e existente? (cache curto) */
export async function tenantExiste(schema: string): Promise<boolean> {
  if (!schemaTenantValido(schema)) return false;
  const agora = Date.now();
  const cache = existenciaCache.get(schema);
  if (cache && cache.ate > agora) return cache.existe;

  let emCurso = existenciaEmCurso.get(schema);
  if (!emCurso) {
    emCurso = consultarExistencia(schema)
      .then((existe) => {
        existenciaCache.delete(schema);
        existenciaCache.set(schema, { existe, ate: Date.now() + (existe ? EXISTE_TTL_MS : NAO_EXISTE_TTL_MS) });
        while (existenciaCache.size > EXISTENCIA_MAX) {
          existenciaCache.delete(existenciaCache.keys().next().value as string);
        }
        return existe;
      })
      .finally(() => existenciaEmCurso.delete(schema));
    existenciaEmCurso.set(schema, emCurso);
  }
  return emCurso;
}

/** Lança `TenantInvalidoError` (nome fora do padrão) ou `TenantInexistenteError` (404). */
export async function assertTenantExiste(schema: unknown): Promise<string> {
  assertSchemaTenant(schema);
  if (!(await tenantExiste(schema))) throw new TenantInexistenteError();
  return schema;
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
      res.ok.push({ schema, resultado: await comClienteTenant(schema, (prisma) => fn(prisma, schema)) });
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
