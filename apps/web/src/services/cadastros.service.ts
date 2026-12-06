import type {
  ApiItemResponse,
  ApiListResponse,
  ApiMutationResponse,
  ClienteInput,
  FornecedorInput,
  FuncionarioInput,
  TipoCliente,
  TipoComissao,
  VeiculoInput,
} from '@oficina/shared';
import { api } from '../lib/api.js';

export type ClienteListItem = {
  id: string;
  tipo: TipoCliente;
  nome: string;
  documento?: string | null;
  email?: string | null;
  telefone?: string | null;
  whatsapp?: string | null;
  dataNascimento?: string | null;
  endereco?: unknown;
  observacoes?: string | null;
  ativo?: boolean;
  _count?: { veiculos: number };
};

export type VeiculoListItem = {
  id: string;
  clienteId: string;
  placa: string;
  marca: string;
  modelo: string;
  ano: number;
  cor?: string | null;
  km: number;
  combustivel?: string | null;
  chassi?: string | null;
  renavam?: string | null;
  cliente?: { id: string; nome: string } | null;
  dadosTecnicos?: unknown;
};

export type FuncionarioListItem = {
  id: string;
  nome: string;
  documento?: string | null;
  email?: string | null;
  telefone?: string | null;
  especialidades: string[];
  tipoComissao: TipoComissao;
  percentualComissao?: number | null;
  valorComissaoFixo?: number | null;
  valorHora?: number | null;
  ativo: boolean;
};

export type FornecedorListItem = {
  id: string;
  nome: string;
  documento?: string | null;
  email?: string | null;
  telefone?: string | null;
  contato?: string | null;
  ativo?: boolean;
};

export const clientesApi = {
  listar: async (params: { page?: number; pageSize?: number; search?: string; tipo?: 'PF' | 'PJ'; ativo?: boolean }) => {
    const res = await api.get<ApiListResponse<ClienteListItem>>('/api/v1/clientes', { params });
    return res.data;
  },
  buscarPorId: async (id: string) => {
    const res = await api.get<ApiItemResponse<ClienteListItem & { veiculos?: VeiculoListItem[] }>>(`/api/v1/clientes/${id}`);
    return res.data;
  },
  criar: async (data: ClienteInput) => {
    const res = await api.post<ApiMutationResponse<{ id: string } & Partial<ClienteListItem>>>('/api/v1/clientes', data);
    return res.data;
  },
  atualizar: async (id: string, data: Partial<ClienteInput>) => {
    const res = await api.put<ApiMutationResponse<{ id: string } & Partial<ClienteListItem>>>(`/api/v1/clientes/${id}`, data);
    return res.data;
  },
  deletar: async (id: string) => {
    const res = await api.delete<ApiMutationResponse<{ id: string }>>(`/api/v1/clientes/${id}`);
    return res.data;
  },
  historico: async (id: string) => {
    const res = await api.get<ApiItemResponse<unknown[]>>(`/api/v1/clientes/${id}/historico`);
    return res.data;
  },
};

export const veiculosApi = {
  listar: async (params: { page?: number; pageSize?: number; clienteId?: string; search?: string }) => {
    const res = await api.get<ApiListResponse<VeiculoListItem>>('/api/v1/veiculos', { params });
    return res.data;
  },
  buscarPorId: async (id: string) => {
    const res = await api.get<ApiItemResponse<VeiculoListItem & { historicoOs?: unknown[] }>>(`/api/v1/veiculos/${id}`);
    return res.data;
  },
  criar: async (data: VeiculoInput) => {
    const res = await api.post<ApiMutationResponse<VeiculoListItem>>('/api/v1/veiculos', data);
    return res.data;
  },
  atualizar: async (id: string, data: Partial<VeiculoInput>) => {
    const res = await api.put<ApiMutationResponse<VeiculoListItem>>(`/api/v1/veiculos/${id}`, data);
    return res.data;
  },
  deletar: async (id: string) => {
    const res = await api.delete<ApiMutationResponse<{ id: string }>>(`/api/v1/veiculos/${id}`);
    return res.data;
  },
};

export const funcionariosApi = {
  listar: async (params: { page?: number; pageSize?: number; ativo?: boolean; especialidade?: string }) => {
    const res = await api.get<ApiListResponse<FuncionarioListItem>>('/api/v1/funcionarios', { params });
    return res.data;
  },
  buscarPorId: async (id: string) => {
    const res = await api.get<ApiItemResponse<FuncionarioListItem>>(`/api/v1/funcionarios/${id}`);
    return res.data;
  },
  criar: async (data: FuncionarioInput) => {
    const res = await api.post<ApiMutationResponse<FuncionarioListItem>>('/api/v1/funcionarios', data);
    return res.data;
  },
  atualizar: async (id: string, data: Partial<FuncionarioInput>) => {
    const res = await api.put<ApiMutationResponse<FuncionarioListItem>>(`/api/v1/funcionarios/${id}`, data);
    return res.data;
  },
  deletar: async (id: string) => {
    const res = await api.delete<ApiMutationResponse<{ id: string }>>(`/api/v1/funcionarios/${id}`);
    return res.data;
  },
  comissoes: async (id: string, mes: string) => {
    const res = await api.get<ApiItemResponse<unknown>>(`/api/v1/funcionarios/${id}/comissoes`, { params: { mes } });
    return res.data;
  },
};

export const fornecedoresApi = {
  listar: async (params: { page?: number; pageSize?: number; search?: string; ativo?: boolean }) => {
    const res = await api.get<ApiListResponse<FornecedorListItem>>('/api/v1/fornecedores', { params });
    return res.data;
  },
  buscarPorId: async (id: string) => {
    const res = await api.get<ApiItemResponse<FornecedorListItem>>(`/api/v1/fornecedores/${id}`);
    return res.data;
  },
  criar: async (data: FornecedorInput) => {
    const res = await api.post<ApiMutationResponse<FornecedorListItem>>('/api/v1/fornecedores', data);
    return res.data;
  },
  atualizar: async (id: string, data: Partial<FornecedorInput>) => {
    const res = await api.put<ApiMutationResponse<FornecedorListItem>>(`/api/v1/fornecedores/${id}`, data);
    return res.data;
  },
  deletar: async (id: string) => {
    const res = await api.delete<ApiMutationResponse<{ id: string }>>(`/api/v1/fornecedores/${id}`);
    return res.data;
  },
};
