import type {
  ApiItemResponse,
  ApiListResponse,
  ApiMutationResponse,
  AdicionarItemInput,
  CriarOsInput,
  NivelTanque,
  TransitarStatusInput,
} from '@oficina/shared';
import { api } from '../lib/api.js';

export type StatusOs =
  | 'ABERTA'
  | 'AGUARDANDO_APROVACAO'
  | 'APROVADA'
  | 'EM_EXECUCAO'
  | 'AGUARDANDO_PECA'
  | 'PRONTA'
  | 'ENTREGUE'
  | 'CANCELADA';

export type ListarOsParams = {
  page?: number;
  pageSize?: number;
  status?: StatusOs;
  clienteId?: string;
  veiculoId?: string;
  from?: string; // ISO
  to?: string; // ISO
  /** W3-B */
  prioridade?: boolean;
  tipoOsId?: string; // uuid ou 'sem-tipo'
  search?: string;
  semVaga?: boolean;
};

export type OsRow = {
  id: string;
  numero: string;
  status: StatusOs;
  kmEntrada: number;
  kmSaida?: number | null;
  previsaoEntrega?: string | null;
  descricaoCliente?: string | null;
  observacoes?: string | null;
  desconto?: string | number;
  totalPecas?: string | number;
  totalMaoObra?: string | number;
  total?: string | number;
  faturadaEm?: string | null;
  /** W3-B: dados de cabeçalho (não mexem em total, estoque, comissão nem títulos). */
  tipoOsId?: string | null;
  tipoOs?: { id: string; nome: string; ativo?: boolean } | null;
  prioridade?: boolean;
  nivelTanque?: NivelTanque | null;
  controleInterno?: string | null;
  createdAt: string;
  updatedAt: string;
  cliente?: { id: string; nome: string } | null;
  veiculo?: { id: string; placa: string; marca: string; modelo: string } | null;
};

export type OsGrupoRow = {
  id: string;
  ordemServicoId: string;
  nome: string;
  ordem: number;
  subtotal: string | number;
};

export type OsItemRow = {
  id: string;
  ordemServicoId: string;
  grupoId?: string | null;
  tipo: 'PECA' | 'MAO_OBRA';
  produtoId?: string | null;
  tipoServicoId?: string | null;
  funcionarioId?: string | null;
  descricao: string;
  quantidade: string | number;
  precoUnitario: string | number;
  desconto: string | number;
  total: string | number;
  fornecidoPeloCliente: boolean;
  /** W3-A: só peça. ESTOQUE baixa na entrega; COMPRA_OS e CLIENTE não mexem em estoque. */
  origem?: 'ESTOQUE' | 'COMPRA_OS' | 'CLIENTE' | null;
  fornecedor?: { id: string; nome: string } | null;
  /** W3-A: ausente para quem não tem `custo:ver` (a API remove o campo); nulo = custo da compra pendente. */
  custoUnitario?: string | number | null;
  observacoes?: string | null;
  aprovado: boolean;
};

export type OsDetalhe = OsRow & {
  cliente?: {
    id: string;
    nome: string;
    documento?: string | null;
    telefone?: string | null;
    email?: string | null;
  } | null;
  veiculo?: {
    id: string;
    placa: string;
    marca: string;
    modelo: string;
    anoFabricacao?: number | null;
    anoModelo?: number | null;
    km?: number | null;
  } | null;
  grupos: OsGrupoRow[];
  itens: OsItemRow[];
};

export type CriarGrupoBody = { nome: string; ordem?: number };
export type AtualizarGrupoBody = Partial<CriarGrupoBody>;

export type AtualizarOsBody = Partial<{
  kmEntrada: number;
  descricaoCliente: string;
  observacoes: string;
  previsaoEntrega: string;
  desconto: number;
  tipoOsId: string | null;
  prioridade: boolean;
  nivelTanque: NivelTanque | null;
  controleInterno: string | null;
}>;

export async function listarOs(params: ListarOsParams) {
  const res = await api.get<ApiListResponse<OsRow>>('/api/v1/os', { params });
  return res.data;
}

export async function buscarOs(id: string) {
  const res = await api.get<ApiItemResponse<OsDetalhe>>(`/api/v1/os/${id}`);
  return res.data;
}

export async function criarOs(body: CriarOsInput) {
  const res = await api.post<ApiMutationResponse<OsRow>>('/api/v1/os', body);
  return res.data;
}

export async function atualizarOs(id: string, body: AtualizarOsBody) {
  const res = await api.put<ApiMutationResponse<OsRow>>(`/api/v1/os/${id}`, body);
  return res.data;
}

export async function transitarStatus(osId: string, body: TransitarStatusInput) {
  const res = await api.post<ApiMutationResponse<OsRow>>(`/api/v1/os/${osId}/status`, body);
  return res.data;
}

export async function faturarOs(osId: string) {
  const res = await api.post<ApiMutationResponse<OsRow>>(`/api/v1/os/${osId}/faturar`);
  return res.data;
}

export async function estornarFaturamento(osId: string) {
  const res = await api.post<ApiMutationResponse<OsRow>>(`/api/v1/os/${osId}/estornar-faturamento`);
  return res.data;
}

export async function adicionarGrupo(osId: string, body: CriarGrupoBody) {
  const res = await api.post<ApiMutationResponse<OsGrupoRow>>(`/api/v1/os/${osId}/grupos`, body);
  return res.data;
}

export async function deletarGrupo(osId: string, grupoId: string) {
  const res = await api.delete<ApiMutationResponse<{ id: string }>>(`/api/v1/os/${osId}/grupos/${grupoId}`);
  return res.data;
}

export async function adicionarItem(osId: string, body: AdicionarItemInput) {
  const res = await api.post<ApiMutationResponse<OsItemRow> & { avisos?: Array<{ codigo: string; mensagem: string }> }>(`/api/v1/os/${osId}/itens`, body);
  return res.data;
}

export async function deletarItem(osId: string, itemId: string) {
  const res = await api.delete<ApiMutationResponse<{ id: string }>>(`/api/v1/os/${osId}/itens/${itemId}`);
  return res.data;
}

export async function alternarAprovacaoItem(osId: string, itemId: string, aprovado: boolean) {
  const res = await api.patch<ApiMutationResponse<OsItemRow>>(`/api/v1/os/${osId}/itens/${itemId}/aprovacao`, { aprovado });
  return res.data;
}

/** W3-A (M-1): informa/corrige o custo da peça comprada em qualquer status da OS (só quem vê custo). */
export async function informarCustoItem(osId: string, itemId: string, body: { custoUnitario: number; fornecedorId?: string | null }) {
  const res = await api.patch<ApiMutationResponse<OsItemRow>>(`/api/v1/os/${osId}/itens/${itemId}/custo`, body);
  return res.data;
}

export type ClienteOption = { id: string; nome: string; documento?: string | null };
export async function buscarClientes(params: { search?: string }) {
  const res = await api.get<ApiListResponse<ClienteOption>>('/api/v1/clientes', {
    params: { page: 1, pageSize: 20, search: params.search },
  });
  return res.data;
}

export type VeiculoOption = { id: string; placa: string; marca: string; modelo: string; anoFabricacao?: number | null; anoModelo?: number | null };
export async function buscarVeiculos(params: { clienteId: string }) {
  const res = await api.get<ApiListResponse<VeiculoOption>>('/api/v1/veiculos', {
    params: { page: 1, pageSize: 50, clienteId: params.clienteId },
  });
  return res.data;
}

export type TipoServicoOption = { id: string; nome: string; categoria: string };
export async function listarTipoServicos() {
  const res = await api.get<ApiListResponse<TipoServicoOption>>('/api/v1/servicos', { params: { page: 1, pageSize: 200, ativo: true } });
  return res.data;
}

export type ProdutoOption = {
  id: string;
  nome: string;
  codigo?: string | null;
  precoVenda: string | number;
  /** Ausente para quem não tem `custo:ver`. */
  precoCompra?: string | number | null;
  unidade: string;
};
export async function listarProdutos() {
  const res = await api.get<ApiListResponse<ProdutoOption>>('/api/v1/estoque/produtos', { params: { page: 1, pageSize: 200 } });
  return res.data;
}

export type FuncionarioOption = { id: string; nome: string };
export async function listarFuncionarios() {
  const res = await api.get<ApiListResponse<FuncionarioOption>>('/api/v1/funcionarios', { params: { page: 1, pageSize: 200 } });
  return res.data;
}

export type ResolverTemparioFonte = 'exato' | 'modelo' | 'generico' | null;
export async function resolverTempario(params: { tipoServicoId: string; marca?: string; modelo?: string; ano?: number }) {
  const res = await api.get<ApiItemResponse<{ tempoHoras: number | null; fonte: ResolverTemparioFonte }>>('/api/v1/servicos/tempario/resolver', {
    params,
  });
  return res.data;
}

