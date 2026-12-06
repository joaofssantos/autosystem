import type {
  ApiItemResponse,
  ApiMutationResponse,
  AtualizarVendaInput,
  AtualizarVendaItemInput,
  CancelarVendaInput,
  CriarVendaInput,
  FinalizarVendaInput,
  LimitesEfetivos,
  ListarVendasQueryInput,
  ApiMeta,
  TotaisVendasDTO,
  VendaDTO,
  VendaItemInput,
  VendaResumoDTO,
} from '@oficina/shared';
import { api } from '../lib/api.js';

// Venda de balcão (W1-11).
const base = '/api/v1/balcao/vendas';

export type ListaVendas = { data: VendaResumoDTO[]; meta: ApiMeta; totais: TotaisVendasDTO };

export async function listarVendas(params: ListarVendasQueryInput) {
  return (await api.get<ListaVendas>(base, { params })).data;
}
export async function buscarVenda(id: string) {
  return (await api.get<ApiItemResponse<VendaDTO>>(`${base}/${id}`)).data;
}
export async function criarVenda(body: CriarVendaInput) {
  return (await api.post<ApiMutationResponse<VendaDTO>>(base, body)).data;
}
export async function atualizarVenda(id: string, body: AtualizarVendaInput) {
  return (await api.put<ApiMutationResponse<VendaDTO>>(`${base}/${id}`, body)).data;
}
export async function excluirVenda(id: string) {
  return (await api.delete<ApiMutationResponse<{ id: string }>>(`${base}/${id}`)).data;
}
export async function adicionarItem(id: string, body: VendaItemInput) {
  return (await api.post<ApiMutationResponse<VendaDTO>>(`${base}/${id}/itens`, body)).data;
}
export async function atualizarItem(id: string, itemId: string, body: AtualizarVendaItemInput) {
  return (await api.put<ApiMutationResponse<VendaDTO>>(`${base}/${id}/itens/${itemId}`, body)).data;
}
export async function removerItem(id: string, itemId: string) {
  return (await api.delete<ApiMutationResponse<VendaDTO>>(`${base}/${id}/itens/${itemId}`)).data;
}
export async function finalizarVenda(id: string, body: FinalizarVendaInput) {
  return (await api.post<ApiMutationResponse<VendaDTO>>(`${base}/${id}/finalizar`, body)).data;
}
export async function cancelarVenda(id: string, body: CancelarVendaInput) {
  return (await api.post<ApiMutationResponse<VendaDTO>>(`${base}/${id}/cancelar`, body)).data;
}
export async function limitesDesconto(clienteId?: string | null) {
  return (
    await api.get<ApiItemResponse<LimitesEfetivos>>('/api/v1/balcao/limites-desconto', {
      params: clienteId ? { clienteId } : {},
    })
  ).data;
}
