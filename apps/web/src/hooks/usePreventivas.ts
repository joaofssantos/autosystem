import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import {
  agendarPreventiva,
  cancelarPreventiva,
  lembrarPreventiva,
  listarPreventivas,
  preventivasDaOs,
  type ListarPreventivasParams,
} from '../services/preventiva.service.js';

export function usePreventivas(params: ListarPreventivasParams) {
  return useQuery({ queryKey: ['preventivas', params], queryFn: () => listarPreventivas(params) });
}

export function usePreventivasDaOs(osId: string) {
  return useQuery({ queryKey: ['preventivas', 'os', osId], queryFn: () => preventivasDaOs(osId) });
}

function useAcao<V>(fn: (v: V) => Promise<unknown>) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: async () => {
      await Promise.all([qc.invalidateQueries({ queryKey: ['preventivas'] }), qc.invalidateQueries({ queryKey: ['agenda'] })]);
    },
  });
}

export const useLembrarPreventiva = () => useAcao((id: string) => lembrarPreventiva(id));
export const useCancelarPreventiva = () => useAcao((id: string) => cancelarPreventiva(id));
export const useAgendarPreventiva = () =>
  useAcao((v: { id: string; inicio: string; duracaoMin?: number }) => agendarPreventiva(v.id, { inicio: v.inicio, duracaoMin: v.duracaoMin }));
