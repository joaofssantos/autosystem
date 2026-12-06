import type { FastifyInstance } from 'fastify';
import { z } from 'zod';

import { AtualizarTipoOsBodySchema, ListarTiposOsQuerySchema, TipoOsBodySchema } from '@oficina/shared';

import { authMiddleware, requirePermission, tenantMiddleware } from '../../middleware/tenant.middleware.js';
import { TipoOsService } from './tipos-os.service.js';

const IdParamsSchema = z.object({ id: z.string().uuid() });

// W3-B: Configurações → Tipos de OS. Ler: config:read; criar/editar/inativar/excluir: config:write.
// `/tipos-os/opcoes` (os:read) alimenta o seletor da OS para recepção/mecânico: só ativos, só id e nome.
export async function tiposOsRoutes(app: FastifyInstance) {
  app.get('/tipos-os', { preHandler: [authMiddleware, tenantMiddleware, requirePermission('config:read')] }, async (req) =>
    new TipoOsService(req.prisma!).listar(ListarTiposOsQuerySchema.parse(req.query)),
  );

  app.get('/tipos-os/opcoes', { preHandler: [authMiddleware, tenantMiddleware, requirePermission('os:read')] }, async (req) =>
    new TipoOsService(req.prisma!).opcoes(),
  );

  app.post('/tipos-os', { preHandler: [authMiddleware, tenantMiddleware, requirePermission('config:write')] }, async (req) =>
    new TipoOsService(req.prisma!).criar(TipoOsBodySchema.parse(req.body), req.user!.id),
  );

  app.put('/tipos-os/:id', { preHandler: [authMiddleware, tenantMiddleware, requirePermission('config:write')] }, async (req) =>
    new TipoOsService(req.prisma!).atualizar(IdParamsSchema.parse(req.params).id, AtualizarTipoOsBodySchema.parse(req.body), req.user!.id),
  );

  app.delete('/tipos-os/:id', { preHandler: [authMiddleware, tenantMiddleware, requirePermission('config:write')] }, async (req) =>
    new TipoOsService(req.prisma!).deletar(IdParamsSchema.parse(req.params).id, req.user!.id),
  );
}
