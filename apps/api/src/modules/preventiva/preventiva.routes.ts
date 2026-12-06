import type { FastifyInstance } from 'fastify';
import { z } from 'zod';

import { AgendarPreventivaSchema, ListarPreventivasQuerySchema } from '@oficina/shared';

import { authMiddleware, requirePermission, tenantMiddleware } from '../../middleware/tenant.middleware.js';
import { PreventivaService } from './preventiva.service.js';

const IdParamsSchema = z.object({ id: z.string().uuid() });

export async function preventivaRoutes(app: FastifyInstance) {
  const ler = { preHandler: [authMiddleware, tenantMiddleware, requirePermission('preventiva:read')] };
  const gravar = { preHandler: [authMiddleware, tenantMiddleware, requirePermission('preventiva:write')] };
  const id = (params: unknown) => IdParamsSchema.parse(params).id;

  app.get('/preventivas', ler, async (req) =>
    new PreventivaService(req.prisma!).listar(ListarPreventivasQuerySchema.parse(req.query)),
  );
  app.get('/os/:id/preventivas', ler, async (req) => new PreventivaService(req.prisma!).daOs(id(req.params)));

  app.post('/preventivas/:id/lembrar', gravar, async (req) =>
    new PreventivaService(req.prisma!).lembrar(id(req.params), req.user!, req.tenantSchema!),
  );
  app.post(
    '/preventivas/:id/agendar',
    { preHandler: [...gravar.preHandler, requirePermission('agenda:write')] },
    async (req) => new PreventivaService(req.prisma!).agendar(id(req.params), AgendarPreventivaSchema.parse(req.body), req.user!),
  );
  app.post('/preventivas/:id/cancelar', gravar, async (req) =>
    new PreventivaService(req.prisma!).cancelar(id(req.params), req.user!),
  );
}
