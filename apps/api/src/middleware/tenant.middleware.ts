import type { FastifyReply, FastifyRequest } from 'fastify';

import { hasPermission, type Permission, type Role } from '@oficina/shared';
import { ForbiddenError } from '../lib/errors.js';
import { env } from '../lib/env.js';
import {
  adquirirClienteTenant,
  assertTenantExiste,
  schemaTenantValido,
  TenantInexistenteError,
  TenantInvalidoError,
  type LeaseTenant,
} from '../lib/prisma-tenant.js';

type JwtPayload = {
  sub: string;
  role?: string;
  tenantSchema?: string;
  tenantId?: string;
  email?: string;
};

declare module 'fastify' {
  interface FastifyRequest {
    user?: { id: string; role: Role; tenantSchema: string; tenantId: string; email?: string };
    tenantSchema?: string;
    prisma?: LeaseTenant['prisma'];
    /** Libera o cliente do tenant reservado por `vincularTenant` (hook onResponse). */
    liberarTenant?: () => void;
  }
}

type ClerkMod = { clerkClient: { verifyToken: (token: string) => Promise<JwtPayload> } };
let clerkMod: Promise<ClerkMod> | undefined;

async function verifyClerkToken(token: string): Promise<JwtPayload> {
  // Import lazy (uma vez só) para não quebrar boot local quando envs do Clerk não estão configuradas.
  clerkMod ??= import('@clerk/fastify') as unknown as Promise<ClerkMod>;
  return (await clerkMod).clerkClient.verifyToken(token);
}

export async function authMiddleware(req: FastifyRequest, reply: FastifyReply) {
  const token = req.headers.authorization?.replace('Bearer ', '');
  if (!token) {
    return reply.status(401).send({ error: { code: 'UNAUTHORIZED', message: 'Token ausente' } });
  }

  if (env.NODE_ENV === 'development' && token === 'dev-token') {
    const tenantSchema = process.env.DEV_TENANT_SCHEMA ?? 'oficina_dev';
    req.user = {
      id: 'dev-user',
      role: 'owner',
      tenantSchema,
      tenantId: 'dev-tenant',
      email: 'dev@local',
    };
    return;
  }

  const payload = await verifyClerkToken(token);

  req.user = {
    id: payload.sub,
    role: (payload.role as Role | undefined) ?? 'mechanic',
    tenantSchema: payload.tenantSchema ?? '',
    tenantId: payload.tenantId ?? '',
    email: payload.email,
  };
}

export async function tenantMiddleware(req: FastifyRequest, reply: FastifyReply) {
  const tenantSchema = req.user?.tenantSchema ?? null;
  if (!tenantSchema) {
    return reply.status(401).send({ error: { code: 'UNAUTHORIZED', message: 'Tenant não identificado' } });
  }
  // Nome de schema fora do padrão (ou `public` fora do modo dev) nunca chega ao banco.
  if (!schemaTenantValido(tenantSchema)) {
    return reply.status(403).send({ error: { code: 'FORBIDDEN', message: 'Tenant inválido' } });
  }

  await vincularTenant(req, tenantSchema);
}

/**
 * Confere que o tenant existe e reserva o cliente dele para esta requisição (liberado no hook
 * `onResponse` registrado em server.ts). Tenant inexistente → 404, sem criar cliente/pool.
 */
export async function vincularTenant(req: FastifyRequest, tenantSchema: string) {
  await assertTenantExiste(tenantSchema);
  req.liberarTenant?.();
  const lease = adquirirClienteTenant(tenantSchema);
  req.tenantSchema = tenantSchema;
  req.prisma = lease.prisma;
  req.liberarTenant = lease.liberar;
}

/**
 * Rotas públicas (portal, DVI): o tenant vem do Host, que é arbitrário. Nome inválido ou tenant
 * inexistente viram o mesmo 404 — nunca 403/500 nem um cliente para um schema que não existe.
 */
export async function vincularTenantPublico(req: FastifyRequest, tenantSchema: string | null) {
  if (!tenantSchema || !schemaTenantValido(tenantSchema)) throw new TenantInexistenteError();
  try {
    await vincularTenant(req, tenantSchema);
  } catch (err) {
    if (err instanceof TenantInvalidoError) throw new TenantInexistenteError();
    throw err;
  }
  return req.prisma!;
}

/** Hook global: devolve o cliente do tenant ao fim da requisição. */
export async function liberarTenantDaRequisicao(req: FastifyRequest) {
  req.liberarTenant?.();
  req.liberarTenant = undefined;
}

export function requirePermission(permission: Permission) {
  return async function requirePermissionHandler(req: FastifyRequest) {
    if (!req.user) {
      throw new ForbiddenError('Usuário não autenticado');
    }
    if (!hasPermission(req.user.role, permission)) {
      throw new ForbiddenError('Sem permissão para esta ação');
    }
  };
}
