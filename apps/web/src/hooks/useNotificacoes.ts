import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { listarNotificacoes, marcarNotificacaoLida, marcarTodasNotificacoesLidas } from '../services/notificacoes.service.js';

const keys = {
  notificacoes: ['notificacoes'] as const,
};

export function useNotificacoes() {
  return useQuery({
    queryKey: keys.notificacoes,
    queryFn: listarNotificacoes,
    refetchInterval: 30_000,
  });
}

export function useMarcarLida() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => marcarNotificacaoLida(id),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: keys.notificacoes });
    },
  });
}

export function useMarcarTodasLidas() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => marcarTodasNotificacoesLidas(),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: keys.notificacoes });
    },
  });
}

