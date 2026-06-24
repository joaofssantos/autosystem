import type { FastifyInstance } from 'fastify';
import { z } from 'zod';

import { authMiddleware, requirePermission, tenantMiddleware } from '../../middleware/tenant.middleware.js';
import { FornecedorService } from './fornecedores.service.js';
import {
  AtualizarFornecedorBodySchema,
  CriarFornecedorBodySchema,
  ListarFornecedoresQuerySchema,
} from './fornecedores.schema.js';

const IdParamsSchema = z.object({ id: z.string().uuid() });

export async function fornecedoresRoutes(app: FastifyInstance) {
  app.get(
    '/fornecedores',
    { preHandler: [authMiddleware, tenantMiddleware, requirePermission('estoque:read')] },
    async (req) => {
      const query = ListarFornecedoresQuerySchema.parse(req.query);
      const service = new FornecedorService(req.prisma!);
      return service.listar(query);
    },
  );

  app.get(
    '/fornecedores/:id',
    { preHandler: [authMiddleware, tenantMiddleware, requirePermission('estoque:read')] },
    async (req) => {
      const params = IdParamsSchema.parse(req.params);
      const service = new FornecedorService(req.prisma!);
      return service.buscarPorId(params.id);
    },
  );

  app.post(
    '/fornecedores',
    { preHandler: [authMiddleware, tenantMiddleware, requirePermission('estoque:write')] },
    async (req) => {
      const body = CriarFornecedorBodySchema.parse(req.body);
      const service = new FornecedorService(req.prisma!);
      return service.criar(body, req.user!.id);
    },
  );

  app.put(
    '/fornecedores/:id',
    { preHandler: [authMiddleware, tenantMiddleware, requirePermission('estoque:write')] },
    async (req) => {
      const params = IdParamsSchema.parse(req.params);
      const body = AtualizarFornecedorBodySchema.parse(req.body);
      const service = new FornecedorService(req.prisma!);
      return service.atualizar(params.id, body, req.user!.id);
    },
  );

  app.delete(
    '/fornecedores/:id',
    { preHandler: [authMiddleware, tenantMiddleware, requirePermission('estoque:delete')] },
    async (req) => {
      const params = IdParamsSchema.parse(req.params);
      const service = new FornecedorService(req.prisma!);
      return service.deletar(params.id, req.user!.id);
    },
  );
}
