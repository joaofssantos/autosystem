import type { ApiItemResponse } from '@oficina/shared';
import { api } from '../lib/api.js';

export type DashboardOperacional = {
  patio: {
    totalVagas: number;
    ocupadas: number;
    livres: number;
    reservadas: number;
    manutencao: number;
    vagas: Array<{
      id: string;
      codigo: string;
      nome: string;
      tipo: string;
      status: string;
      veiculo?: { placa: string; modelo: string };
      cliente?: { nome: string };
      funcionario?: { nome: string };
      tempoMinutos?: number;
      alertaLonga?: boolean;
    }>;
  };
  os: {
    abertas: number;
    emExecucao: number;
    aguardandoPeca: number;
    prontas: number;
    totalAtivas: number;
    osParadas: Array<{ id: string; numero: string; veiculo: string; horasParada: number }>;
  };
  estoque: {
    itensCriticos: number;
    produtos: Array<{ id: string; nome: string; estoque: number; estoqueMinimo: number }>;
  };
  tecnicos: {
    total: number;
    emServico: number;
    lista: Array<{ id: string; nome: string; osAtiva?: string; status: string }>;
  };
};

export type DashboardGerencial = {
  periodo: { de: string; ate: string; label: string };
  faturamento: { total: number; pecas: number; maoObra: number; variacaoPercent: number };
  ticketMedio: { valor: number; variacaoPercent: number };
  totalOs: { concluidas: number; canceladas: number; abertas: number; variacaoPercent: number };
  receitaPorDia: Array<{ data: string; pecas: number; maoObra: number; total: number }>;
  topServicos: Array<{ nome: string; categoria: string; quantidade: number; receita: number }>;
  porTecnico: Array<{ nome: string; osCount: number; receita: number; horasTrabalhadas: number }>;
  osConcluidasPorStatus: Array<{ status: string; count: number }>;
};

export type PeriodoGerencial = 'hoje' | 'semana' | 'mes' | 'personalizado';

export async function getDashboardOperacional() {
  const res = await api.get<ApiItemResponse<DashboardOperacional>>('/api/v1/dashboard/operacional');
  return res.data;
}

export async function getDashboardGerencial(params: { periodo: PeriodoGerencial; de?: string; ate?: string }) {
  const res = await api.get<ApiItemResponse<DashboardGerencial>>('/api/v1/dashboard/gerencial', { params });
  return res.data;
}

export type AlertItem =
  | { type: 'ESTOQUE_CRITICO'; severity: 'error' | 'warning' | 'info'; descricao: string; link: string; produtoId: string }
  | { type: 'OS_PARADA'; severity: 'error' | 'warning' | 'info'; descricao: string; link: string; osId: string }
  | { type: 'VAGA_LONGA'; severity: 'error' | 'warning' | 'info'; descricao: string; link: string; vagaId: string };

export async function getAlertas() {
  const res = await api.get<{ data: { estoqueCritico: AlertItem[]; osParada: AlertItem[]; vagaLonga: AlertItem[] } }>(
    '/api/v1/dashboard/alertas',
  );
  return res.data;
}

