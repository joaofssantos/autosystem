import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import type { ClienteInput } from '@oficina/shared';
import { clientesApi } from '../services/cadastros.service.js';

const keys = {
  list: (p: Record<string, unknown>) => ['clientes', 'list', p] as const,
  item: (id: string) => ['clientes', 'item', id] as const,
  historico: (id: string) => ['clientes', 'historico', id] as const,
};

export function useClientes(params: { page: number; pageSize: number; search?: string; tipo?: 'PF' | 'PJ' }) {
  return useQuery({ queryKey: keys.list(params), queryFn: () => clientesApi.listar(params) });
}

export function useCliente(id: string | undefined) {
  return useQuery({ queryKey: keys.item(id ?? ''), queryFn: () => clientesApi.buscarPorId(id!), enabled: Boolean(id) });
}

export function useClienteHistorico(id: string | undefined) {
  return useQuery({ queryKey: keys.historico(id ?? ''), queryFn: () => clientesApi.historico(id!), enabled: Boolean(id) });
}

export function useCriarCliente() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data: ClienteInput) => clientesApi.criar(data),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ['clientes', 'list'] });
    },
  });
}

export function useAtualizarCliente() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { id: string; data: Partial<ClienteInput> }) => clientesApi.atualizar(input.id, input.data),
    onSuccess: async (_res, input) => {
      await Promise.all([
        qc.invalidateQueries({ queryKey: ['clientes', 'list'] }),
        qc.invalidateQueries({ queryKey: keys.item(input.id) }),
      ]);
    },
  });
}

export function useDeletarCliente() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => clientesApi.deletar(id),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ['clientes', 'list'] });
    },
  });
}

