import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import type { VeiculoInput } from '@oficina/shared';
import { veiculosApi } from '../services/cadastros.service.js';

const keys = {
  list: (p: Record<string, unknown>) => ['veiculos', 'list', p] as const,
  item: (id: string) => ['veiculos', 'item', id] as const,
};

export function useVeiculos(params: { page: number; pageSize: number; clienteId?: string; search?: string }) {
  return useQuery({ queryKey: keys.list(params), queryFn: () => veiculosApi.listar(params) });
}

export function useVeiculo(id: string | undefined) {
  return useQuery({ queryKey: keys.item(id ?? ''), queryFn: () => veiculosApi.buscarPorId(id!), enabled: Boolean(id) });
}

export function useCriarVeiculo() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data: VeiculoInput) => veiculosApi.criar(data),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ['veiculos', 'list'] });
    },
  });
}

export function useAtualizarVeiculo() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { id: string; data: Partial<VeiculoInput> }) => veiculosApi.atualizar(input.id, input.data),
    onSuccess: async (_res, input) => {
      await Promise.all([
        qc.invalidateQueries({ queryKey: ['veiculos', 'list'] }),
        qc.invalidateQueries({ queryKey: keys.item(input.id) }),
      ]);
    },
  });
}

export function useDeletarVeiculo() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => veiculosApi.deletar(id),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ['veiculos', 'list'] });
    },
  });
}

