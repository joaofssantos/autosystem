import type {
  ApiItemResponse,
  ApiListResponse,
  ApiMutationResponse,
  ResolverTemparioQueryInput,
  TemparioInput,
  TipoServicoInput,
} from '@oficina/shared';
import { api } from '../lib/api.js';

export type ListarServicosParams = {
  page?: number;
  pageSize?: number;
  categoria?: TipoServicoInput['categoria'];
  ativo?: boolean;
};

export type TipoServicoRow = {
  id: string;
  nome: string;
  categoria: TipoServicoInput['categoria'];
  descricao?: string | null;
  validadeMeses?: number | null;
  validadeKm?: number | null;
  ativo: boolean;
  createdAt: string;
  updatedAt: string;
  deletedAt?: string | null;
};

export type TemparioRow = {
  id: string;
  tipoServicoId: string;
  marca?: string | null;
  modelo?: string | null;
  anoInicio?: number | null;
  anoFim?: number | null;
  tempoHoras: string | number;
  createdAt: string;
  updatedAt: string;
  tipoServico?: { id: string; nome: string; categoria: string } | null;
};

export type ResolverTemparioResponse = { tempoHoras: number | null; fonte: 'exato' | 'modelo' | 'generico' | null };

export async function listarServicos(params: ListarServicosParams) {
  const res = await api.get<ApiListResponse<TipoServicoRow>>('/api/v1/servicos', { params });
  return res.data;
}

export async function buscarServico(id: string) {
  const res = await api.get<ApiItemResponse<TipoServicoRow & { tempario: TemparioRow[] }>>(`/api/v1/servicos/${id}`);
  return res.data;
}

export async function criarServico(body: TipoServicoInput) {
  const res = await api.post<ApiMutationResponse<TipoServicoRow>>('/api/v1/servicos', body);
  return res.data;
}

export async function atualizarServico(id: string, body: Partial<TipoServicoInput>) {
  const res = await api.put<ApiMutationResponse<TipoServicoRow>>(`/api/v1/servicos/${id}`, body);
  return res.data;
}

export async function inativarServico(id: string) {
  const res = await api.delete<ApiMutationResponse<TipoServicoRow>>(`/api/v1/servicos/${id}`);
  return res.data;
}

export type ListarTemparioParams = {
  page?: number;
  pageSize?: number;
  tipoServicoId?: string;
  marca?: string;
  modelo?: string;
};

export async function listarTempario(params: ListarTemparioParams) {
  const res = await api.get<ApiListResponse<TemparioRow>>('/api/v1/servicos/tempario', { params });
  return res.data;
}

export async function criarTempario(body: TemparioInput) {
  const res = await api.post<ApiMutationResponse<TemparioRow>>('/api/v1/servicos/tempario', body);
  return res.data;
}

export async function atualizarTempario(id: string, body: Partial<TemparioInput>) {
  const res = await api.put<ApiMutationResponse<TemparioRow>>(`/api/v1/servicos/tempario/${id}`, body);
  return res.data;
}

export async function deletarTempario(id: string) {
  const res = await api.delete<ApiMutationResponse<{ id: string }>>(`/api/v1/servicos/tempario/${id}`);
  return res.data;
}

export async function resolverTempario(params: ResolverTemparioQueryInput) {
  const res = await api.get<ApiItemResponse<ResolverTemparioResponse>>('/api/v1/servicos/tempario/resolver', { params });
  return res.data;
}

