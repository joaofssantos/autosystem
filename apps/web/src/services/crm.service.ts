import type { ApiItemResponse, ApiListResponse } from '@oficina/shared';
import { api } from '../lib/api.js';

export type SegmentoCliente = 'ativo' | 'em_risco' | 'inativo' | 'vip';

export type SegmentosCrm = { ativos: number; emRisco: number; inativos: number; vip: number };

export async function getSegmentos() {
  const res = await api.get<ApiItemResponse<SegmentosCrm>>('/api/v1/crm/segmentos');
  return res.data;
}

export type ClienteCrmRow = {
  id: string;
  nome: string;
  whatsapp?: string | null;
  segmento: SegmentoCliente;
  ultimaVisita?: string | null;
  ultimoContato?: string | null;
  kmEstimado?: number | null;
};

export type ListarClientesCrmParams = {
  page?: number;
  pageSize?: number;
  search?: string;
  segmento?: SegmentoCliente;
};

export async function listarClientes(params: ListarClientesCrmParams) {
  const res = await api.get<ApiListResponse<ClienteCrmRow>>('/api/v1/crm/clientes', { params });
  return res.data;
}

export type EnviarMensagemBody = {
  clienteIds: string[];
  mensagem: string;
  tipo: 'texto' | 'os_pdf';
};

export async function enviarMensagem(body: EnviarMensagemBody) {
  const res = await api.post<ApiItemResponse<{ jobId: string }>>('/api/v1/crm/mensagem', body);
  return res.data;
}

export type InteracaoCrmRow = {
  id: string;
  clienteId: string;
  tipo: string;
  canal: string;
  mensagem: string;
  status: string;
  erro?: string | null;
  osId?: string | null;
  createdAt: string;
};

export type ListarInteracoesParams = {
  page?: number;
  pageSize?: number;
  clienteId?: string;
  tipo?: string;
  de?: string;
  ate?: string;
};

export async function listarInteracoes(params: ListarInteracoesParams) {
  const res = await api.get<ApiListResponse<InteracaoCrmRow>>('/api/v1/crm/interacoes', { params });
  return res.data;
}

export type ConfiguracaoCrm = {
  lembreteInatividade: boolean;
  diasInatividade: number;
  lembreteAniversario: boolean;
  mensagemAniversario: string;
  lembreteRevisao: boolean;
  kmAntecedencia: number;
  diasAntecedenciaPreventiva: number;
  mensagemPreventiva: string;
  mensagemCobranca: string;
  diasEntreCobrancas: number;
  cobrancaAutomatica: boolean;
  diasAtrasoMinimo: number;
  updatedAt: string;
};

export async function buscarConfig() {
  const res = await api.get<ApiItemResponse<ConfiguracaoCrm>>('/api/v1/crm/lembretes');
  return res.data;
}

export type AtualizarConfiguracaoCrmBody = Partial<Omit<ConfiguracaoCrm, 'updatedAt'>>;

export async function atualizarConfig(body: AtualizarConfiguracaoCrmBody) {
  const res = await api.put<ApiItemResponse<ConfiguracaoCrm>>('/api/v1/crm/lembretes', body);
  return res.data;
}

