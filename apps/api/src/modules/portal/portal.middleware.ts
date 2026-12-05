import type { FastifyReply, FastifyRequest } from 'fastify';

import { ForbiddenError } from '../../lib/errors.js';
import { env } from '../../lib/env.js';
import { schemaTenantValido } from '../../lib/prisma-tenant.js';
import { vincularTenant } from '../../middleware/tenant.middleware.js';
import { verifyJwt } from './portal.jwt.js';

export type PortalJwtPayload = {
  tenantSchema: string;
  clienteId: string;
  telefone: string;
  exp: number;
  iat: number;
};

export async function portalAuthMiddleware(req: FastifyRequest, reply: FastifyReply) {
  const token = req.headers.authorization?.replace('Bearer ', '');
  if (!token) {
    return reply.status(401).send({ error: { code: 'UNAUTHORIZED', message: 'Token do portal ausente' } });
  }
  if (!env.JWT_PORTAL_SECRET) {
    throw new ForbiddenError('JWT_PORTAL_SECRET não configurado');
  }

  const payload = verifyJwt<PortalJwtPayload>(token, env.JWT_PORTAL_SECRET);
  if (!payload?.tenantSchema || !payload?.clienteId || !schemaTenantValido(payload.tenantSchema)) {
    return reply.status(401).send({ error: { code: 'UNAUTHORIZED', message: 'Token do portal inválido' } });
  }

  await vincularTenant(req, payload.tenantSchema);
  // Reaproveita a estrutura req.user já usada no backend (sem Clerk)
  req.user = { id: payload.clienteId, role: 'customer', tenantSchema: payload.tenantSchema, tenantId: 'portal', email: undefined };
}

