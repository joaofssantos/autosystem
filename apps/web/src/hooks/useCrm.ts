import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import {
  atualizarConfig,
  buscarConfig,
  enviarMensagem,
  getSegmentos,
  listarClientes,
  listarInteracoes,
  type AtualizarConfiguracaoCrmBody,
  type EnviarMensagemBody,
  type ListarClientesCrmParams,
  type ListarInteracoesParams,
} from '../services/crm.service.js';

const keys = {
  segmentos: ['crm', 'segmentos'] as const,
  clientes: (params: ListarClientesCrmParams) => ['crm', 'clientes', params] as const,
  interacoes: (params: ListarInteracoesParams) => ['crm', 'interacoes', params] as const,
  config: ['crm', 'config'] as const,
};

export function useSegmentos() {
  return useQuery({ queryKey: keys.segmentos, queryFn: getSegmentos });
}

export function useClientesCrm(params: ListarClientesCrmParams) {
  return useQuery({ queryKey: keys.clientes(params), queryFn: () => listarClientes(params) });
}

export function useEnviarMensagem() {
  return useMutation({ mutationFn: (body: EnviarMensagemBody) => enviarMensagem(body) });
}

export function useInteracoes(params: ListarInteracoesParams) {
  return useQuery({ queryKey: keys.interacoes(params), queryFn: () => listarInteracoes(params) });
}

export function useConfiguracaoCrm() {
  return useQuery({ queryKey: keys.config, queryFn: buscarConfig });
}

export function useAtualizarConfig() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: AtualizarConfiguracaoCrmBody) => atualizarConfig(body),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: keys.config });
    },
  });
}

