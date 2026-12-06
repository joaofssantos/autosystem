import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  AtualizarCategoriaFinanceiraInput,
  BaixarTituloPagarInput,
  CategoriaFinanceiraInput,
  EditarTituloPagarInput,
  EscopoParcela,
  LancarDespesaInput,
  ListarTitulosPagarQueryInput,
} from '@oficina/shared';

import * as svc from '../services/pagar.service.js';

function useMutacao<V, R>(fn: (v: V) => Promise<R>) {
  const qc = useQueryClient();
  return useMutation({ mutationFn: fn, onSuccess: () => qc.invalidateQueries({ queryKey: ['financeiro'] }) });
}

export function useCategorias(enabled = true) {
  return useQuery({ queryKey: ['financeiro', 'categorias'], queryFn: svc.listarCategorias, enabled });
}
export const useCriarCategoria = () => useMutacao((d: CategoriaFinanceiraInput) => svc.criarCategoria(d));
export const useAtualizarCategoria = () =>
  useMutacao((v: { id: string; data: AtualizarCategoriaFinanceiraInput }) => svc.atualizarCategoria(v.id, v.data));
export const useDefinirCategoriaComissao = () =>
  useMutacao((v: { id: string; comissao: boolean }) => svc.definirCategoriaComissao(v.id, v.comissao));
export const useDefinirCategoriaMarca = () =>
  useMutacao((v: { id: string; chave: 'FORNECEDOR_PECAS' | 'IMPOSTOS'; marcada: boolean }) => svc.definirCategoriaMarca(v.id, v.chave, v.marcada));
export const useRemoverCategoria = () => useMutacao((id: string) => svc.removerCategoria(id));

export function useTitulosPagar(params: ListarTitulosPagarQueryInput) {
  return useQuery({
    queryKey: ['financeiro', 'pagar', 'lista', params],
    queryFn: () => svc.listarTitulosPagar(params),
    placeholderData: (prev) => prev,
  });
}
export function useTituloPagar(id: string | null) {
  return useQuery({
    queryKey: ['financeiro', 'pagar', 'titulo', id],
    queryFn: () => svc.buscarTituloPagar(id!),
    enabled: Boolean(id),
  });
}
export const useLancarDespesa = () => useMutacao((d: LancarDespesaInput) => svc.lancarDespesa(d));
export const useEditarTituloPagar = () =>
  useMutacao((v: { id: string; data: EditarTituloPagarInput }) => svc.editarTituloPagar(v.id, v.data));
export const useCancelarTituloPagar = () =>
  useMutacao((v: { id: string; escopo: EscopoParcela }) => svc.cancelarTituloPagar(v.id, v.escopo));
export const useBaixarTituloPagar = () =>
  useMutacao((v: { id: string; data: BaixarTituloPagarInput }) => svc.baixarTituloPagar(v.id, v.data));
export const useEstornarBaixaPagar = () => useMutacao((id: string) => svc.estornarBaixaPagar(id));
