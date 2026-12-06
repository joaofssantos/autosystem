import type { ApiItemResponse, ApiMutationResponse } from '@oficina/shared';

import { api } from '../lib/api.js';

// W3-B — cadastro de tipos de OS.
export type TipoOsRow = { id: string; nome: string; ativo: boolean; totalOs?: number; createdAt: string; updatedAt: string };
export type TipoOsOpcao = { id: string; nome: string };

export async function listarTiposOs(params: { ativo?: boolean; search?: string } = {}) {
  const res = await api.get<{ data: TipoOsRow[] }>('/api/v1/tipos-os', { params });
  return res.data;
}

/** Opções de escolha na OS (só ativos; qualquer papel com `os:read`). */
export async function listarOpcoesTipoOs() {
  const res = await api.get<{ data: TipoOsOpcao[] }>('/api/v1/tipos-os/opcoes');
  return res.data;
}

export async function criarTipoOs(body: { nome: string }) {
  const res = await api.post<ApiMutationResponse<TipoOsRow>>('/api/v1/tipos-os', body);
  return res.data;
}

export async function atualizarTipoOs(id: string, body: { nome?: string; ativo?: boolean }) {
  const res = await api.put<ApiMutationResponse<TipoOsRow>>(`/api/v1/tipos-os/${id}`, body);
  return res.data;
}

export async function excluirTipoOs(id: string) {
  const res = await api.delete<ApiItemResponse<{ id: string }>>(`/api/v1/tipos-os/${id}`);
  return res.data;
}
