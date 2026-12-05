import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import {
  atualizarConfiguracao,
  buscarConfiguracao,
  gerarUrlLogo,
  testarWhatsapp,
  type Configuracao,
} from '../services/configuracoes.service.js';

const keys = {
  config: ['configuracoes'] as const,
};

export function useConfiguracao(opcoes: { enabled?: boolean } = {}) {
  return useQuery({ queryKey: keys.config, queryFn: buscarConfiguracao, ...opcoes });
}

export function useAtualizarConfig() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: Partial<Configuracao>) => atualizarConfiguracao(body),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: keys.config });
    },
  });
}

export function useGerarUrlLogo() {
  return useMutation({
    mutationFn: (body: { fileName: string; contentType: string }) => gerarUrlLogo(body),
  });
}

export function useTestarWhatsapp() {
  return useMutation({ mutationFn: () => testarWhatsapp() });
}

