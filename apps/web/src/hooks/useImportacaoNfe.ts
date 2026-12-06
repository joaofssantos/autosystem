import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import type { ConfirmarImportacaoNfeInput, ParametrosImportacaoNfe } from '@oficina/shared';
import { confirmarImportacao, listarImportacoes, previaImportacao } from '../services/importacao-nfe.service.js';

export function useImportacoesNfe(params: { page: number; pageSize: number }) {
  return useQuery({ queryKey: ['estoque', 'importacao-nfe', params], queryFn: () => listarImportacoes(params) });
}

export function usePreviaNfe() {
  return useMutation({ mutationFn: (v: { arquivo: File; parametros: ParametrosImportacaoNfe }) => previaImportacao(v.arquivo, v.parametros) });
}

export function useConfirmarNfe() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: ConfirmarImportacaoNfeInput) => confirmarImportacao(body),
    onSuccess: async () => {
      await Promise.all([
        qc.invalidateQueries({ queryKey: ['estoque'] }),
        qc.invalidateQueries({ queryKey: ['financeiro'] }),
      ]);
    },
  });
}
