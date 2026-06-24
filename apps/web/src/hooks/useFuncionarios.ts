import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import type { FuncionarioInput } from '@oficina/shared';
import { funcionariosApi } from '../services/cadastros.service.js';

const keys = {
  list: (p: Record<string, unknown>) => ['funcionarios', 'list', p] as const,
  item: (id: string) => ['funcionarios', 'item', id] as const,
  comissoes: (id: string, mes: string) => ['funcionarios', 'comissoes', id, mes] as const,
};

export function useFuncionarios(params: { page: number; pageSize: number; ativo?: boolean; especialidade?: string }) {
  return useQuery({ queryKey: keys.list(params), queryFn: () => funcionariosApi.listar(params) });
}

export function useFuncionario(id: string | undefined) {
  return useQuery({ queryKey: keys.item(id ?? ''), queryFn: () => funcionariosApi.buscarPorId(id!), enabled: Boolean(id) });
}

export function useComissoesFuncionario(id: string | undefined, mes: string | undefined) {
  return useQuery({
    queryKey: keys.comissoes(id ?? '', mes ?? ''),
    queryFn: () => funcionariosApi.comissoes(id!, mes!),
    enabled: Boolean(id && mes),
  });
}

export function useCriarFuncionario() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data: FuncionarioInput) => funcionariosApi.criar(data),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ['funcionarios', 'list'] });
    },
  });
}

export function useAtualizarFuncionario() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { id: string; data: Partial<FuncionarioInput> }) => funcionariosApi.atualizar(input.id, input.data),
    onSuccess: async (_res, input) => {
      await Promise.all([
        qc.invalidateQueries({ queryKey: ['funcionarios', 'list'] }),
        qc.invalidateQueries({ queryKey: keys.item(input.id) }),
      ]);
    },
  });
}

export function useDeletarFuncionario() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => funcionariosApi.deletar(id),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ['funcionarios', 'list'] });
    },
  });
}

