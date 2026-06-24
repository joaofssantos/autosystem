import type { FastifyInstance } from 'fastify';
import { z } from 'zod';

import { authMiddleware, requirePermission, tenantMiddleware } from '../../middleware/tenant.middleware.js';
import { ContratoService } from './contrato.service.js';

const OsParamsSchema = z.object({ osId: z.string().uuid() });

const SalvarTextoBodySchema = z.object({
  texto: z.string().min(1, 'Texto do contrato é obrigatório'),
});

const AssinarBodySchema = z.object({
  assinaturaBase64: z.string().min(1, 'Assinatura é obrigatória'),
});

export async function contratoRoutes(app: FastifyInstance) {
  app.get(
    '/os/:osId/contrato',
    { preHandler: [authMiddleware, tenantMiddleware, requirePermission('os:read')] },
    async (req) => {
      const params = OsParamsSchema.parse(req.params);
      const service = new ContratoService(req.prisma!, req.tenantSchema!);
      return service.buscar(params.osId);
    },
  );

  app.post(
    '/os/:osId/contrato/gerar',
    { preHandler: [authMiddleware, tenantMiddleware, requirePermission('os:read')] },
    async (req) => {
      const params = OsParamsSchema.parse(req.params);
      const service = new ContratoService(req.prisma!, req.tenantSchema!);
      return service.gerarTexto(params.osId);
    },
  );

  app.put(
    '/os/:osId/contrato',
    { preHandler: [authMiddleware, tenantMiddleware, requirePermission('os:write')] },
    async (req) => {
      const params = OsParamsSchema.parse(req.params);
      const body = SalvarTextoBodySchema.parse(req.body);
      const service = new ContratoService(req.prisma!, req.tenantSchema!);
      return service.salvarTexto(params.osId, body.texto, req.user!.id);
    },
  );

  app.post(
    '/os/:osId/contrato/assinar',
    { preHandler: [authMiddleware, tenantMiddleware, requirePermission('os:write')] },
    async (req) => {
      const params = OsParamsSchema.parse(req.params);
      const body = AssinarBodySchema.parse(req.body);
      const service = new ContratoService(req.prisma!, req.tenantSchema!);
      return service.assinar(params.osId, body.assinaturaBase64, req.user!.id);
    },
  );

  app.post(
    '/os/:osId/contrato/enviar-whatsapp',
    { preHandler: [authMiddleware, tenantMiddleware, requirePermission('os:write')] },
    async (req) => {
      const params = OsParamsSchema.parse(req.params);
      const service = new ContratoService(req.prisma!, req.tenantSchema!);
      return service.enviarWhatsapp(params.osId, req.user!.id);
    },
  );
}

