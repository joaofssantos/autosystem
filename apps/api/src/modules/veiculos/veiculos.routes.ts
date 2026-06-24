import type { FastifyInstance } from 'fastify';
import { z } from 'zod';

import { authMiddleware, requirePermission, tenantMiddleware } from '../../middleware/tenant.middleware.js';
import { VeiculoService } from './veiculos.service.js';
import { veiculoPesquisaQueue } from './veiculos.queue.js';
import {
  AtualizarVeiculoBodySchema,
  CriarVeiculoBodySchema,
  ListarVeiculosQuerySchema,
} from './veiculos.schema.js';

const IdParamsSchema = z.object({ id: z.string().uuid() });

export async function veiculosRoutes(app: FastifyInstance) {
  app.get(
    '/veiculos',
    { preHandler: [authMiddleware, tenantMiddleware, requirePermission('veiculo:read')] },
    async (req) => {
      const query = ListarVeiculosQuerySchema.parse(req.query);
      const service = new VeiculoService(req.prisma!);
      return service.listar(query);
    },
  );

  app.get(
    '/veiculos/:id',
    { preHandler: [authMiddleware, tenantMiddleware, requirePermission('veiculo:read')] },
    async (req) => {
      const params = IdParamsSchema.parse(req.params);
      const service = new VeiculoService(req.prisma!);
      return service.buscarPorId(params.id);
    },
  );

  app.post(
    '/veiculos',
    { preHandler: [authMiddleware, tenantMiddleware, requirePermission('veiculo:write')] },
    async (req) => {
      const body = CriarVeiculoBodySchema.parse(req.body);
      const service = new VeiculoService(req.prisma!);
      return service.criar(body, req.user!.id);
    },
  );

  app.post(
    '/veiculos/:id/pesquisar',
    { preHandler: [authMiddleware, tenantMiddleware, requirePermission('veiculo:write')] },
    async (req, reply) => {
      const params = IdParamsSchema.parse(req.params);
      const veiculo = await req.prisma!.veiculo.findFirst({
        where: { id: params.id, deletedAt: null },
        select: { id: true, placa: true },
      });
      if (!veiculo) {
        return reply.status(404).send({ error: { code: 'NOT_FOUND', message: 'Veículo não encontrado' } });
      }

      const job = await veiculoPesquisaQueue.add('consultar-placa', {
        tenantSchema: req.tenantSchema!,
        veiculoId: veiculo.id,
        placa: veiculo.placa,
        requestedBy: req.user!.id,
      });

      return reply.status(202).send({ data: { jobId: String(job.id) }, message: 'Pesquisa enfileirada' });
    },
  );

  app.put(
    '/veiculos/:id',
    { preHandler: [authMiddleware, tenantMiddleware, requirePermission('veiculo:write')] },
    async (req) => {
      const params = IdParamsSchema.parse(req.params);
      const body = AtualizarVeiculoBodySchema.parse(req.body);
      const service = new VeiculoService(req.prisma!);
      return service.atualizar(params.id, body, req.user!.id);
    },
  );

  app.delete(
    '/veiculos/:id',
    { preHandler: [authMiddleware, tenantMiddleware, requirePermission('veiculo:write')] },
    async (req) => {
      const params = IdParamsSchema.parse(req.params);
      const service = new VeiculoService(req.prisma!);
      return service.deletar(params.id, req.user!.id);
    },
  );
}
