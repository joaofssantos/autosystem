import type { FastifyInstance } from 'fastify';
import { z } from 'zod';

import { authMiddleware, requirePermission, tenantMiddleware } from '../../middleware/tenant.middleware.js';
import { FuncionarioService } from './funcionarios.service.js';
import {
  AtualizarFuncionarioBodySchema,
  ComissoesQuerySchema,
  CriarFuncionarioBodySchema,
  ListarFuncionariosQuerySchema,
} from './funcionarios.schema.js';

const IdParamsSchema = z.object({ id: z.string().uuid() });

export async function funcionariosRoutes(app: FastifyInstance) {
  app.get(
    '/funcionarios',
    { preHandler: [authMiddleware, tenantMiddleware, requirePermission('funcionario:read')] },
    async (req) => {
      const query = ListarFuncionariosQuerySchema.parse(req.query);
      const service = new FuncionarioService(req.prisma!);
      return service.listar(query);
    },
  );

  app.get(
    '/funcionarios/:id',
    { preHandler: [authMiddleware, tenantMiddleware, requirePermission('funcionario:read')] },
    async (req) => {
      const params = IdParamsSchema.parse(req.params);
      const service = new FuncionarioService(req.prisma!);
      return service.buscarPorId(params.id);
    },
  );

  app.get(
    '/funcionarios/:id/comissoes',
    { preHandler: [authMiddleware, tenantMiddleware, requirePermission('funcionario:read')] },
    async (req) => {
      const params = IdParamsSchema.parse(req.params);
      const query = ComissoesQuerySchema.parse(req.query);
      const service = new FuncionarioService(req.prisma!);
      return service.comissoes(params.id, query.mes);
    },
  );

  app.post(
    '/funcionarios',
    { preHandler: [authMiddleware, tenantMiddleware, requirePermission('funcionario:write')] },
    async (req) => {
      const body = CriarFuncionarioBodySchema.parse(req.body);
      const service = new FuncionarioService(req.prisma!);
      return service.criar(body, req.user!.id);
    },
  );

  app.put(
    '/funcionarios/:id',
    { preHandler: [authMiddleware, tenantMiddleware, requirePermission('funcionario:write')] },
    async (req) => {
      const params = IdParamsSchema.parse(req.params);
      const body = AtualizarFuncionarioBodySchema.parse(req.body);
      const service = new FuncionarioService(req.prisma!);
      return service.atualizar(params.id, body, req.user!.id);
    },
  );

  app.delete(
    '/funcionarios/:id',
    { preHandler: [authMiddleware, tenantMiddleware, requirePermission('funcionario:delete')] },
    async (req) => {
      const params = IdParamsSchema.parse(req.params);
      const service = new FuncionarioService(req.prisma!);
      return service.deletar(params.id, req.user!.id);
    },
  );
}
