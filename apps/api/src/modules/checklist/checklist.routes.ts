import type { FastifyInstance } from 'fastify';
import { z } from 'zod';

import { authMiddleware, requirePermission, tenantMiddleware } from '../../middleware/tenant.middleware.js';
import { resolveSchemaFromHost } from '../../lib/tenant-host.js';
import { getPrismaClient } from '../../lib/prisma-tenant.js';
import { NotFoundError } from '../../lib/errors.js';
import { ChecklistService } from './checklist.service.js';
import {
  AprovarDviBodySchema,
  AssinarBodySchema,
  AtualizarTemplateBodySchema,
  AtualizarTemplateItemBodySchema,
  CriarTemplateBodySchema,
  CriarTemplateItemBodySchema,
  IniciarChecklistBodySchema,
  ListarTemplatesQuerySchema,
  SalvarRespostasBodySchema,
  UploadUrlBodySchema,
} from './checklist.schema.js';

const IdParamsSchema = z.object({ id: z.string().uuid() });
const TemplateItemParamsSchema = z.object({ id: z.string().uuid(), itemId: z.string().uuid() });
const OsChecklistParamsSchema = z.object({ osId: z.string().uuid() });
const OsChecklistIdParamsSchema = z.object({ osId: z.string().uuid(), id: z.string().uuid() });
const DviParamsSchema = z.object({ token: z.string().uuid() });

export async function checklistRoutes(app: FastifyInstance) {
  // Templates
  app.get(
    '/checklist/templates',
    { preHandler: [authMiddleware, tenantMiddleware, requirePermission('checklist:read')] },
    async (req) => {
      const query = ListarTemplatesQuerySchema.parse(req.query);
      const service = new ChecklistService(req.prisma!);
      return service.listarTemplates(query);
    },
  );

  app.post(
    '/checklist/templates',
    { preHandler: [authMiddleware, tenantMiddleware, requirePermission('checklist:write')] },
    async (req) => {
      const body = CriarTemplateBodySchema.parse(req.body);
      const service = new ChecklistService(req.prisma!);
      return service.criarTemplate(body, req.user!.id);
    },
  );

  app.get(
    '/checklist/templates/:id',
    { preHandler: [authMiddleware, tenantMiddleware, requirePermission('checklist:read')] },
    async (req) => {
      const params = IdParamsSchema.parse(req.params);
      const service = new ChecklistService(req.prisma!);
      return service.buscarTemplate(params.id);
    },
  );

  app.put(
    '/checklist/templates/:id',
    { preHandler: [authMiddleware, tenantMiddleware, requirePermission('checklist:write')] },
    async (req) => {
      const params = IdParamsSchema.parse(req.params);
      const body = AtualizarTemplateBodySchema.parse(req.body);
      const service = new ChecklistService(req.prisma!);
      return service.atualizarTemplate(params.id, body, req.user!.id);
    },
  );

  app.delete(
    '/checklist/templates/:id',
    { preHandler: [authMiddleware, tenantMiddleware, requirePermission('checklist:write')] },
    async (req) => {
      const params = IdParamsSchema.parse(req.params);
      const service = new ChecklistService(req.prisma!);
      return service.inativarTemplate(params.id);
    },
  );

  app.post(
    '/checklist/templates/:id/itens',
    { preHandler: [authMiddleware, tenantMiddleware, requirePermission('checklist:write')] },
    async (req) => {
      const params = IdParamsSchema.parse(req.params);
      const body = CriarTemplateItemBodySchema.parse(req.body);
      const service = new ChecklistService(req.prisma!);
      return service.adicionarItem(params.id, body);
    },
  );

  app.put(
    '/checklist/templates/:id/itens/:itemId',
    { preHandler: [authMiddleware, tenantMiddleware, requirePermission('checklist:write')] },
    async (req) => {
      const params = TemplateItemParamsSchema.parse(req.params);
      const body = AtualizarTemplateItemBodySchema.parse(req.body);
      const service = new ChecklistService(req.prisma!);
      return service.atualizarItem(params.id, params.itemId, body);
    },
  );

  app.delete(
    '/checklist/templates/:id/itens/:itemId',
    { preHandler: [authMiddleware, tenantMiddleware, requirePermission('checklist:write')] },
    async (req) => {
      const params = TemplateItemParamsSchema.parse(req.params);
      const service = new ChecklistService(req.prisma!);
      return service.removerItem(params.id, params.itemId);
    },
  );

  // Upload URL
  app.post(
    '/checklist/upload-url',
    { preHandler: [authMiddleware, tenantMiddleware, requirePermission('checklist:write')] },
    async (req) => {
      const body = UploadUrlBodySchema.parse(req.body);
      const service = new ChecklistService(req.prisma!);
      return service.gerarUploadUrl(body);
    },
  );

  // Checklist por OS
  app.get(
    '/os/:osId/checklist',
    { preHandler: [authMiddleware, tenantMiddleware, requirePermission('checklist:read')] },
    async (req) => {
      const params = OsChecklistParamsSchema.parse(req.params);
      const service = new ChecklistService(req.prisma!);
      return service.buscarChecklist(params.osId);
    },
  );

  app.post(
    '/os/:osId/checklist',
    { preHandler: [authMiddleware, tenantMiddleware, requirePermission('checklist:write')] },
    async (req) => {
      const params = OsChecklistParamsSchema.parse(req.params);
      const body = IniciarChecklistBodySchema.parse(req.body);
      const service = new ChecklistService(req.prisma!);
      return service.iniciarChecklist(params.osId, body, req.user!.id);
    },
  );

  app.put(
    '/os/:osId/checklist/:id',
    { preHandler: [authMiddleware, tenantMiddleware, requirePermission('checklist:write')] },
    async (req) => {
      const params = OsChecklistIdParamsSchema.parse(req.params);
      const body = SalvarRespostasBodySchema.parse(req.body);
      const service = new ChecklistService(req.prisma!);
      return service.salvarRespostas(params.id, body);
    },
  );

  app.post(
    '/os/:osId/checklist/:id/concluir',
    { preHandler: [authMiddleware, tenantMiddleware, requirePermission('checklist:write')] },
    async (req) => {
      const params = OsChecklistIdParamsSchema.parse(req.params);
      const service = new ChecklistService(req.prisma!);
      return service.concluirChecklist(params.id, req.user!.id);
    },
  );

  app.post(
    '/os/:osId/checklist/:id/assinar',
    { preHandler: [authMiddleware, tenantMiddleware, requirePermission('checklist:write')] },
    async (req) => {
      const params = OsChecklistIdParamsSchema.parse(req.params);
      const body = AssinarBodySchema.parse(req.body);
      const service = new ChecklistService(req.prisma!);
      return service.salvarAssinatura(params.id, body.assinaturaBase64);
    },
  );

  app.post(
    '/os/:osId/checklist/:id/dvi-token',
    { preHandler: [authMiddleware, tenantMiddleware, requirePermission('checklist:read')] },
    async (req) => {
      const params = OsChecklistIdParamsSchema.parse(req.params);
      const service = new ChecklistService(req.prisma!);
      return service.gerarDviToken(params.id);
    },
  );
}

export async function dviPublicRoutes(app: FastifyInstance) {
  app.get('/dvi/:token', async (req) => {
    const params = DviParamsSchema.parse(req.params);
    const schema = resolveSchemaFromHost(req.headers.host ?? req.hostname);
    if (!schema) throw new NotFoundError('Token não encontrado');
    const service = new ChecklistService(getPrismaClient(schema));
    return service.buscarDviPublico(params.token);
  });

  app.post('/dvi/:token/aprovar', async (req) => {
    const params = DviParamsSchema.parse(req.params);
    const body = AprovarDviBodySchema.parse(req.body);
    const schema = resolveSchemaFromHost(req.headers.host ?? req.hostname);
    if (!schema) throw new NotFoundError('Token não encontrado');
    const service = new ChecklistService(getPrismaClient(schema));
    return service.aprovarDvi(params.token, body);
  });
}
