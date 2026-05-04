import type { FastifyReply, FastifyRequest } from 'fastify';
import { getPrismaClient } from '../lib/prisma-tenant.js';

export async function tenantMiddleware(req: FastifyRequest, reply: FastifyReply) {
  const tenantSchema = req.user?.tenantSchema ?? null;
  if (!tenantSchema) {
    return reply.status(401).send({
      error: { code: 'UNAUTHORIZED', message: 'Tenant não identificado' },
    });
  }

  req.tenantSchema = tenantSchema;
  req.prisma = getPrismaClient(tenantSchema);
}

