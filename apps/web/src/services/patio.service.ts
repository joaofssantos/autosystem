import type {
  ApiItemResponse,
  ApiListResponse,
  ApiMutationResponse,
  VagaStatus,
  VagaInput,
  AlocacaoInput,
} from '@oficina/shared';
import { api } from '../lib/api.js';

export type ListarVagasParams = {
  page?: number;
  pageSize?: number;
  tipo?: VagaInput['tipo'];
  status?: VagaStatus['status'];
};

export type ListarAlocacoesParams = {
  page?: number;
  pageSize?: number;
  vagaId?: string;
  funcionarioId?: string;
  ordemServicoId?: string;
};

export type VagaRow = {
  id: string;
  codigo: string;
  nome: string;
  tipo: VagaInput['tipo'];
  capacidade: number;
  observacoes?: string | null;
  ativo: boolean;
  status: 'LIVRE' | 'OCUPADA' | 'RESERVADA' | 'MANUTENCAO';
  statusAtual?: 'LIVRE' | 'OCUPADA' | 'RESERVADA' | 'MANUTENCAO';
  createdAt: string;
  updatedAt: string;
};

export type AlocacaoRow = {
  id: string;
  vagaId: string;
  ordemServicoId: string;
  funcionarioId?: string | null;
  inicio: string;
  fim?: string | null;
  ativa: boolean;
  vaga?: { id: string; codigo: string; nome: string; tipo: string } | null;
  funcionario?: { id: string; nome: string } | null;
  ordemServico?: {
    id: string;
    numero: string;
    status: string;
    createdAt: string;
    veiculo?: { id: string; placa: string; marca: string; modelo: string } | null;
    cliente?: { id: string; nome: string } | null;
  } | null;
};

export async function getPatioStatus() {
  const res = await api.get<ApiItemResponse<VagaStatus[]>>('/api/v1/patio/status');
  return res.data;
}

export async function listarVagas(params: ListarVagasParams) {
  const res = await api.get<ApiListResponse<VagaRow>>('/api/v1/patio/vagas', { params });
  return res.data;
}

export async function criarVaga(body: VagaInput) {
  const res = await api.post<ApiMutationResponse<VagaRow>>('/api/v1/patio/vagas', body);
  return res.data;
}

export async function atualizarVaga(id: string, body: Partial<VagaInput>) {
  const res = await api.put<ApiMutationResponse<VagaRow>>(`/api/v1/patio/vagas/${id}`, body);
  return res.data;
}

export async function deletarVaga(id: string) {
  const res = await api.delete<ApiMutationResponse<{ id: string }>>(`/api/v1/patio/vagas/${id}`);
  return res.data;
}

export async function toggleManutencao(id: string) {
  const res = await api.post<ApiMutationResponse<VagaRow>>(`/api/v1/patio/vagas/${id}/manutencao`);
  return res.data;
}

export async function listarAlocacoes(params: ListarAlocacoesParams) {
  const res = await api.get<ApiListResponse<AlocacaoRow>>('/api/v1/patio/alocacoes', { params });
  return res.data;
}

export async function criarAlocacao(body: AlocacaoInput) {
  const res = await api.post<ApiMutationResponse<AlocacaoRow>>('/api/v1/patio/alocacoes', body);
  return res.data;
}

export async function encerrarAlocacao(id: string) {
  const res = await api.put<ApiMutationResponse<AlocacaoRow>>(`/api/v1/patio/alocacoes/${id}/encerrar`);
  return res.data;
}

