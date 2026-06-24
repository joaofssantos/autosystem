import type { FastifyInstance } from 'fastify';
import { z } from 'zod';

import { authMiddleware, requirePermission, tenantMiddleware } from '../../middleware/tenant.middleware.js';
import { PatioService } from './patio.service.js';
import {
  AtualizarVagaBodySchema,
  CriarAlocacaoBodySchema,
  CriarVagaBodySchema,
  ListarAlocacoesQuerySchema,
  ListarVagasQuerySchema,
} from './patio.schema.js';

const IdParamsSchema = z.object({ id: z.string().uuid() });

export async function patioRoutes(app: FastifyInstance) {
  app.get(
    '/patio/status',
    { preHandler: [authMiddleware, tenantMiddleware, requirePermission('patio:read')] },
    async (req) => {
      const service = new PatioService(req.prisma!);
      return service.statusPatio();
    },
  );

  app.get(
    '/patio/vagas',
    { preHandler: [authMiddleware, tenantMiddleware, requirePermission('patio:read')] },
    async (req) => {
      const query = ListarVagasQuerySchema.parse(req.query);
      const service = new PatioService(req.prisma!);
      return service.listarVagas(query);
    },
  );

  app.post(
    '/patio/vagas',
    { preHandler: [authMiddleware, tenantMiddleware, requirePermission('patio:write')] },
    async (req) => {
      const body = CriarVagaBodySchema.parse(req.body);
      const service = new PatioService(req.prisma!);
      return service.criarVaga(body, req.user!.id);
    },
  );

  app.get(
    '/patio/vagas/:id',
    { preHandler: [authMiddleware, tenantMiddleware, requirePermission('patio:read')] },
    async (req) => {
      const params = IdParamsSchema.parse(req.params);
      const service = new PatioService(req.prisma!);
      const vaga = await req.prisma!.vaga.findFirst({
        where: { id: params.id, deletedAt: null },
      });
      if (!vaga) return { error: { code: 'NOT_FOUND', message: 'Vaga não encontrada' } };

      const historico = await service.listarAlocacoes({ page: 1, pageSize: 20, vagaId: params.id });
      return { data: { vaga, historico } };
    },
  );

  app.put(
    '/patio/vagas/:id',
    { preHandler: [authMiddleware, tenantMiddleware, requirePermission('patio:write')] },
    async (req) => {
      const params = IdParamsSchema.parse(req.params);
      const body = AtualizarVagaBodySchema.parse(req.body);
      const service = new PatioService(req.prisma!);
      return service.atualizarVaga(params.id, body, req.user!.id);
    },
  );

  app.delete(
    '/patio/vagas/:id',
    { preHandler: [authMiddleware, tenantMiddleware, requirePermission('patio:write')] },
    async (req) => {
      const params = IdParamsSchema.parse(req.params);
      const service = new PatioService(req.prisma!);
      return service.deletarVaga(params.id, req.user!.id);
    },
  );

  app.post(
    '/patio/vagas/:id/manutencao',
    { preHandler: [authMiddleware, tenantMiddleware, requirePermission('patio:write')] },
    async (req) => {
      const params = IdParamsSchema.parse(req.params);
      const service = new PatioService(req.prisma!);
      return service.toggleManutencao(params.id, req.user!.id);
    },
  );

  app.get(
    '/patio/alocacoes',
    { preHandler: [authMiddleware, tenantMiddleware, requirePermission('patio:read')] },
    async (req) => {
      const query = ListarAlocacoesQuerySchema.parse(req.query);
      const service = new PatioService(req.prisma!);
      return service.listarAlocacoes(query);
    },
  );

  app.post(
    '/patio/alocacoes',
    { preHandler: [authMiddleware, tenantMiddleware, requirePermission('patio:write')] },
    async (req) => {
      const body = CriarAlocacaoBodySchema.parse(req.body);
      const service = new PatioService(req.prisma!);
      return service.criarAlocacao(body);
    },
  );

  app.put(
    '/patio/alocacoes/:id/encerrar',
    { preHandler: [authMiddleware, tenantMiddleware, requirePermission('patio:write')] },
    async (req) => {
      const params = IdParamsSchema.parse(req.params);
      const service = new PatioService(req.prisma!);
      return service.encerrarAlocacao(params.id);
    },
  );
}

