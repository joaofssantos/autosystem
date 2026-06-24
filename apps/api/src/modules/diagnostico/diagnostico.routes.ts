import type { FastifyInstance } from 'fastify';

import { authMiddleware, requirePermission, tenantMiddleware } from '../../middleware/tenant.middleware.js';
import { DiagnosticoService } from './diagnostico.service.js';
import { CriarDiagnosticoBodySchema, EnviarMensagemBodySchema, IdParamsSchema, OsParamsSchema } from './diagnostico.schema.js';

export async function diagnosticoRoutes(app: FastifyInstance) {
  app.get(
    '/os/:osId/diagnosticos',
    { preHandler: [authMiddleware, tenantMiddleware, requirePermission('diagnostico:use')] },
    async (req) => {
      const params = OsParamsSchema.parse(req.params);
      const service = new DiagnosticoService(req.prisma!);
      return service.listar(params.osId);
    },
  );

  app.post(
    '/os/:osId/diagnosticos',
    { preHandler: [authMiddleware, tenantMiddleware, requirePermission('diagnostico:use')] },
    async (req, reply) => {
      const params = OsParamsSchema.parse(req.params);
      const body = CriarDiagnosticoBodySchema.parse(req.body);
      const service = new DiagnosticoService(req.prisma!);
      const res = await service.criar(params.osId, body, req.user!.id);
      return reply.status(201).send(res);
    },
  );

  app.get(
    '/diagnosticos/:id',
    { preHandler: [authMiddleware, tenantMiddleware, requirePermission('diagnostico:use')] },
    async (req) => {
      const params = IdParamsSchema.parse(req.params);
      const service = new DiagnosticoService(req.prisma!);
      return service.buscarPorId(params.id);
    },
  );

  app.post(
    '/diagnosticos/:id/mensagem',
    { preHandler: [authMiddleware, tenantMiddleware, requirePermission('diagnostico:use')] },
    async (req, reply) => {
      const params = IdParamsSchema.parse(req.params);
      const body = EnviarMensagemBodySchema.parse(req.body);

      // Importante: vamos escrever diretamente no `reply.raw` (SSE).
      reply.hijack();

      const service = new DiagnosticoService(req.prisma!);
      await service.enviarMensagem(params.id, body.conteudo, body.fotos, reply);
    },
  );

  app.post(
    '/diagnosticos/:id/concluir',
    { preHandler: [authMiddleware, tenantMiddleware, requirePermission('diagnostico:use')] },
    async (req) => {
      const params = IdParamsSchema.parse(req.params);
      const service = new DiagnosticoService(req.prisma!);
      return service.concluir(params.id, req.user!.id);
    },
  );

  app.post(
    '/diagnosticos/:id/reabrir',
    { preHandler: [authMiddleware, tenantMiddleware, requirePermission('diagnostico:use')] },
    async (req) => {
      const params = IdParamsSchema.parse(req.params);
      const service = new DiagnosticoService(req.prisma!);
      return service.reabrir(params.id, req.user!.id);
    },
  );
}

