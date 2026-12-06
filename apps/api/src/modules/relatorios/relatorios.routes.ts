import type { FastifyInstance } from 'fastify';
import { z } from 'zod';

import {
  CalendarioUtilBodySchema,
  CalendarioUtilParamsSchema,
  DesempenhoQuerySchema,
  DreMensalQuerySchema,
  hasPermission,
  IndicadoresQuerySchema,
} from '@oficina/shared';

import { authMiddleware, requirePermission, tenantMiddleware } from '../../middleware/tenant.middleware.js';
import { cacheGet, cacheSet } from '../../lib/redis.js';
import { BusinessRuleError, ForbiddenError, NotFoundError } from '../../lib/errors.js';
import { CalendarioService } from './calendario.service.js';
import { DesempenhoService } from './desempenho.service.js';
import { DreService } from './dre.service.js';
import { IndicadoresService } from './indicadores.service.js';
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
const TIPOS_FINANCEIROS: ReadonlySet<string> = new Set(['financeiro', 'dre', 'faturamento-tipo']);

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

  // W3-B: faturamento por tipo de OS (receita por tipo; sem custo). Sem cache: o tipo da OS pode mudar a qualquer hora.
  app.get(
    '/relatorios/faturamento-por-tipo',
    { preHandler: [authMiddleware, tenantMiddleware, requirePermission('relatorio:financeiro')] },
    async (req) => new RelatoriosService(req.prisma!).faturamentoPorTipo(FinanceiroQuerySchema.parse(req.query)),
  );

  // W2-5: indicadores econômicos. Sem cache: reflete na hora a meta/início da apuração e os lançamentos.
  app.get(
    '/relatorios/indicadores',
    { preHandler: [authMiddleware, tenantMiddleware, requirePermission('relatorio:financeiro')] },
    async (req) => {
      const query = IndicadoresQuerySchema.parse(req.query);
      return { data: await new IndicadoresService(req.prisma!).calcular(query) };
    },
  );

  // W2-6: painel de desempenho e calendário de dias úteis. Sem cache. Só o painel depende do calendário.
  app.get(
    '/relatorios/desempenho',
    { preHandler: [authMiddleware, tenantMiddleware, requirePermission('custo:ver')] },
    async (req) => ({ data: await new DesempenhoService(req.prisma!).calcular(DesempenhoQuerySchema.parse(req.query)) }),
  );

  app.get(
    '/relatorios/calendario/:mes',
    { preHandler: [authMiddleware, tenantMiddleware, requirePermission('custo:ver')] },
    async (req) => ({ data: await new CalendarioService(req.prisma!).obter(CalendarioUtilParamsSchema.parse(req.params).mes) }),
  );

  app.put(
    '/relatorios/calendario/:mes',
    { preHandler: [authMiddleware, tenantMiddleware, requirePermission('config:indicadores')] },
    async (req) => ({
      data: await new CalendarioService(req.prisma!).salvar(
        CalendarioUtilParamsSchema.parse(req.params).mes,
        CalendarioUtilBodySchema.parse(req.body),
        req.user!.id,
      ),
    }),
  );

  app.get(
    '/relatorios/dre',
    { preHandler: [authMiddleware, tenantMiddleware, requirePermission('relatorio:financeiro')] },
    async (req) => {
      // W2-7: `?mes=AAAA-MM&regime=` → DRE por categoria (custo:ver). Sem `mes`, o contrato antigo `de/ate`
      // continua valendo (mesmos números por período arbitrário), com o CMV da data de entrega (J2).
      if (typeof (req.query as Record<string, unknown>)?.mes === 'string') {
        if (!hasPermission(req.user!.role, 'custo:ver')) throw new ForbiddenError('Sem permissão para esta ação');
        const q = DreMensalQuerySchema.parse(req.query);
        // Sem cache: reflete na hora categorias, alíquotas e lançamentos.
        return { data: await new DreService(req.prisma!).calcular(q) };
      }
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

      if (TIPOS_FINANCEIROS.has(body.tipo) && !hasPermission(req.user!.role, 'relatorio:financeiro')) {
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
      // Ids de job são sequenciais e a fila é compartilhada: job de outra oficina = inexistente.
      if (!job || job.data.tenantSchema !== req.tenantSchema) throw new NotFoundError('Job não encontrado');
      // Mesmo critério do POST: export financeiro/DRE só com permissão financeira.
      if (TIPOS_FINANCEIROS.has(job.data.tipo) && !hasPermission(req.user!.role, 'relatorio:financeiro')) {
        throw new ForbiddenError('Sem permissão para exportar relatório financeiro');
      }

      const state = await job.getState();
      if (state === 'completed') {
        const rv = (job.returnvalue ?? null) as { url?: string } | null;
        return { data: { status: 'done', url: rv?.url } };
      }

      return { data: { status: 'pending' } };
    },
  );
}
