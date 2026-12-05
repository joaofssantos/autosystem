import type { FastifyInstance } from 'fastify';
import { z } from 'zod';

import { authMiddleware, requirePermission, tenantMiddleware } from '../../middleware/tenant.middleware.js';
import { ClienteService } from './clientes.service.js';
import {
  AtualizarClienteBodySchema,
  CriarClienteBodySchema,
  ListarClientesQuerySchema,
} from './clientes.schema.js';

const IdParamsSchema = z.object({ id: z.string().uuid() });

export async function clientesRoutes(app: FastifyInstance) {
  app.get(
    '/clientes',
    { preHandler: [authMiddleware, tenantMiddleware, requirePermission('cliente:read')] },
    async (req) => {
      const query = ListarClientesQuerySchema.parse(req.query);
      const service = new ClienteService(req.prisma!);
      return service.listar(query, req.user!.id);
    },
  );

  app.get(
    '/clientes/:id',
    { preHandler: [authMiddleware, tenantMiddleware, requirePermission('cliente:read')] },
    async (req) => {
      const params = IdParamsSchema.parse(req.params);
      const service = new ClienteService(req.prisma!);
      return service.buscarPorId(params.id);
    },
  );

  app.get(
    '/clientes/:id/historico',
    { preHandler: [authMiddleware, tenantMiddleware, requirePermission('cliente:read')] },
    async (req) => {
      const params = IdParamsSchema.parse(req.params);
      const service = new ClienteService(req.prisma!);
      return service.historico(params.id);
    },
  );

  app.post(
    '/clientes',
    { preHandler: [authMiddleware, tenantMiddleware, requirePermission('cliente:write')] },
    async (req) => {
      const body = CriarClienteBodySchema.parse(req.body);
      const service = new ClienteService(req.prisma!);
      return service.criar(body, req.user!.id, req.user!.role);
    },
  );

  app.put(
    '/clientes/:id',
    { preHandler: [authMiddleware, tenantMiddleware, requirePermission('cliente:write')] },
    async (req) => {
      const params = IdParamsSchema.parse(req.params);
      const body = AtualizarClienteBodySchema.parse(req.body);
      const service = new ClienteService(req.prisma!);
      return service.atualizar(params.id, body, req.user!.id, req.user!.role);
    },
  );

  app.delete(
    '/clientes/:id',
    { preHandler: [authMiddleware, tenantMiddleware, requirePermission('cliente:delete')] },
    async (req) => {
      const params = IdParamsSchema.parse(req.params);
      const service = new ClienteService(req.prisma!);
      return service.deletar(params.id, req.user!.id);
    },
  );
}
