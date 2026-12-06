import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import {
  atualizarTipoOs,
  criarTipoOs,
  excluirTipoOs,
  listarOpcoesTipoOs,
  listarTiposOs,
} from '../services/tipos-os.service.js';

export function useTiposOsOpcoes() {
  return useQuery({ queryKey: ['tipos-os', 'opcoes'], queryFn: listarOpcoesTipoOs, staleTime: 30_000 });
}

export function useTiposOs(enabled = true) {
  return useQuery({ queryKey: ['tipos-os', 'cadastro'], queryFn: () => listarTiposOs(), enabled });
}

function useInvalidar() {
  const qc = useQueryClient();
  return () => qc.invalidateQueries({ queryKey: ['tipos-os'] });
}

export function useCriarTipoOs() {
  const inv = useInvalidar();
  return useMutation({ mutationFn: criarTipoOs, onSuccess: inv });
}

export function useAtualizarTipoOs() {
  const inv = useInvalidar();
  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: { nome?: string; ativo?: boolean } }) => atualizarTipoOs(id, data),
    onSuccess: inv,
  });
}

export function useExcluirTipoOs() {
  const inv = useInvalidar();
  return useMutation({ mutationFn: excluirTipoOs, onSuccess: inv });
}
