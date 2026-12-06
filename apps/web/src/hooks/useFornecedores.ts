import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import type { FornecedorInput } from '@oficina/shared';
import { fornecedoresApi } from '../services/cadastros.service.js';

const keys = {
  list: (p: Record<string, unknown>) => ['fornecedores', 'list', p] as const,
  item: (id: string) => ['fornecedores', 'item', id] as const,
};

export function useFornecedores(params: { page: number; pageSize: number; search?: string; ativo?: boolean }) {
  return useQuery({ queryKey: keys.list(params), queryFn: () => fornecedoresApi.listar(params) });
}

export function useFornecedor(id: string | undefined) {
  return useQuery({ queryKey: keys.item(id ?? ''), queryFn: () => fornecedoresApi.buscarPorId(id!), enabled: Boolean(id) });
}

export function useCriarFornecedor() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data: FornecedorInput) => fornecedoresApi.criar(data),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ['fornecedores', 'list'] });
    },
  });
}

export function useAtualizarFornecedor() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { id: string; data: Partial<FornecedorInput> }) => fornecedoresApi.atualizar(input.id, input.data),
    onSuccess: async (_res, input) => {
      await Promise.all([
        qc.invalidateQueries({ queryKey: ['fornecedores', 'list'] }),
        qc.invalidateQueries({ queryKey: keys.item(input.id) }),
      ]);
    },
  });
}

export function useDeletarFornecedor() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => fornecedoresApi.deletar(id),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ['fornecedores', 'list'] });
    },
  });
}

