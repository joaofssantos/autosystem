import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import type { AdicionarItemInput, CriarOsInput, TransitarStatusInput } from '@oficina/shared';
import {
  adicionarGrupo,
  adicionarItem,
  alternarAprovacaoItem,
  buscarOs,
  criarOs,
  deletarGrupo,
  deletarItem,
  estornarFaturamento,
  faturarOs,
  informarCustoItem,
  listarOs,
  transitarStatus,
  atualizarOs,
  type AtualizarOsBody,
  type CriarGrupoBody,
  type ListarOsParams,
} from '../services/os.service.js';

const keys = {
  list: (params: ListarOsParams) => ['os', 'list', params] as const,
  item: (id: string) => ['os', 'item', id] as const,
};

export function useOsList(params: ListarOsParams) {
  return useQuery({ queryKey: keys.list(params), queryFn: () => listarOs(params) });
}

export function useOs(id: string | undefined) {
  return useQuery({ queryKey: keys.item(id ?? ''), queryFn: () => buscarOs(id!), enabled: Boolean(id) });
}

export function useCriarOs() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data: CriarOsInput) => criarOs(data),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ['os', 'list'] });
    },
  });
}

export function useAtualizarOs() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: AtualizarOsBody }) => atualizarOs(id, data),
    onSuccess: async (_res, input) => {
      await Promise.all([
        qc.invalidateQueries({ queryKey: ['os', 'list'] }),
        qc.invalidateQueries({ queryKey: keys.item(input.id) }),
      ]);
    },
  });
}

export function useTransitarStatus() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ osId, data }: { osId: string; data: TransitarStatusInput }) => transitarStatus(osId, data),
    onSuccess: async (_res, input) => {
      await Promise.all([
        qc.invalidateQueries({ queryKey: ['os', 'list'] }),
        qc.invalidateQueries({ queryKey: keys.item(input.osId) }),
      ]);
    },
  });
}

function useFaturamento(acao: (osId: string) => Promise<unknown>) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: acao,
    onSuccess: async (_res, osId) => {
      await Promise.all([
        qc.invalidateQueries({ queryKey: ['os', 'list'] }),
        qc.invalidateQueries({ queryKey: keys.item(osId) }),
      ]);
    },
  });
}

export const useFaturarOs = () => useFaturamento(faturarOs);
export const useEstornarFaturamento = () => useFaturamento(estornarFaturamento);

export function useAdicionarItem() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ osId, data }: { osId: string; data: AdicionarItemInput }) => adicionarItem(osId, data),
    onSuccess: async (_res, input) => {
      await qc.invalidateQueries({ queryKey: keys.item(input.osId) });
    },
  });
}

export function useAlternarAprovacaoItem() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ osId, itemId, aprovado }: { osId: string; itemId: string; aprovado: boolean }) =>
      alternarAprovacaoItem(osId, itemId, aprovado),
    onSuccess: async (_res, input) => {
      await Promise.all([
        qc.invalidateQueries({ queryKey: ['os', 'list'] }),
        qc.invalidateQueries({ queryKey: keys.item(input.osId) }),
      ]);
    },
  });
}

export function useInformarCustoItem() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ osId, itemId, ...body }: { osId: string; itemId: string; custoUnitario: number; fornecedorId?: string | null }) =>
      informarCustoItem(osId, itemId, body),
    onSuccess: async (_res, input) => {
      await qc.invalidateQueries({ queryKey: keys.item(input.osId) });
    },
  });
}

export function useDeletarItem() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ osId, itemId }: { osId: string; itemId: string }) => deletarItem(osId, itemId),
    onSuccess: async (_res, input) => {
      await qc.invalidateQueries({ queryKey: keys.item(input.osId) });
    },
  });
}

export function useAdicionarGrupo() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ osId, data }: { osId: string; data: CriarGrupoBody }) => adicionarGrupo(osId, data),
    onSuccess: async (_res, input) => {
      await qc.invalidateQueries({ queryKey: keys.item(input.osId) });
    },
  });
}

export function useDeletarGrupo() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ osId, grupoId }: { osId: string; grupoId: string }) => deletarGrupo(osId, grupoId),
    onSuccess: async (_res, input) => {
      await qc.invalidateQueries({ queryKey: keys.item(input.osId) });
    },
  });
}

