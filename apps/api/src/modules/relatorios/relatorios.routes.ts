import type { FastifyInstance } from 'fastify';
import { z } from 'zod';

import { authMiddleware, requirePermission, tenantMiddleware } from '../../middleware/tenant.middleware.js';
import { cacheGet, cacheSet } from '../../lib/redis.js';
import { BusinessRuleError, NotFoundError } from '../../lib/errors.js';
import { RelatoriosService } from './relatorios.service.js';
import {
  ClientesQuerySchema,
  DreQuerySchema,
  EstoqueQuerySchema,
  ExportarBodySchema,
  FinanceiroQuerySchema,
  ProdutividadeQuerySchema,
} from './relatorios.schema.js';
import { hashFiltros, relatorioCacheKey } from './relatorios.cache.js';
import { exportarRelatorioQueue } from '../../jobs/exportar-relatorio.job.js';

const VeiculoParamsSchema = z.object({ veiculoId: z.string().uuid() });
const JobParamsSchema = z.object({ jobId: z.string().min(1) });

async function withCache<T>(key: string, compute: () => Promise<T>): Promise<T> {
  const cached = await cacheGet<T>(key);
  if (cached) return cached;
  const value = await compute();
  await cacheSet(key, value, 60 * 5);
  return value;
}

export async function relatoriosRoutes(app: FastifyInstance) {
  app.get(
    '/relatorios/produtividade',
    { preHandler: [authMiddleware, tenantMiddleware, requirePermission('relatorio:operacional')] },
    async (req) => {
      const query = ProdutividadeQuerySchema.parse(req.query);
      const key = relatorioCacheKey({
        tipo: 'produtividade',
        tenantSchema: req.tenantSchema!,
        filtrosHash: hashFiltros(query),
      });
      return withCache(key, async () => {
        const service = new RelatoriosService(req.prisma!);
        return service.produtividade(query);
      });
    },
  );

  app.get(
    '/relatorios/financeiro',
    { preHandler: [authMiddleware, tenantMiddleware, requirePermission('relatorio:financeiro')] },
    async (req) => {
      const query = FinanceiroQuerySchema.parse(req.query);
      const key = relatorioCacheKey({
        tipo: 'financeiro',
        tenantSchema: req.tenantSchema!,
        filtrosHash: hashFiltros(query),
      });
      return withCache(key, async () => {
        const service = new RelatoriosService(req.prisma!);
        return service.financeiro(query);
      });
    },
  );

  app.get(
    '/relatorios/dre',
    { preHandler: [authMiddleware, tenantMiddleware, requirePermission('relatorio:financeiro')] },
    async (req) => {
      const query = DreQuerySchema.parse(req.query);
      const key = relatorioCacheKey({
        tipo: 'dre',
        tenantSchema: req.tenantSchema!,
        filtrosHash: hashFiltros(query),
      });
      return withCache(key, async () => {
        const service = new RelatoriosService(req.prisma!);
        return service.dre(query);
      });
    },
  );

  app.get(
    '/relatorios/estoque',
    { preHandler: [authMiddleware, tenantMiddleware, requirePermission('relatorio:operacional')] },
    async (req) => {
      const query = EstoqueQuerySchema.parse(req.query);
      const key = relatorioCacheKey({
        tipo: 'estoque',
        tenantSchema: req.tenantSchema!,
        filtrosHash: hashFiltros(query),
      });
      return withCache(key, async () => {
        const service = new RelatoriosService(req.prisma!);
        return service.estoque(query);
      });
    },
  );

  app.get(
    '/relatorios/clientes',
    { preHandler: [authMiddleware, tenantMiddleware, requirePermission('relatorio:operacional')] },
    async (req) => {
      const query = ClientesQuerySchema.parse(req.query);
      const key = relatorioCacheKey({
        tipo: 'clientes',
        tenantSchema: req.tenantSchema!,
        filtrosHash: hashFiltros(query),
      });
      return withCache(key, async () => {
        const service = new RelatoriosService(req.prisma!);
        return service.clientes(query);
      });
    },
  );

  app.get(
    '/relatorios/veiculo/:veiculoId',
    { preHandler: [authMiddleware, tenantMiddleware, requirePermission('relatorio:operacional')] },
    async (req) => {
      const params = VeiculoParamsSchema.parse(req.params);
      const key = relatorioCacheKey({
        tipo: 'veiculo',
        tenantSchema: req.tenantSchema!,
        filtrosHash: hashFiltros(params),
      });
      return withCache(key, async () => {
        const service = new RelatoriosService(req.prisma!);
        return service.historicoVeiculo(params.veiculoId);
      });
    },
  );

  app.post(
    '/relatorios/exportar',
    { preHandler: [authMiddleware, tenantMiddleware, requirePermission('relatorio:operacional')] },
    async (req) => {
      const body = ExportarBodySchema.parse(req.body);
      if (body.formato === 'pdf') {
        throw new BusinessRuleError('PDF é gerado no frontend; use formato csv no backend');
      }

      if ((body.tipo === 'financeiro' || body.tipo === 'dre') && req.user?.role !== 'owner' && req.user?.role !== 'manager') {
        throw new BusinessRuleError('Sem permissão para exportar relatório financeiro');
      }

      const job = await exportarRelatorioQueue.add('exportar', {
        tenantSchema: req.tenantSchema!,
        tipo: body.tipo,
        filtros: body.filtros,
      });

      return { data: { jobId: job.id } };
    },
  );

  app.get(
    '/relatorios/exportar/:jobId',
    { preHandler: [authMiddleware, tenantMiddleware, requirePermission('relatorio:operacional')] },
    async (req) => {
      const params = JobParamsSchema.parse(req.params);
      const job = await exportarRelatorioQueue.getJob(params.jobId);
      if (!job) throw new NotFoundError('Job não encontrado');

      const state = await job.getState();
      if (state === 'completed') {
        const rv = (job.returnvalue ?? null) as { url?: string } | null;
        return { data: { status: 'done', url: rv?.url } };
      }

      return { data: { status: 'pending' } };
    },
  );
}
