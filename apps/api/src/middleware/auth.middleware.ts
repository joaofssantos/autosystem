import type { FastifyReply, FastifyRequest } from 'fastify';
import { clerkClient } from '@clerk/fastify';
import type { Role, Permission } from '@oficina/shared';
import { hasPermission } from '@oficina/shared';

export async function authMiddleware(req: FastifyRequest, reply: FastifyReply) {
  const token = req.headers.authorization?.replace('Bearer ', '');
  if (!token) {
    return reply.status(401).send({
      error: { code: 'UNAUTHORIZED', message: 'Token ausente' },
    });
  }

  const payload = await (clerkClient as unknown as { verifyToken: (token: string) => Promise<any> }).verifyToken(
    token,
  );
  req.user = {
    id: payload.sub,
    role: payload.role as Role,
    tenantSchema: payload.tenantSchema as string,
    tenantId: payload.tenantId as string,
    email: payload.email as string | undefined,
  };
}

export function requirePermission(permission: Permission) {
  return async function requirePermissionHandler(req: FastifyRequest, reply: FastifyReply) {
    if (!hasPermission(req.user.role, permission)) {
      return reply.status(403).send({
        error: { code: 'FORBIDDEN', message: 'Sem permissão para esta ação' },
      });
    }
  };
}
