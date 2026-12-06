import type { ApiItemResponse, ApiMutationResponse } from '@oficina/shared';
import { api } from '../lib/api.js';

export type PeriodoParams = { de: string; ate: string };

export type ProdutividadeParams = PeriodoParams & { funcionarioId?: string };
export type ProdutividadeRow = {
  id: string;
  nome: string;
  totalOs: number;
  receitaTotal: number;
  receitaMaoObra: number;
  totalComissoes: number;
};

export async function produtividade(params: ProdutividadeParams) {
  const res = await api.get<ApiItemResponse<ProdutividadeRow[]>>('/api/v1/relatorios/produtividade', { params });
  return res.data;
}

export type FinanceiroParams = PeriodoParams;
export type FinanceiroData = {
  faturamentoTotal: number;
  pecas: number;
  maoObra: number;
  /** Total de descontos concedidos em R$ (fração da OS × peças + mão de obra). */
  descontos: number;
  /** CMV do período (Σ custo × quantidade das peças baixadas pelas OS). */
  custoMercadorias?: number;
  osConcluidas: number;
  ticketMedio: number;
};

export async function financeiro(params: FinanceiroParams) {
  const res = await api.get<ApiItemResponse<FinanceiroData>>('/api/v1/relatorios/financeiro', { params });
  return res.data;
}

export type DreParams = PeriodoParams;
export type DreData = {
  brutoPecas: number;
  /** Venda de balcão (W1-11). */
  brutoVendas: number;
  brutoMaoObra: number;
  receitaLiquida: number;
  descontosConcedidos: number;
  custoMercadorias: number;
  lucroBruto: number;
  margemPercent: number;
};

export async function dre(params: DreParams) {
  const res = await api.get<ApiItemResponse<DreData>>('/api/v1/relatorios/dre', { params });
  return res.data;
}

export type EstoqueRelatorioParams = PeriodoParams & { categoria?: string };
export type EstoqueGiroRow = {
  id: string;
  nome: string;
  categoria: string;
  saldoAtual: number;
  quantidadeMovimentada: number;
  numMovimentacoes: number;
  indiceGiro: number | null;
};
export type EstoqueAlertaRow = { id: string; nome: string; categoria: string; estoque: number; estoqueMinimo: number };
export type EstoqueRelatorioData = { giro: EstoqueGiroRow[]; alertas: EstoqueAlertaRow[] };

export async function estoqueRelatorio(params: EstoqueRelatorioParams) {
  const res = await api.get<ApiItemResponse<EstoqueRelatorioData>>('/api/v1/relatorios/estoque', { params });
  return res.data;
}

export type ClientesRelatorioParams = PeriodoParams & { inativosDias?: number };
export type ClienteRankingRow = { id: string; nome: string; totalOs: number; receitaTotal: number; ultimaVisita: string | null };
export type ClienteInativoRow = { id: string; nome: string; ultimaVisita: string | null };
export type ClientesRelatorioData = { ranking: ClienteRankingRow[]; inativos: ClienteInativoRow[] };

export async function clientesRelatorio(params: ClientesRelatorioParams) {
  const res = await api.get<ApiItemResponse<ClientesRelatorioData>>('/api/v1/relatorios/clientes', { params });
  return res.data;
}

export type HistoricoVeiculoData = { veiculo: any; os: any[] };
export async function historicoVeiculo(veiculoId: string) {
  const res = await api.get<ApiItemResponse<HistoricoVeiculoData>>(`/api/v1/relatorios/veiculo/${veiculoId}`);
  return res.data;
}

export type ExportTipo = 'produtividade' | 'financeiro' | 'dre' | 'estoque' | 'clientes' | 'veiculo';
export type ExportStatus = { status: 'pending' | 'done'; url?: string };

export async function exportarRelatorio(body: { tipo: ExportTipo; filtros: Record<string, unknown>; formato?: 'csv' | 'pdf' }) {
  const res = await api.post<ApiItemResponse<{ jobId: string }>>('/api/v1/relatorios/exportar', body);
  return res.data;
}

export async function exportStatus(jobId: string) {
  const res = await api.get<ApiItemResponse<ExportStatus>>(`/api/v1/relatorios/exportar/${jobId}`);
  return res.data;
}

