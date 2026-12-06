import type {
  ApiItemResponse,
  ApiListResponse,
  ApiMutationResponse,
  MovimentacaoInput,
  PedidoCompraInput,
  ProdutoInput,
} from '@oficina/shared';
import { api } from '../lib/api.js';

export type ListarProdutosParams = {
  page?: number;
  pageSize?: number;
  categoria?: ProdutoInput['categoria'];
  alerta?: boolean;
  search?: string;
};

export type ProdutoRow = {
  id: string;
  codigo?: string | null;
  partNumber?: string | null;
  nome: string;
  descricao?: string | null;
  categoria: ProdutoInput['categoria'];
  unidade: string;
  /** Ausente para quem não tem `custo:ver` (a API remove o campo). */
  precoCompra?: string | number;
  precoVenda: string | number;
  lucroPadrao?: string | number | null;
  estoque: string | number;
  estoqueMinimo: string | number;
  localizacao?: string | null;
  validadeMeses?: number | null;
  validadeKm?: number | null;
  ativo: boolean;
  createdAt: string;
  updatedAt: string;
  deletedAt?: string | null;
};

export type ProdutoDetalheResponse = {
  produto: ProdutoRow;
  movimentacoes: MovimentacaoRow[];
};

export type ListarMovimentacoesParams = {
  page?: number;
  pageSize?: number;
  produtoId?: string;
  tipo?: MovimentacaoInput['tipo'];
  from?: string; // ISO
  to?: string; // ISO
};

export type MovimentacaoRow = {
  id: string;
  produtoId: string;
  tipo: MovimentacaoInput['tipo'];
  quantidade: string | number;
  custo?: string | number | null;
  motivo?: string | null;
  osId?: string | null;
  pedidoId?: string | null;
  userId: string;
  createdAt: string;
  produto?: { id: string; nome: string; unidade: string } | null;
};

export type ListarPedidosParams = {
  page?: number;
  pageSize?: number;
  status?: 'RASCUNHO' | 'ENVIADO' | 'RECEBIDO' | 'CANCELADO';
  fornecedorId?: string;
};

export type PedidoRow = {
  id: string;
  fornecedorId: string;
  status: 'RASCUNHO' | 'ENVIADO' | 'RECEBIDO' | 'CANCELADO';
  /** Ausente para quem não tem `custo:ver`. */
  total?: string | number;
  observacoes?: string | null;
  createdAt: string;
  updatedAt: string;
  fornecedor?: { id: string; nome: string } | null;
};

export type PedidoDetalheRow = PedidoRow & {
  itens: Array<{
    id: string;
    pedidoId: string;
    produtoId: string;
    quantidade: string | number;
    precoUnitario: string | number;
    produto?: { id: string; nome: string; unidade: string } | null;
  }>;
};

export async function listarProdutos(params: ListarProdutosParams) {
  const res = await api.get<ApiListResponse<ProdutoRow>>('/api/v1/estoque/produtos', { params });
  return res.data;
}

export async function listarAlertas() {
  const res = await api.get<ApiItemResponse<ProdutoRow[]>>('/api/v1/estoque/produtos/alertas');
  return res.data;
}

export async function buscarProduto(id: string) {
  const res = await api.get<ApiItemResponse<ProdutoDetalheResponse>>(`/api/v1/estoque/produtos/${id}`);
  return res.data;
}

export async function criarProduto(body: ProdutoInput) {
  const res = await api.post<ApiMutationResponse<ProdutoRow>>('/api/v1/estoque/produtos', body);
  return res.data;
}

export async function atualizarProduto(id: string, body: Partial<ProdutoInput>) {
  const res = await api.put<ApiMutationResponse<ProdutoRow>>(`/api/v1/estoque/produtos/${id}`, body);
  return res.data;
}

export async function inativarProduto(id: string) {
  const res = await api.delete<ApiMutationResponse<ProdutoRow>>(`/api/v1/estoque/produtos/${id}`);
  return res.data;
}

export async function listarMovimentacoes(params: ListarMovimentacoesParams) {
  const res = await api.get<ApiListResponse<MovimentacaoRow>>('/api/v1/estoque/movimentacoes', { params });
  return res.data;
}

export async function registrarMovimentacao(body: MovimentacaoInput & { osId?: string; pedidoId?: string }) {
  const res = await api.post<ApiMutationResponse<MovimentacaoRow>>('/api/v1/estoque/movimentacoes', body);
  return res.data;
}

export async function listarPedidos(params: ListarPedidosParams) {
  const res = await api.get<ApiListResponse<PedidoRow>>('/api/v1/estoque/pedidos', { params });
  return res.data;
}

export async function buscarPedido(id: string) {
  const res = await api.get<ApiItemResponse<PedidoDetalheRow>>(`/api/v1/estoque/pedidos/${id}`);
  return res.data;
}

export async function criarPedido(body: PedidoCompraInput) {
  const res = await api.post<ApiMutationResponse<PedidoDetalheRow>>('/api/v1/estoque/pedidos', body);
  return res.data;
}

export async function atualizarPedido(id: string, body: Partial<PedidoCompraInput>) {
  const res = await api.put<ApiMutationResponse<PedidoDetalheRow>>(`/api/v1/estoque/pedidos/${id}`, body);
  return res.data;
}

export async function enviarPedido(id: string) {
  const res = await api.post<ApiMutationResponse<PedidoRow>>(`/api/v1/estoque/pedidos/${id}/enviar`);
  return res.data;
}

export async function receberPedido(id: string) {
  const res = await api.post<ApiMutationResponse<PedidoRow>>(`/api/v1/estoque/pedidos/${id}/receber`);
  return res.data;
}

export async function cancelarPedido(id: string) {
  const res = await api.post<ApiMutationResponse<PedidoRow>>(`/api/v1/estoque/pedidos/${id}/cancelar`);
  return res.data;
}

