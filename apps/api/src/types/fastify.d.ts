import type { Role } from '@oficina/shared/types';
import type { PrismaClient } from '@prisma/client';

declare module 'fastify' {
  interface FastifyRequest {
    user?: {
      id: string;
      role: Role;
      tenantSchema: string;
      tenantId: string;
      email?: string;
    };
    tenantSchema?: string;
    prisma?: PrismaClient;
  }
}
