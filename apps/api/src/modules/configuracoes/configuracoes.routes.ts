import type { FastifyInstance } from 'fastify';
import type { Prisma } from '@prisma/client';

import { authMiddleware, requirePermission, tenantMiddleware } from '../../middleware/tenant.middleware.js';
import { ConfiguracaoService } from './configuracoes.service.js';
import { AtualizarConfiguracaoBodySchema, LogoBodySchema } from './configuracoes.schema.js';

export async function configuracoesRoutes(app: FastifyInstance) {
  app.get(
    '/configuracoes',
    { preHandler: [authMiddleware, tenantMiddleware, requirePermission('config:read')] },
    async (req) => {
      const service = new ConfiguracaoService(req.prisma!);
      return service.buscar();
    },
  );

  app.put(
    '/configuracoes',
    { preHandler: [authMiddleware, tenantMiddleware, requirePermission('config:write')] },
    async (req) => {
      const body = AtualizarConfiguracaoBodySchema.parse(req.body);
      const service = new ConfiguracaoService(req.prisma!);
      const { inicioApuracao, ...resto } = body;
      const data: Prisma.ConfiguracaoUpdateInput = {
        ...resto,
        endereco: body.endereco as Prisma.InputJsonValue | undefined,
        ...(inicioApuracao !== undefined ? { inicioApuracao: inicioApuracao === null ? null : new Date(`${inicioApuracao}T00:00:00.000Z`) } : {}),
      };
      return service.atualizar(data, req.user!.id);
    },
  );

  app.post(
    '/configuracoes/logo',
    { preHandler: [authMiddleware, tenantMiddleware, requirePermission('config:write')] },
    async (req) => {
      const body = LogoBodySchema.parse(req.body);
      const service = new ConfiguracaoService(req.prisma!);
      return service.gerarUrlLogo({ tenantSchema: req.tenantSchema!, fileName: body.fileName, contentType: body.contentType });
    },
  );

  app.get(
    '/configuracoes/testar-whatsapp',
    { preHandler: [authMiddleware, tenantMiddleware, requirePermission('config:read')] },
    async (req) => {
      const service = new ConfiguracaoService(req.prisma!);
      return service.testarWhatsapp();
    },
  );
}
