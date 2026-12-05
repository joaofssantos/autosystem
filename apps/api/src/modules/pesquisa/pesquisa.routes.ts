import type { FastifyInstance } from 'fastify';

import { authMiddleware, requirePermission, tenantMiddleware } from '../../middleware/tenant.middleware.js';
import { PesquisaService } from './pesquisa.service.js';
import {
  ConsultarFipeQuerySchema,
  ConsultarPlacaBodySchema,
  FichaTecnicaParamsSchema,
  FichaTecnicaQuerySchema,
  JobParamsSchema,
  ListarAnosQuerySchema,
  ListarMarcasQuerySchema,
  ListarModelosQuerySchema,
  PartNumberQuerySchema,
} from './pesquisa.schema.js';

export async function pesquisaRoutes(app: FastifyInstance) {
  app.post(
    '/pesquisa/placa',
    { preHandler: [authMiddleware, tenantMiddleware, requirePermission('pesquisa:read')] },
    async (req, reply) => {
      const body = ConsultarPlacaBodySchema.parse(req.body);
      const service = new PesquisaService(req.prisma!);
      const res = await service.consultarPlaca({
        placa: body.placa,
        veiculoId: body.veiculoId,
        tenantSchema: req.tenantSchema!,
        userId: req.user!.id,
      });
      return reply.status(202).send(res);
    },
  );

  app.get(
    '/pesquisa/placa/:jobId/status',
    { preHandler: [authMiddleware, tenantMiddleware, requirePermission('pesquisa:read')] },
    async (req) => {
      const params = JobParamsSchema.parse(req.params);
      const service = new PesquisaService(req.prisma!);
      return service.statusJob(params.jobId, req.tenantSchema!);
    },
  );

  app.get(
    '/pesquisa/fipe',
    { preHandler: [authMiddleware, tenantMiddleware, requirePermission('pesquisa:read')] },
    async (req) => {
      const query = ConsultarFipeQuerySchema.parse(req.query);
      const service = new PesquisaService(req.prisma!);
      return service.consultarFipe(query);
    },
  );

  app.get(
    '/pesquisa/fipe/marcas',
    { preHandler: [authMiddleware, tenantMiddleware, requirePermission('pesquisa:read')] },
    async (req) => {
      const query = ListarMarcasQuerySchema.parse(req.query);
      const service = new PesquisaService(req.prisma!);
      return service.listarMarcas(query.tipo);
    },
  );

  app.get(
    '/pesquisa/fipe/modelos',
    { preHandler: [authMiddleware, tenantMiddleware, requirePermission('pesquisa:read')] },
    async (req) => {
      const query = ListarModelosQuerySchema.parse(req.query);
      const service = new PesquisaService(req.prisma!);
      return service.listarModelos(query.tipo, query.marcaId);
    },
  );

  app.get(
    '/pesquisa/fipe/anos',
    { preHandler: [authMiddleware, tenantMiddleware, requirePermission('pesquisa:read')] },
    async (req) => {
      const query = ListarAnosQuerySchema.parse(req.query);
      const service = new PesquisaService(req.prisma!);
      return service.listarAnos(query.tipo, query.marcaId, query.modeloId);
    },
  );

  app.get(
    '/pesquisa/ficha/mock/focus-2011',
    { preHandler: [authMiddleware, tenantMiddleware] },
    async (req) => {
      const { mockFichaTecnicaFordFocus2011 } = await import('../../mocks/ficha-tecnica-focus-2011.js');
      return { data: mockFichaTecnicaFordFocus2011 };
    },
  );

  app.get(
    '/pesquisa/ficha/:veiculoId',
    { preHandler: [authMiddleware, tenantMiddleware, requirePermission('pesquisa:read')] },
    async (req) => {
      const params = FichaTecnicaParamsSchema.parse(req.params);
      const query = FichaTecnicaQuerySchema.parse(req.query);
      const service = new PesquisaService(req.prisma!);
      return service.fichaTecnica(params.veiculoId, query.forcar ?? false);
    },
  );

  app.get(
    '/pesquisa/revisao/:veiculoId',
    { preHandler: [authMiddleware, tenantMiddleware, requirePermission('pesquisa:read')] },
    async (req) => {
      const params = FichaTecnicaParamsSchema.parse(req.params);
      const service = new PesquisaService(req.prisma!);
      return service.planoRevisao(params.veiculoId);
    },
  );

  app.get(
    '/pesquisa/torque/:veiculoId',
    { preHandler: [authMiddleware, tenantMiddleware, requirePermission('pesquisa:read')] },
    async (req) => {
      const params = FichaTecnicaParamsSchema.parse(req.params);
      const service = new PesquisaService(req.prisma!);
      return service.torqueApertos(params.veiculoId);
    },
  );

  app.get(
    '/pesquisa/partnumber',
    { preHandler: [authMiddleware, tenantMiddleware, requirePermission('pesquisa:read')] },
    async (req) => {
      const query = PartNumberQuerySchema.parse(req.query);
      const service = new PesquisaService(req.prisma!);
      return service.buscarPartNumber(query);
    },
  );
}
