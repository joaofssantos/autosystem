import { Queue, Worker } from 'bullmq';
import { z } from 'zod';

import { redis } from '../lib/redis.js';
import { comClienteTenant } from '../lib/prisma-tenant.js';
import { uploadObject } from '../lib/r2.js';
import { RelatoriosService } from '../modules/relatorios/relatorios.service.js';
import {
  ClientesQuerySchema,
  DreQuerySchema,
  EstoqueQuerySchema,
  ExportarBodySchema,
  FinanceiroQuerySchema,
  ProdutividadeQuerySchema,
} from '../modules/relatorios/relatorios.schema.js';

type ExportTipo = z.infer<typeof ExportarBodySchema>['tipo'];

type ExportarRelatorioJobData = {
  tenantSchema: string;
  tipo: ExportTipo;
  filtros: Record<string, unknown>;
};

export const exportarRelatorioQueue = new Queue<ExportarRelatorioJobData>('exportar-relatorio', {
  connection: redis,
});

function csvEscape(value: unknown): string {
  const s = value === null || value === undefined ? '' : String(value);
  const escaped = s.replace(/"/g, '""');
  return `"${escaped}"`;
}

function buildCsv(headers: string[], rows: Array<Record<string, unknown>>): string {
  const head = headers.map(csvEscape).join(';');
  const lines = rows.map((r) => headers.map((h) => csvEscape(r[h])).join(';'));
  return [head, ...lines].join('\n');
}

function toKey(tenantSchema: string, tipo: string, jobId: string) {
  const safeTenant = tenantSchema.replace(/[^a-zA-Z0-9_-]/g, '_');
  return `relatorios/${safeTenant}/${tipo}/${jobId}.csv`;
}

export async function registerExportarRelatorioJob() {
  new Worker<ExportarRelatorioJobData>(
    'exportar-relatorio',
    async (job) => {
      return comClienteTenant(job.data.tenantSchema, async (prisma) => {
        const service = new RelatoriosService(prisma);

        let csv = '';

        if (job.data.tipo === 'produtividade') {
          const filtros = ProdutividadeQuerySchema.parse(job.data.filtros);
          const res = await service.produtividade(filtros);
          csv = buildCsv(
            ['id', 'nome', 'totalOs', 'receitaTotal', 'receitaMaoObra', 'totalComissoes'],
            res.data,
          );
        } else if (job.data.tipo === 'financeiro') {
          const filtros = FinanceiroQuerySchema.parse(job.data.filtros);
          const res = await service.financeiro(filtros);
          csv = buildCsv(
            ['faturamentoTotal', 'pecas', 'maoObra', 'descontos', 'custoMercadorias', 'osConcluidas', 'ticketMedio'],
            [res.data],
          );
        } else if (job.data.tipo === 'faturamento-tipo') {
          const filtros = FinanceiroQuerySchema.parse(job.data.filtros);
          const res = await service.faturamentoPorTipo(filtros);
          csv = buildCsv(['nome', 'quantidade', 'total'], res.data.linhas.map((l) => ({ ...l })));
        } else if (job.data.tipo === 'dre') {
          const filtros = DreQuerySchema.parse(job.data.filtros);
          const res = await service.dre(filtros);
          csv = buildCsv(
            ['brutoPecas', 'brutoMaoObra', 'receitaLiquida', 'descontosConcedidos', 'custoMercadorias', 'lucroBruto', 'margemPercent'],
            [res.data],
          );
        } else if (job.data.tipo === 'estoque') {
          const filtros = EstoqueQuerySchema.parse(job.data.filtros);
          const res = await service.estoque(filtros);
          csv = buildCsv(
            ['id', 'nome', 'categoria', 'saldoAtual', 'quantidadeMovimentada', 'numMovimentacoes', 'indiceGiro'],
            res.data.giro,
          );
        } else if (job.data.tipo === 'clientes') {
          const filtros = ClientesQuerySchema.parse(job.data.filtros);
          const res = await service.clientes(filtros);
          csv = buildCsv(['id', 'nome', 'totalOs', 'receitaTotal', 'ultimaVisita'], res.data.ranking);
        } else {
          const filtros = z.object({ veiculoId: z.string().uuid() }).parse(job.data.filtros);
          const res = await service.historicoVeiculo(filtros.veiculoId);
          const rows = res.data.os.map((o) => ({
            numero: o.numero,
            status: o.status,
            createdAt: o.createdAt.toISOString(),
            entregueEm: o.entregueEm ? o.entregueEm.toISOString() : '',
            total: o.total.toString(),
          }));
          csv = buildCsv(['numero', 'status', 'createdAt', 'entregueEm', 'total'], rows);
        }

        const key = toKey(job.data.tenantSchema, job.data.tipo, String(job.id));
        const body = new TextEncoder().encode(csv);
        const { fileUrl } = await uploadObject({ key, contentType: 'text/csv; charset=utf-8', body });
        return { url: fileUrl };
      });
    },
    { connection: redis },
  );
}

