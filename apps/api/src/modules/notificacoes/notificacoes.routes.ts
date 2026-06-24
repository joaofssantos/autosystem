import type { FastifyInstance } from 'fastify';
import { z } from 'zod';

import { authMiddleware, tenantMiddleware } from '../../middleware/tenant.middleware.js';
import { NotificacaoService } from './notificacoes.service.js';

const IdParamsSchema = z.object({ id: z.string().uuid() });

export async function notificacoesRoutes(app: FastifyInstance) {
  app.get('/notificacoes', { preHandler: [authMiddleware, tenantMiddleware] }, async (req) => {
    const service = new NotificacaoService(req.prisma!);
    return service.listar(req.user!.id);
  });

  app.post('/notificacoes/:id/ler', { preHandler: [authMiddleware, tenantMiddleware] }, async (req) => {
    const params = IdParamsSchema.parse(req.params);
    const service = new NotificacaoService(req.prisma!);
    return service.marcarLida(params.id, req.user!.id);
  });

  app.post('/notificacoes/ler-todas', { preHandler: [authMiddleware, tenantMiddleware] }, async (req) => {
    const service = new NotificacaoService(req.prisma!);
    return service.marcarTodasLidas(req.user!.id);
  });
}

