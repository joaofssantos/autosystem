import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';

import { authMiddleware, tenantMiddleware } from '../../middleware/tenant.middleware.js';
import { NotificacaoService } from './notificacoes.service.js';

const IdParamsSchema = z.object({ id: z.string().uuid() });

/**
 * As notificações são gravadas com `usuarios.id`; o token traz o id do login (clerkId).
 * Login sem linha em `usuarios` não tem notificações (o próprio id do login não casa com nenhuma).
 */
async function usuarioDoLogin(req: FastifyRequest) {
  const usuario = await req.prisma!.usuario.findUnique({ where: { clerkId: req.user!.id }, select: { id: true } });
  return usuario?.id ?? req.user!.id;
}

export async function notificacoesRoutes(app: FastifyInstance) {
  app.get('/notificacoes', { preHandler: [authMiddleware, tenantMiddleware] }, async (req) => {
    const service = new NotificacaoService(req.prisma!);
    return service.listar(await usuarioDoLogin(req));
  });

  app.post('/notificacoes/:id/ler', { preHandler: [authMiddleware, tenantMiddleware] }, async (req) => {
    const params = IdParamsSchema.parse(req.params);
    const service = new NotificacaoService(req.prisma!);
    return service.marcarLida(params.id, await usuarioDoLogin(req));
  });

  app.post('/notificacoes/ler-todas', { preHandler: [authMiddleware, tenantMiddleware] }, async (req) => {
    const service = new NotificacaoService(req.prisma!);
    return service.marcarTodasLidas(await usuarioDoLogin(req));
  });
}

