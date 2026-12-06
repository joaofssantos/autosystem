import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import type { MovimentacaoInput, PedidoCompraInput, ProdutoInput } from '@oficina/shared';
import {
  atualizarProduto,
  buscarProduto,
  criarPedido,
  criarProduto,
  listarAlertas,
  listarMovimentacoes,
  listarPedidos,
  listarProdutos,
  receberPedido,
  registrarMovimentacao,
  type ListarMovimentacoesParams,
  type ListarPedidosParams,
  type ListarProdutosParams,
} from '../services/estoque.service.js';

const keys = {
  produtos: (params: ListarProdutosParams) => ['estoque', 'produtos', params] as const,
  produto: (id: string) => ['estoque', 'produto', id] as const,
  alertas: ['estoque', 'alertas'] as const,
  movimentacoes: (params: ListarMovimentacoesParams) => ['estoque', 'movimentacoes', params] as const,
  pedidos: (params: ListarPedidosParams) => ['estoque', 'pedidos', params] as const,
};

export function useProdutos(params: ListarProdutosParams) {
  return useQuery({
    queryKey: keys.produtos(params),
    queryFn: () => listarProdutos(params),
  });
}

export function useProduto(id: string | undefined) {
  return useQuery({
    queryKey: keys.produto(id ?? ''),
    queryFn: () => buscarProduto(id!),
    enabled: Boolean(id),
  });
}

export function useAlertas() {
  return useQuery({
    queryKey: keys.alertas,
    queryFn: listarAlertas,
  });
}

export function useCriarProduto() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: ProdutoInput) => criarProduto(data),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['estoque', 'produtos'] }),
        queryClient.invalidateQueries({ queryKey: keys.alertas }),
      ]);
    },
  });
}

export function useAtualizarProduto() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: Partial<ProdutoInput> }) => atualizarProduto(id, data),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['estoque', 'produtos'] }),
        queryClient.invalidateQueries({ queryKey: ['estoque', 'produto'] }),
        queryClient.invalidateQueries({ queryKey: keys.alertas }),
      ]);
    },
  });
}

export function useMovimentacoes(params: ListarMovimentacoesParams) {
  return useQuery({
    queryKey: keys.movimentacoes(params),
    queryFn: () => listarMovimentacoes(params),
  });
}

export function useRegistrarMovimentacao() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: MovimentacaoInput & { osId?: string; pedidoId?: string }) => registrarMovimentacao(data),
    onSuccess: async (_res, input) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['estoque', 'movimentacoes'] }),
        queryClient.invalidateQueries({ queryKey: ['estoque', 'produtos'] }),
        queryClient.invalidateQueries({ queryKey: keys.alertas }),
        ...(input.produtoId ? [queryClient.invalidateQueries({ queryKey: keys.produto(input.produtoId) })] : []),
      ]);
    },
  });
}

export function usePedidos(params: ListarPedidosParams) {
  return useQuery({
    queryKey: keys.pedidos(params),
    queryFn: () => listarPedidos(params),
    // Mantém o total da página anterior enquanto carrega: sem isso rowCount vira 0 e o grid volta para a página 1.
    placeholderData: (prev) => prev,
  });
}

export function useCriarPedido() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: PedidoCompraInput) => criarPedido(data),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['estoque', 'pedidos'] });
    },
  });
}

export function useReceberPedido() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => receberPedido(id),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['estoque', 'pedidos'] }),
        queryClient.invalidateQueries({ queryKey: ['estoque', 'movimentacoes'] }),
        queryClient.invalidateQueries({ queryKey: ['estoque', 'produtos'] }),
        queryClient.invalidateQueries({ queryKey: keys.alertas }),
      ]);
    },
  });
}

