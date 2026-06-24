import type { ApiMutationResponse } from '@oficina/shared';
import { api } from '../lib/api.js';

export type NotificacaoTipo =
  | 'OS_PRONTA'
  | 'ESTOQUE_CRITICO'
  | 'ORCAMENTO_APROVADO'
  | 'OS_PARADA'
  | 'OS_ALOCADA';

export type Notificacao = {
  id: string;
  usuarioId: string;
  tipo: NotificacaoTipo;
  titulo: string;
  mensagem: string;
  lida: boolean;
  link?: string | null;
  createdAt: string;
  lidaEm?: string | null;
};

export async function listarNotificacoes() {
  const res = await api.get<{ data: Notificacao[]; naoLidas: number }>('/api/v1/notificacoes');
  return res.data;
}

export async function marcarNotificacaoLida(id: string) {
  const res = await api.post<ApiMutationResponse<Notificacao>>(`/api/v1/notificacoes/${id}/ler`);
  return res.data;
}

export async function marcarTodasNotificacoesLidas() {
  const res = await api.post<ApiMutationResponse<{ ok: true }>>('/api/v1/notificacoes/ler-todas');
  return res.data;
}

