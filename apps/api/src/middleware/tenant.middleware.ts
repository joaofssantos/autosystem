import type { FastifyReply, FastifyRequest } from 'fastify';

import { hasPermission, type Permission, type Role } from '@oficina/shared';
import { ForbiddenError } from '../lib/errors.js';
import { env } from '../lib/env.js';
import { getPrismaClient } from '../lib/prisma-tenant.js';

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
    prisma?: ReturnType<typeof getPrismaClient>;
  }
}

async function verifyClerkToken(token: string): Promise<JwtPayload> {
  // Import lazy para não quebrar boot local quando envs do Clerk não estão configuradas.
  const mod = (await import('@clerk/fastify')) as unknown as {
    clerkClient: { verifyToken: (token: string) => Promise<JwtPayload> };
  };
  return mod.clerkClient.verifyToken(token);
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

  req.tenantSchema = tenantSchema;
  req.prisma = getPrismaClient(tenantSchema);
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
