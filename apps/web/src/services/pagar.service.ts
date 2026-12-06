import type {
  ApiItemResponse,
  ApiListResponse,
  ApiMutationResponse,
  AtualizarCategoriaFinanceiraInput,
  BaixaPagarDTO,
  BaixarTituloPagarInput,
  CategoriaFinanceiraDTO,
  CategoriaFinanceiraInput,
  DespesaLancadaDTO,
  EditarTituloPagarInput,
  EscopoParcela,
  LancarDespesaInput,
  ListarTitulosPagarQueryInput,
  ResumoTitulosPagarDTO,
  TituloPagarDTO,
} from '@oficina/shared';
import { api } from '../lib/api.js';

const base = '/api/v1/financeiro';

export async function listarCategorias() {
  return (await api.get<{ data: CategoriaFinanceiraDTO[] }>(`${base}/categorias`)).data;
}
export async function criarCategoria(body: CategoriaFinanceiraInput) {
  return (await api.post<ApiMutationResponse<CategoriaFinanceiraDTO>>(`${base}/categorias`, body)).data;
}
export async function atualizarCategoria(id: string, body: AtualizarCategoriaFinanceiraInput) {
  return (await api.put<ApiMutationResponse<CategoriaFinanceiraDTO>>(`${base}/categorias/${id}`, body)).data;
}
export async function definirCategoriaComissao(id: string, comissao: boolean) {
  return (await api.put<ApiMutationResponse<CategoriaFinanceiraDTO>>(`${base}/categorias/${id}/comissao`, { comissao })).data;
}
export async function definirCategoriaMarca(id: string, chave: 'FORNECEDOR_PECAS' | 'IMPOSTOS', marcada: boolean) {
  return (await api.put<ApiMutationResponse<CategoriaFinanceiraDTO>>(`${base}/categorias/${id}/marca`, { chave, marcada })).data;
}
export async function removerCategoria(id: string) {
  return (await api.delete<ApiMutationResponse<{ id: string }>>(`${base}/categorias/${id}`)).data;
}

export async function lancarDespesa(body: LancarDespesaInput) {
  return (await api.post<ApiMutationResponse<DespesaLancadaDTO>>(`${base}/despesas`, body)).data;
}

export type ListaTitulosPagarResponse = ApiListResponse<TituloPagarDTO> & { resumo: ResumoTitulosPagarDTO };
export async function listarTitulosPagar(params: ListarTitulosPagarQueryInput) {
  return (await api.get<ListaTitulosPagarResponse>(`${base}/titulos-pagar`, { params })).data;
}
export async function buscarTituloPagar(id: string) {
  return (await api.get<ApiItemResponse<TituloPagarDTO>>(`${base}/titulos-pagar/${id}`)).data;
}
export async function editarTituloPagar(id: string, body: EditarTituloPagarInput) {
  return (await api.put<ApiMutationResponse<TituloPagarDTO>>(`${base}/titulos-pagar/${id}`, body)).data;
}
export async function cancelarTituloPagar(id: string, escopo: EscopoParcela) {
  return (await api.post<ApiMutationResponse<TituloPagarDTO>>(`${base}/titulos-pagar/${id}/cancelar`, { escopo })).data;
}
export async function baixarTituloPagar(id: string, body: BaixarTituloPagarInput) {
  return (await api.post<ApiMutationResponse<{ baixa: BaixaPagarDTO; titulo: TituloPagarDTO }>>(`${base}/titulos-pagar/${id}/baixas`, body)).data;
}
export async function estornarBaixaPagar(baixaId: string) {
  return (await api.post<ApiMutationResponse<TituloPagarDTO>>(`${base}/baixas-pagar/${baixaId}/estornar`, {})).data;
}
