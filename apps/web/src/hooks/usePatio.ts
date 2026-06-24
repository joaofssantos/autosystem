import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import type { AlocacaoInput, VagaInput } from '@oficina/shared';
import {
  criarAlocacao,
  deletarVaga,
  encerrarAlocacao,
  getPatioStatus,
  listarAlocacoes,
  listarVagas,
  toggleManutencao,
  criarVaga,
  atualizarVaga,
  type ListarAlocacoesParams,
  type ListarVagasParams,
} from '../services/patio.service.js';

const keys = {
  status: ['patio', 'status'] as const,
  vagas: (params: ListarVagasParams) => ['patio', 'vagas', params] as const,
  alocacoes: (params: ListarAlocacoesParams) => ['patio', 'alocacoes', params] as const,
};

export function usePatioStatus() {
  return useQuery({
    queryKey: keys.status,
    queryFn: getPatioStatus,
    refetchInterval: 30_000,
  });
}

export function useVagas(params: ListarVagasParams) {
  return useQuery({
    queryKey: keys.vagas(params),
    queryFn: () => listarVagas(params),
  });
}

export function useAlocacoes(params: ListarAlocacoesParams) {
  return useQuery({
    queryKey: keys.alocacoes(params),
    queryFn: () => listarAlocacoes(params),
  });
}

export function useAlocar() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: AlocacaoInput) => criarAlocacao(input),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: keys.status }),
        queryClient.invalidateQueries({ queryKey: ['patio', 'alocacoes'] }),
        queryClient.invalidateQueries({ queryKey: ['patio', 'vagas'] }),
      ]);
    },
  });
}

export function useEncerrarAlocacao() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => encerrarAlocacao(id),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: keys.status }),
        queryClient.invalidateQueries({ queryKey: ['patio', 'alocacoes'] }),
        queryClient.invalidateQueries({ queryKey: ['patio', 'vagas'] }),
      ]);
    },
  });
}

export function useToggleManutencao() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => toggleManutencao(id),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: keys.status }),
        queryClient.invalidateQueries({ queryKey: ['patio', 'vagas'] }),
      ]);
    },
  });
}

export function useCriarVaga() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: VagaInput) => criarVaga(data),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: keys.status }),
        queryClient.invalidateQueries({ queryKey: ['patio', 'vagas'] }),
      ]);
    },
  });
}

export function useAtualizarVaga() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: Partial<VagaInput> }) => atualizarVaga(id, data),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: keys.status }),
        queryClient.invalidateQueries({ queryKey: ['patio', 'vagas'] }),
      ]);
    },
  });
}

export function useDeletarVaga() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => deletarVaga(id),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: keys.status }),
        queryClient.invalidateQueries({ queryKey: ['patio', 'vagas'] }),
      ]);
    },
  });
}

