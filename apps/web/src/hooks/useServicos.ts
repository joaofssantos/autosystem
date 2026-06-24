import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import type { ResolverTemparioQueryInput, TemparioInput, TipoServicoInput } from '@oficina/shared';
import {
  atualizarServico,
  atualizarTempario,
  buscarServico,
  criarServico,
  criarTempario,
  deletarTempario,
  inativarServico,
  listarServicos,
  listarTempario,
  resolverTempario,
  type ListarServicosParams,
  type ListarTemparioParams,
} from '../services/servicos.service.js';

const keys = {
  servicos: (params: ListarServicosParams) => ['servicos', 'list', params] as const,
  servico: (id: string) => ['servicos', 'item', id] as const,
  tempario: (params: ListarTemparioParams) => ['servicos', 'tempario', params] as const,
  resolver: (params: ResolverTemparioQueryInput) => ['servicos', 'resolver', params] as const,
};

export function useServicos(params: ListarServicosParams) {
  return useQuery({
    queryKey: keys.servicos(params),
    queryFn: () => listarServicos(params),
  });
}

export function useTipoServico(id: string | undefined) {
  return useQuery({
    queryKey: keys.servico(id ?? ''),
    queryFn: () => buscarServico(id!),
    enabled: Boolean(id),
  });
}

export function useCriarServico() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: TipoServicoInput) => criarServico(data),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['servicos', 'list'] });
    },
  });
}

export function useAtualizarServico() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: Partial<TipoServicoInput> }) => atualizarServico(id, data),
    onSuccess: async (_res, input) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['servicos', 'list'] }),
        queryClient.invalidateQueries({ queryKey: keys.servico(input.id) }),
      ]);
    },
  });
}

export function useInativarServico() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => inativarServico(id),
    onSuccess: async (_res, id) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['servicos', 'list'] }),
        queryClient.invalidateQueries({ queryKey: keys.servico(id) }),
      ]);
    },
  });
}

export function useTempario(params: ListarTemparioParams) {
  return useQuery({
    queryKey: keys.tempario(params),
    queryFn: () => listarTempario(params),
  });
}

export function useCriarTempario() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: TemparioInput) => criarTempario(data),
    onSuccess: async (_res, input) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['servicos', 'tempario'] }),
        queryClient.invalidateQueries({ queryKey: keys.servico(input.tipoServicoId) }),
      ]);
    },
  });
}

export function useAtualizarTempario() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: Partial<TemparioInput> }) => atualizarTempario(id, data),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['servicos', 'tempario'] }),
        queryClient.invalidateQueries({ queryKey: ['servicos', 'item'] }),
      ]);
    },
  });
}

export function useDeletarTempario() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => deletarTempario(id),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['servicos', 'tempario'] }),
        queryClient.invalidateQueries({ queryKey: ['servicos', 'item'] }),
      ]);
    },
  });
}

export function useResolverTempario(params: ResolverTemparioQueryInput | undefined) {
  return useQuery({
    queryKey: keys.resolver(params ?? { tipoServicoId: '' }),
    queryFn: () => resolverTempario(params!),
    enabled: Boolean(params?.tipoServicoId),
  });
}

