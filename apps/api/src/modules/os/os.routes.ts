import type { FastifyInstance } from 'fastify';
import { z } from 'zod';

import { AprovacaoItemSchema } from '@oficina/shared';

import { authMiddleware, requirePermission, tenantMiddleware } from '../../middleware/tenant.middleware.js';
import { OsService } from './os.service.js';
import { invalidateDashboardCache } from '../dashboard/dashboard.cache.js';
import { invalidateRelatorioCache } from '../relatorios/relatorios.cache.js';
import {
  AdicionarItemBodySchema,
  AlocarVagaBodySchema,
  AtualizarGrupoBodySchema,
  AtualizarItemBodySchema,
  AtualizarOsBodySchema,
  CriarOsBodySchema,
  GrupoBodySchema,
  InformarCustoItemBodySchema,
  ListarOsQuerySchema,
  TransitarStatusBodySchema,
} from './os.schema.js';

const IdParamsSchema = z.object({ id: z.string().uuid() });
const GrupoParamsSchema = z.object({ id: z.string().uuid(), grupoId: z.string().uuid() });
const ItemParamsSchema = z.object({ id: z.string().uuid(), itemId: z.string().uuid() });
const NumeroParamsSchema = z.object({ numero: z.string().min(1) });

export async function osRoutes(app: FastifyInstance) {
  app.get('/os', { preHandler: [authMiddleware, tenantMiddleware, requirePermission('os:read')] }, async (req) => {
    const query = ListarOsQuerySchema.parse(req.query);
    const service = new OsService(req.prisma!);
    return service.listar(query);
  });

  app.post('/os', { preHandler: [authMiddleware, tenantMiddleware, requirePermission('os:write')] }, async (req) => {
    const body = CriarOsBodySchema.parse(req.body);
    const service = new OsService(req.prisma!);
    return service.criar(body, req.user!.id);
  });

  app.get('/os/:id', { preHandler: [authMiddleware, tenantMiddleware, requirePermission('os:read')] }, async (req) => {
    const params = IdParamsSchema.parse(req.params);
    const service = new OsService(req.prisma!);
    return service.buscarPorId(params.id);
  });

  app.get(
    '/os/:id/limites-desconto',
    { preHandler: [authMiddleware, tenantMiddleware, requirePermission('os:read')] },
    async (req) => {
      const params = IdParamsSchema.parse(req.params);
      return new OsService(req.prisma!).limitesDesconto(params.id, req.user!);
    },
  );

  app.get(
    '/os/numero/:numero',
    { preHandler: [authMiddleware, tenantMiddleware, requirePermission('os:read')] },
    async (req) => {
      const params = NumeroParamsSchema.parse(req.params);
      const service = new OsService(req.prisma!);
      return service.buscarPorNumero(params.numero);
    },
  );

  app.put('/os/:id', { preHandler: [authMiddleware, tenantMiddleware, requirePermission('os:write')] }, async (req) => {
    const params = IdParamsSchema.parse(req.params);
    const body = AtualizarOsBodySchema.parse(req.body);
    const service = new OsService(req.prisma!);
    return service.atualizar(params.id, body, req.user!);
  });

  app.delete(
    '/os/:id',
    { preHandler: [authMiddleware, tenantMiddleware, requirePermission('os:delete')] },
    async (req) => {
      const params = IdParamsSchema.parse(req.params);
      const service = new OsService(req.prisma!);
      return service.deletar(params.id, req.user!.id);
    },
  );

  app.post(
    '/os/:id/grupos',
    { preHandler: [authMiddleware, tenantMiddleware, requirePermission('os:write')] },
    async (req) => {
      const params = IdParamsSchema.parse(req.params);
      const body = GrupoBodySchema.parse(req.body);
      const service = new OsService(req.prisma!);
      return service.adicionarGrupo(params.id, body, req.user!.id);
    },
  );

  app.put(
    '/os/:id/grupos/:grupoId',
    { preHandler: [authMiddleware, tenantMiddleware, requirePermission('os:write')] },
    async (req) => {
      const params = GrupoParamsSchema.parse(req.params);
      const body = AtualizarGrupoBodySchema.parse(req.body);
      const service = new OsService(req.prisma!);
      return service.atualizarGrupo(params.id, params.grupoId, body);
    },
  );

  app.delete(
    '/os/:id/grupos/:grupoId',
    { preHandler: [authMiddleware, tenantMiddleware, requirePermission('os:write')] },
    async (req) => {
      const params = GrupoParamsSchema.parse(req.params);
      const service = new OsService(req.prisma!);
      return service.deletarGrupo(params.id, params.grupoId, req.user!);
    },
  );

  app.post(
    '/os/:id/itens',
    { preHandler: [authMiddleware, tenantMiddleware, requirePermission('os:write')] },
    async (req) => {
      const params = IdParamsSchema.parse(req.params);
      const body = AdicionarItemBodySchema.parse(req.body);
      const service = new OsService(req.prisma!);
      return service.adicionarItem(params.id, body, req.user!);
    },
  );

  app.put(
    '/os/:id/itens/:itemId',
    { preHandler: [authMiddleware, tenantMiddleware, requirePermission('os:write')] },
    async (req) => {
      const params = ItemParamsSchema.parse(req.params);
      const body = AtualizarItemBodySchema.parse(req.body);
      const service = new OsService(req.prisma!);
      return service.atualizarItem(params.id, params.itemId, body, req.user!);
    },
  );

  app.patch(
    '/os/:id/itens/:itemId/aprovacao',
    { preHandler: [authMiddleware, tenantMiddleware, requirePermission('os:write')] },
    async (req) => {
      const params = ItemParamsSchema.parse(req.params);
      const body = AprovacaoItemSchema.parse(req.body);
      const service = new OsService(req.prisma!);
      const res = await service.alternarAprovacaoItem(params.id, params.itemId, body.aprovado, req.user!);
      // Em OS pronta a comissão é regerada.
      await invalidateRelatorioCache(req.tenantSchema!);
      return res;
    },
  );

  // W3-A (M-1): informar/corrigir o custo da peça comprada em qualquer status (não recalcula total nem mexe em estoque).
  app.patch(
    '/os/:id/itens/:itemId/custo',
    { preHandler: [authMiddleware, tenantMiddleware, requirePermission('custo:ver')] },
    async (req) => {
      const params = ItemParamsSchema.parse(req.params);
      const body = InformarCustoItemBodySchema.parse(req.body);
      const service = new OsService(req.prisma!);
      const res = await service.informarCustoItem(params.id, params.itemId, body, req.user!);
      // O CMV dos relatórios/DRE muda com o custo.
      await invalidateRelatorioCache(req.tenantSchema!);
      return res;
    },
  );

  app.delete(
    '/os/:id/itens/:itemId',
    { preHandler: [authMiddleware, tenantMiddleware, requirePermission('os:write')] },
    async (req) => {
      const params = ItemParamsSchema.parse(req.params);
      const service = new OsService(req.prisma!);
      return service.deletarItem(params.id, params.itemId, req.user!);
    },
  );

  app.post(
    '/os/:id/status',
    { preHandler: [authMiddleware, tenantMiddleware, requirePermission('os:write')] },
    async (req) => {
      const params = IdParamsSchema.parse(req.params);
      const body = TransitarStatusBodySchema.parse(req.body);
      const service = new OsService(req.prisma!);
      const res = await service.transitarStatus(params.id, body, req.user!.id);
      if (body.novoStatus === 'ENTREGUE') {
        await invalidateDashboardCache(req.tenantSchema!);
      }
      // Comissões nascem/somem em PRONTA, CANCELADA e reabertura (D-FIN-1) → relatório de produtividade muda.
      await invalidateRelatorioCache(req.tenantSchema!);
      return res;
    },
  );

  // Faturamento muda a data de reconhecimento da receita → invalida dashboard e relatórios.
  const invalidarReceita = (tenantSchema: string) =>
    Promise.all([invalidateDashboardCache(tenantSchema), invalidateRelatorioCache(tenantSchema)]);

  app.post(
    '/os/:id/faturar',
    { preHandler: [authMiddleware, tenantMiddleware, requirePermission('financeiro:write')] },
    async (req) => {
      const params = IdParamsSchema.parse(req.params);
      const res = await new OsService(req.prisma!).faturar(params.id, req.user!.id);
      await invalidarReceita(req.tenantSchema!);
      return res;
    },
  );

  app.post(
    '/os/:id/estornar-faturamento',
    { preHandler: [authMiddleware, tenantMiddleware, requirePermission('financeiro:estornar')] },
    async (req) => {
      const params = IdParamsSchema.parse(req.params);
      const res = await new OsService(req.prisma!).estornarFaturamento(params.id, req.user!.id);
      await invalidarReceita(req.tenantSchema!);
      return res;
    },
  );

  app.post(
    '/os/:id/alocar-vaga',
    { preHandler: [authMiddleware, tenantMiddleware, requirePermission('os:write')] },
    async (req) => {
      const params = IdParamsSchema.parse(req.params);
      const body = AlocarVagaBodySchema.parse(req.body);
      const service = new OsService(req.prisma!);
      return service.alocarVaga(params.id, body, req.user!.id);
    },
  );
}
