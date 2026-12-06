import { useMutation, useQuery } from '@tanstack/react-query';

import {
  clientesRelatorio,
  estoqueRelatorio,
  exportStatus,
  exportarRelatorio,
  faturamentoPorTipo,
  financeiro,
  historicoVeiculo,
  produtividade,
  type ClientesRelatorioParams,
  type EstoqueRelatorioParams,
  type ExportTipo,
  type FinanceiroParams,
  type PeriodoParams,
  type ProdutividadeParams,
} from '../services/relatorios.service.js';

const keys = {
  produtividade: (p: ProdutividadeParams) => ['relatorios', 'produtividade', p] as const,
  financeiro: (p: FinanceiroParams) => ['relatorios', 'financeiro', p] as const,
  estoque: (p: EstoqueRelatorioParams) => ['relatorios', 'estoque', p] as const,
  clientes: (p: ClientesRelatorioParams) => ['relatorios', 'clientes', p] as const,
  veiculo: (id: string) => ['relatorios', 'veiculo', id] as const,
};

export function useProdutividade(params: ProdutividadeParams) {
  return useQuery({ queryKey: keys.produtividade(params), queryFn: () => produtividade(params) });
}

export function useFinanceiro(params: FinanceiroParams) {
  return useQuery({ queryKey: keys.financeiro(params), queryFn: () => financeiro(params) });
}

export function useEstoqueRelatorio(params: EstoqueRelatorioParams) {
  return useQuery({ queryKey: keys.estoque(params), queryFn: () => estoqueRelatorio(params) });
}

export function useClientesRelatorio(params: ClientesRelatorioParams) {
  return useQuery({ queryKey: keys.clientes(params), queryFn: () => clientesRelatorio(params) });
}

export function useHistoricoVeiculo(veiculoId: string | undefined) {
  return useQuery({ queryKey: keys.veiculo(veiculoId ?? ''), queryFn: () => historicoVeiculo(veiculoId!), enabled: Boolean(veiculoId) });
}

export function useExportar() {
  return useMutation({
    mutationFn: async (input: { tipo: ExportTipo; filtros: Record<string, unknown> }) => {
      const { data } = await exportarRelatorio({ tipo: input.tipo, filtros: input.filtros, formato: 'csv' });
      const jobId = data.jobId;

      // Polling a cada 2s até done
      // (feito dentro da mutation para manter a regra "download automático" no mesmo fluxo)
      for (;;) {
        // eslint-disable-next-line no-await-in-loop
        const status = await exportStatus(jobId);
        if (status.data.status === 'done') return { jobId, url: status.data.url ?? '' };
        // eslint-disable-next-line no-await-in-loop
        await new Promise((r) => setTimeout(r, 2000));
      }
    },
  });
}


/** W3-B: faturamento por tipo de OS. */
export function useFaturamentoPorTipo(params: PeriodoParams) {
  return useQuery({ queryKey: ['relatorios', 'faturamento-tipo', params] as const, queryFn: () => faturamentoPorTipo(params) });
}
