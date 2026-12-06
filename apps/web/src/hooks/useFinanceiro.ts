import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import type {
  AtualizarContaFinanceiraInput,
  AtualizarFormaPagamentoInput,
  BaixarTituloInput,
  ContaFinanceiraInput,
  EstornarPagamentoInput,
  FormaPagamentoInput,
  LancarPagamentoInput,
  ListarTitulosQueryInput,
} from '@oficina/shared';
import * as svc from '../services/financeiro.service.js';

const keys = {
  contas: ['financeiro', 'contas'] as const,
  formas: ['financeiro', 'formas'] as const,
  titulos: (p: ListarTitulosQueryInput) => ['financeiro', 'titulos', p] as const,
  inadimplentes: ['financeiro', 'inadimplentes'] as const,
  osPagamentos: (osId: string) => ['financeiro', 'os', osId] as const,
};

// Pagamento, baixa e estorno mudam tudo: pagamentos da OS, títulos e inadimplentes.
function useInvalidarFinanceiro() {
  const qc = useQueryClient();
  return () => qc.invalidateQueries({ queryKey: ['financeiro'] });
}

export function useContas(enabled = true) {
  return useQuery({ queryKey: keys.contas, queryFn: svc.listarContas, enabled });
}
export function useFormas(enabled = true) {
  return useQuery({ queryKey: keys.formas, queryFn: svc.listarFormas, enabled });
}

export function useCriarConta() {
  const inv = useInvalidarFinanceiro();
  return useMutation({ mutationFn: (d: ContaFinanceiraInput) => svc.criarConta(d), onSuccess: inv });
}
export function useAtualizarConta() {
  const inv = useInvalidarFinanceiro();
  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: AtualizarContaFinanceiraInput }) => svc.atualizarConta(id, data),
    onSuccess: inv,
  });
}
export function useRemoverConta() {
  const inv = useInvalidarFinanceiro();
  return useMutation({ mutationFn: (id: string) => svc.removerConta(id), onSuccess: inv });
}

export function useCriarForma() {
  const inv = useInvalidarFinanceiro();
  return useMutation({ mutationFn: (d: FormaPagamentoInput) => svc.criarForma(d), onSuccess: inv });
}
export function useAtualizarForma() {
  const inv = useInvalidarFinanceiro();
  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: AtualizarFormaPagamentoInput }) => svc.atualizarForma(id, data),
    onSuccess: inv,
  });
}
export function useRemoverForma() {
  const inv = useInvalidarFinanceiro();
  return useMutation({ mutationFn: (id: string) => svc.removerForma(id), onSuccess: inv });
}

export function usePagamentosDaOs(osId: string | undefined, enabled = true) {
  return useQuery({
    queryKey: keys.osPagamentos(osId ?? ''),
    queryFn: () => svc.pagamentosDaOs(osId!),
    enabled: Boolean(osId) && enabled,
  });
}
export function useLancarPagamento() {
  const inv = useInvalidarFinanceiro();
  return useMutation({
    mutationFn: ({ osId, data }: { osId: string; data: LancarPagamentoInput }) => svc.lancarPagamento(osId, data),
    onSuccess: inv,
  });
}
export function useEstornarPagamento() {
  const inv = useInvalidarFinanceiro();
  return useMutation({
    mutationFn: ({ osId, pagamentoId, data }: { osId: string; pagamentoId: string; data: EstornarPagamentoInput }) =>
      svc.estornarPagamento(osId, pagamentoId, data),
    onSuccess: inv,
  });
}

export function useTitulos(params: ListarTitulosQueryInput) {
  return useQuery({ queryKey: keys.titulos(params), queryFn: () => svc.listarTitulos(params), placeholderData: (prev) => prev });
}
export function useBaixarTitulo() {
  const inv = useInvalidarFinanceiro();
  return useMutation({
    mutationFn: ({ tituloId, data }: { tituloId: string; data: BaixarTituloInput }) => svc.baixarTitulo(tituloId, data),
    onSuccess: inv,
  });
}

export function useEnviarCobranca() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { clienteId: string; forcar?: boolean }) => svc.enviarCobranca(v.clienteId, v.forcar),
    onSuccess: async () => {
      await Promise.all([qc.invalidateQueries({ queryKey: keys.inadimplentes }), qc.invalidateQueries({ queryKey: ['crm', 'interacoes'] })]);
    },
  });
}

export function useInadimplentes() {
  return useQuery({ queryKey: keys.inadimplentes, queryFn: svc.listarInadimplentes });
}
