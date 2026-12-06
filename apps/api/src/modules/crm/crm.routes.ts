import type { FastifyInstance } from 'fastify';

import { authMiddleware, requirePermission, tenantMiddleware } from '../../middleware/tenant.middleware.js';
import { CrmService } from './crm.service.js';
import {
  AtualizarConfigBodySchema,
  EnviarMensagemBodySchema,
  ListarClientesQuerySchema,
  ListarInteracoesQuerySchema,
} from './crm.schema.js';

export async function crmRoutes(app: FastifyInstance) {
  app.get(
    '/crm/segmentos',
    { preHandler: [authMiddleware, tenantMiddleware, requirePermission('crm:read')] },
    async (req) => {
      const service = new CrmService(req.prisma!);
      return service.segmentos();
    },
  );

  app.get(
    '/crm/clientes',
    { preHandler: [authMiddleware, tenantMiddleware, requirePermission('crm:read')] },
    async (req) => {
      const query = ListarClientesQuerySchema.parse(req.query);
      const service = new CrmService(req.prisma!);
      return service.listarClientes({
        page: query.page,
        pageSize: query.pageSize,
        search: query.search,
        segmento: query.segmento,
      });
    },
  );

  app.post(
    '/crm/mensagem',
    { preHandler: [authMiddleware, tenantMiddleware, requirePermission('crm:write')] },
    async (req) => {
      const body = EnviarMensagemBodySchema.parse(req.body);
      const service = new CrmService(req.prisma!);
      return service.enviarMensagem({
        clienteIds: body.clienteIds,
        mensagem: body.mensagem,
        tipo: body.tipo,
        userId: req.user!.id,
        tenantSchema: req.tenantSchema!,
      });
    },
  );

  app.get(
    '/crm/interacoes',
    { preHandler: [authMiddleware, tenantMiddleware, requirePermission('crm:read')] },
    async (req) => {
      const query = ListarInteracoesQuerySchema.parse(req.query);
      const service = new CrmService(req.prisma!);
      return service.listarInteracoes({
        page: query.page,
        pageSize: query.pageSize,
        clienteId: query.clienteId,
        tipo: query.tipo,
        de: query.de,
        ate: query.ate,
      });
    },
  );

  app.get(
    '/crm/lembretes',
    { preHandler: [authMiddleware, tenantMiddleware, requirePermission('crm:read')] },
    async (req) => {
      const service = new CrmService(req.prisma!);
      return service.buscarConfig();
    },
  );

  app.put(
    '/crm/lembretes',
    { preHandler: [authMiddleware, tenantMiddleware, requirePermission('crm:write')] },
    async (req) => {
      const body = AtualizarConfigBodySchema.parse(req.body);
      const service = new CrmService(req.prisma!);
      return service.atualizarConfig(body, req.user!.id);
    },
  );
}

