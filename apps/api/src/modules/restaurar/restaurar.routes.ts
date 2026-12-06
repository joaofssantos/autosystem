import type { FastifyInstance } from 'fastify';
import { z } from 'zod';

import { PaginationSchema } from '@oficina/shared';

import { authMiddleware, requirePermission, tenantMiddleware } from '../../middleware/tenant.middleware.js';
import { RestaurarService, type RecursoRestauravel } from './restaurar.service.js';

const IdParams = z.object({ id: z.string().uuid() });

/** `GET /<coleção>/excluidos` e `POST /<coleção>/:id/restaurar` — só o dono (`registro:restaurar`). */
const ROTAS: Array<[RecursoRestauravel, string]> = [
  ['clientes', '/clientes'],
  ['veiculos', '/veiculos'],
  ['produtos', '/estoque/produtos'],
  ['servicos', '/servicos'],
  ['funcionarios', '/funcionarios'],
];

export async function restaurarRoutes(app: FastifyInstance) {
  const pre = { preHandler: [authMiddleware, tenantMiddleware, requirePermission('registro:restaurar')] };
  for (const [recurso, base] of ROTAS) {
    app.get(`${base}/excluidos`, pre, async (req) =>
      new RestaurarService(req.prisma!).listarExcluidos(recurso, PaginationSchema.parse(req.query)),
    );
    app.post(`${base}/:id/restaurar`, pre, async (req) =>
      new RestaurarService(req.prisma!).restaurar(recurso, IdParams.parse(req.params).id, req.user!.id),
    );
  }
}
