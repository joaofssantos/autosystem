import type { FastifyInstance } from 'fastify';
import { z } from 'zod';

import { authMiddleware, requirePermission, tenantMiddleware } from '../../middleware/tenant.middleware.js';
import { ServicosService } from './servicos.service.js';
import {
  AtualizarServicoBodySchema,
  AtualizarTemparioBodySchema,
  CriarServicoBodySchema,
  CriarTemparioBodySchema,
  ListarServicosQuerySchema,
  ListarTemparioQuerySchema,
  ResolverTemparioQueryInputSchema,
} from './servicos.schema.js';

const IdParamsSchema = z.object({ id: z.string().uuid() });

export async function servicosRoutes(app: FastifyInstance) {
  app.get(
    '/servicos',
    { preHandler: [authMiddleware, tenantMiddleware, requirePermission('servicos:read')] },
    async (req) => {
      const query = ListarServicosQuerySchema.parse(req.query);
      const service = new ServicosService(req.prisma!);
      return service.listar(query);
    },
  );

  app.post(
    '/servicos',
    { preHandler: [authMiddleware, tenantMiddleware, requirePermission('servicos:write')] },
    async (req) => {
      const body = CriarServicoBodySchema.parse(req.body);
      const service = new ServicosService(req.prisma!);
      return service.criar(body, req.user!.id);
    },
  );

  app.get(
    '/servicos/:id',
    { preHandler: [authMiddleware, tenantMiddleware, requirePermission('servicos:read')] },
    async (req) => {
      const params = IdParamsSchema.parse(req.params);
      const service = new ServicosService(req.prisma!);
      return service.buscarPorId(params.id);
    },
  );

  app.put(
    '/servicos/:id',
    { preHandler: [authMiddleware, tenantMiddleware, requirePermission('servicos:write')] },
    async (req) => {
      const params = IdParamsSchema.parse(req.params);
      const body = AtualizarServicoBodySchema.parse(req.body);
      const service = new ServicosService(req.prisma!);
      return service.atualizar(params.id, body, req.user!.id);
    },
  );

  app.delete(
    '/servicos/:id',
    { preHandler: [authMiddleware, tenantMiddleware, requirePermission('servicos:delete')] },
    async (req) => {
      const params = IdParamsSchema.parse(req.params);
      const service = new ServicosService(req.prisma!);
      return service.inativar(params.id);
    },
  );

  app.get(
    '/servicos/tempario',
    { preHandler: [authMiddleware, tenantMiddleware, requirePermission('servicos:read')] },
    async (req) => {
      const query = ListarTemparioQuerySchema.parse(req.query);
      const service = new ServicosService(req.prisma!);
      return service.listarTempario(query);
    },
  );

  app.post(
    '/servicos/tempario',
    { preHandler: [authMiddleware, tenantMiddleware, requirePermission('servicos:write')] },
    async (req) => {
      const body = CriarTemparioBodySchema.parse(req.body);
      const service = new ServicosService(req.prisma!);
      return service.criarTempario(body);
    },
  );

  app.put(
    '/servicos/tempario/:id',
    { preHandler: [authMiddleware, tenantMiddleware, requirePermission('servicos:write')] },
    async (req) => {
      const params = IdParamsSchema.parse(req.params);
      const body = AtualizarTemparioBodySchema.parse(req.body);
      const service = new ServicosService(req.prisma!);
      return service.atualizarTempario(params.id, body);
    },
  );

  app.delete(
    '/servicos/tempario/:id',
    { preHandler: [authMiddleware, tenantMiddleware, requirePermission('servicos:write')] },
    async (req) => {
      const params = IdParamsSchema.parse(req.params);
      const service = new ServicosService(req.prisma!);
      return service.deletarTempario(params.id);
    },
  );

  app.get(
    '/servicos/tempario/resolver',
    { preHandler: [authMiddleware, tenantMiddleware, requirePermission('servicos:read')] },
    async (req) => {
      const query = ResolverTemparioQueryInputSchema.parse(req.query);
      const service = new ServicosService(req.prisma!);
      return { data: await service.resolverTempario(query) };
    },
  );
}

