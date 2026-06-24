import { useQuery } from '@tanstack/react-query';

import {
  getAlertas,
  getDashboardGerencial,
  getDashboardOperacional,
  type PeriodoGerencial,
} from '../services/dashboard.service.js';

const keys = {
  operacional: ['dashboard', 'operacional'] as const,
  gerencial: (p: { periodo: PeriodoGerencial; de?: string; ate?: string }) => ['dashboard', 'gerencial', p] as const,
  alertas: ['dashboard', 'alertas'] as const,
};

export function useDashboardOperacional() {
  return useQuery({ queryKey: keys.operacional, queryFn: getDashboardOperacional, refetchInterval: 30_000 });
}

export function useDashboardGerencial(params: { periodo: PeriodoGerencial; de?: string; ate?: string }) {
  return useQuery({
    queryKey: keys.gerencial(params),
    queryFn: () => getDashboardGerencial(params),
    staleTime: 60_000,
  });
}

export function useAlertas() {
  return useQuery({ queryKey: keys.alertas, queryFn: getAlertas, refetchInterval: 30_000 });
}

