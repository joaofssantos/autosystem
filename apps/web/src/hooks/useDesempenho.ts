import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { CalendarioUtilDTO, DesempenhoDTO } from '@oficina/shared';

import { api } from '../lib/api.js';

/** Painel de desempenho do mês (W2-6). `enabled=false` não consulta (ex.: papel sem permissão). */
export function useDesempenho(mes?: string, enabled = true) {
  return useQuery({
    queryKey: ['relatorios', 'desempenho', mes ?? ''],
    enabled,
    queryFn: async () => (await api.get<{ data: DesempenhoDTO }>('/api/v1/relatorios/desempenho', { params: mes ? { mes } : {} })).data.data,
  });
}

export function useCalendarioUtil(mes: string, enabled = true) {
  return useQuery({
    queryKey: ['relatorios', 'calendario', mes],
    enabled,
    queryFn: async () => (await api.get<{ data: CalendarioUtilDTO }>(`/api/v1/relatorios/calendario/${mes}`)).data.data,
  });
}

export function useSalvarCalendario(mes: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (dias: string[]) => (await api.put<{ data: CalendarioUtilDTO }>(`/api/v1/relatorios/calendario/${mes}`, { dias })).data.data,
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ['relatorios', 'calendario'] });
      await qc.invalidateQueries({ queryKey: ['relatorios', 'desempenho'] });
    },
  });
}
