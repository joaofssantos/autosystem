import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { AbrirOsAgendamento, AtualizarAgendamento, CriarAgendamentoInput, SituacaoAgendamento } from '@oficina/shared';

import * as svc from '../services/agenda.service.js';

export const useAgenda = (de: string, ate: string, enabled = true) =>
  useQuery({ queryKey: ['agenda', de, ate], queryFn: () => svc.listarAgenda(de, ate), enabled });
export const useAtrasados = () => useQuery({ queryKey: ['agenda', 'atrasados'], queryFn: svc.listarAtrasados });

function useMutacao<V, R>(fn: (v: V) => Promise<R>) {
  const qc = useQueryClient();
  return useMutation({ mutationFn: fn, onSuccess: () => qc.invalidateQueries({ queryKey: ['agenda'] }) });
}

export const useSalvarAgendamento = () =>
  useMutacao((v: { id?: string; data: CriarAgendamentoInput & AtualizarAgendamento }) =>
    v.id ? svc.atualizarAgendamento(v.id, v.data) : svc.criarAgendamento(v.data),
  );
export const useMudarSituacao = () =>
  useMutacao((v: { id: string; situacao: SituacaoAgendamento }) => svc.mudarSituacao(v.id, v.situacao));
export const useRemoverAgendamento = () => useMutacao((id: string) => svc.removerAgendamento(id));

export function useAbrirOs() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { id: string; data: AbrirOsAgendamento }) => svc.abrirOsDoAgendamento(v.id, v.data),
    onSuccess: () =>
      Promise.all([qc.invalidateQueries({ queryKey: ['agenda'] }), qc.invalidateQueries({ queryKey: ['os', 'list'] })]),
  });
}
