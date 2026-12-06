import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  AtualizarVendaInput,
  AtualizarVendaItemInput,
  CancelarVendaInput,
  FinalizarVendaInput,
  ListarVendasQueryInput,
  VendaItemInput,
} from '@oficina/shared';

import * as svc from '../services/balcao.service.js';

const keys = {
  lista: (p: ListarVendasQueryInput) => ['balcao', 'lista', p] as const,
  venda: (id: string) => ['balcao', 'venda', id] as const,
  limites: (clienteId: string | null) => ['balcao', 'limites', clienteId] as const,
};

/** Finalizar/cancelar mexem em estoque, títulos e relatórios: invalida tudo o que depende disso. */
function useInvalidar() {
  const qc = useQueryClient();
  return async () => {
    await Promise.all(
      ['balcao', 'financeiro', 'estoque', 'produtos', 'relatorios', 'visao'].map((k) => qc.invalidateQueries({ queryKey: [k] })),
    );
  };
}

export function useVendas(params: ListarVendasQueryInput) {
  return useQuery({ queryKey: keys.lista(params), queryFn: () => svc.listarVendas(params) });
}
export function useVenda(id: string | undefined) {
  return useQuery({ queryKey: keys.venda(id ?? ''), queryFn: () => svc.buscarVenda(id!), enabled: !!id });
}
export function useLimitesBalcao(clienteId: string | null, enabled = true) {
  return useQuery({ queryKey: keys.limites(clienteId), queryFn: () => svc.limitesDesconto(clienteId), enabled });
}

export function useCriarVenda() {
  const inv = useInvalidar();
  return useMutation({ mutationFn: svc.criarVenda, onSuccess: inv });
}
export function useAtualizarVenda(id: string) {
  const inv = useInvalidar();
  return useMutation({ mutationFn: (b: AtualizarVendaInput) => svc.atualizarVenda(id, b), onSuccess: inv });
}
export function useExcluirVenda() {
  const inv = useInvalidar();
  return useMutation({ mutationFn: (id: string) => svc.excluirVenda(id), onSuccess: inv });
}
export function useAdicionarItemVenda(id: string) {
  const inv = useInvalidar();
  return useMutation({ mutationFn: (b: VendaItemInput) => svc.adicionarItem(id, b), onSuccess: inv });
}
export function useAtualizarItemVenda(id: string) {
  const inv = useInvalidar();
  return useMutation({
    mutationFn: ({ itemId, data }: { itemId: string; data: AtualizarVendaItemInput }) => svc.atualizarItem(id, itemId, data),
    onSuccess: inv,
  });
}
export function useRemoverItemVenda(id: string) {
  const inv = useInvalidar();
  return useMutation({ mutationFn: (itemId: string) => svc.removerItem(id, itemId), onSuccess: inv });
}
export function useFinalizarVenda(id: string) {
  const inv = useInvalidar();
  return useMutation({ mutationFn: (b: FinalizarVendaInput) => svc.finalizarVenda(id, b), onSuccess: inv });
}
export function useCancelarVenda(id: string) {
  const inv = useInvalidar();
  return useMutation({ mutationFn: (b: CancelarVendaInput) => svc.cancelarVenda(id, b), onSuccess: inv });
}
