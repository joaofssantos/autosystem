import type { FastifyInstance } from 'fastify';
import type { Prisma } from '@prisma/client';

import { hasPermission } from '@oficina/shared';

import { ForbiddenError } from '../../lib/errors.js';
import { authMiddleware, requirePermission, tenantMiddleware } from '../../middleware/tenant.middleware.js';
import { ConfiguracaoService, mascararSegredos } from './configuracoes.service.js';
import { AtualizarConfiguracaoBodySchema, LogoBodySchema } from './configuracoes.schema.js';

const CAMPOS_INDICADORES: ReadonlySet<string> = new Set(['inicioApuracao', 'metaLucroEquipe', 'aliquotaServicos', 'aliquotaPecas']);

const podeVerSegredos = (role: Parameters<typeof hasPermission>[0]) => hasPermission(role, 'config:segredos');

export async function configuracoesRoutes(app: FastifyInstance) {
  app.get(
    '/configuracoes',
    { preHandler: [authMiddleware, tenantMiddleware, requirePermission('config:read')] },
    async (req) => {
      const service = new ConfiguracaoService(req.prisma!);
      const r = await service.buscar();
      return podeVerSegredos(req.user!.role) ? r : { ...r, data: mascararSegredos(r.data) };
    },
  );

  app.put(
    '/configuracoes',
    { preHandler: [authMiddleware, tenantMiddleware, requirePermission('config:indicadores')] },
    async (req) => {
      const body = AtualizarConfiguracaoBodySchema.parse(req.body);
      // Gerente só altera meta de lucro, início da apuração e alíquotas do DRE; o restante continua exclusivo do dono.
      if (!hasPermission(req.user!.role, 'config:write')) {
        const fora = Object.keys(body).filter((k) => !CAMPOS_INDICADORES.has(k));
        if (fora.length) throw new ForbiddenError('Sem permissão para esta ação');
      }
      const service = new ConfiguracaoService(req.prisma!);
      const { inicioApuracao, ...resto } = body;
      const data: Prisma.ConfiguracaoUpdateInput = {
        ...resto,
        endereco: body.endereco as Prisma.InputJsonValue | undefined,
        ...(inicioApuracao !== undefined ? { inicioApuracao: inicioApuracao === null ? null : new Date(`${inicioApuracao}T00:00:00.000Z`) } : {}),
      };
      const r = await service.atualizar(data, req.user!.id);
      return podeVerSegredos(req.user!.role) ? r : { ...r, data: mascararSegredos(r.data) };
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
