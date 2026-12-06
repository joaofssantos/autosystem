import type {
  ApiItemResponse,
  ApiListResponse,
  ApiMutationResponse,
  AtualizarContaFinanceiraInput,
  AtualizarFormaPagamentoInput,
  BaixaTituloDTO,
  BaixarTituloInput,
  ContaFinanceiraDTO,
  ContaFinanceiraInput,
  EstornarPagamentoInput,
  FormaPagamentoDTO,
  FormaPagamentoInput,
  InadimplenteDTO,
  LancarPagamentoInput,
  ListarTitulosQueryInput,
  PagamentoOsDTO,
  PagamentosDaOsDTO,
  ResumoTitulosDTO,
  TituloReceberDTO,
} from '@oficina/shared';
import { api } from '../lib/api.js';

const base = '/api/v1/financeiro';

// ---------- Contas ----------
export async function listarContas() {
  return (await api.get<{ data: ContaFinanceiraDTO[] }>(`${base}/contas`)).data;
}
export async function criarConta(body: ContaFinanceiraInput) {
  return (await api.post<ApiMutationResponse<ContaFinanceiraDTO>>(`${base}/contas`, body)).data;
}
export async function atualizarConta(id: string, body: AtualizarContaFinanceiraInput) {
  return (await api.put<ApiMutationResponse<ContaFinanceiraDTO>>(`${base}/contas/${id}`, body)).data;
}
export async function removerConta(id: string) {
  return (await api.delete<ApiMutationResponse<{ id: string }>>(`${base}/contas/${id}`)).data;
}

// ---------- Formas de pagamento ----------
export async function listarFormas() {
  return (await api.get<{ data: FormaPagamentoDTO[] }>(`${base}/formas-pagamento`)).data;
}
export async function criarForma(body: FormaPagamentoInput) {
  return (await api.post<ApiMutationResponse<FormaPagamentoDTO>>(`${base}/formas-pagamento`, body)).data;
}
export async function atualizarForma(id: string, body: AtualizarFormaPagamentoInput) {
  return (await api.put<ApiMutationResponse<FormaPagamentoDTO>>(`${base}/formas-pagamento/${id}`, body)).data;
}
export async function removerForma(id: string) {
  return (await api.delete<ApiMutationResponse<{ id: string }>>(`${base}/formas-pagamento/${id}`)).data;
}

// ---------- Pagamentos da OS ----------
export async function pagamentosDaOs(osId: string) {
  return (await api.get<ApiItemResponse<PagamentosDaOsDTO>>(`/api/v1/os/${osId}/pagamentos`)).data;
}
export async function lancarPagamento(osId: string, body: LancarPagamentoInput) {
  return (await api.post<ApiMutationResponse<PagamentoOsDTO>>(`/api/v1/os/${osId}/pagamentos`, body)).data;
}
export async function estornarPagamento(osId: string, pagamentoId: string, body: EstornarPagamentoInput) {
  return (await api.post<ApiMutationResponse<PagamentoOsDTO>>(`/api/v1/os/${osId}/pagamentos/${pagamentoId}/estornar`, body)).data;
}

// ---------- Títulos ----------
export type ListaTitulosResponse = ApiListResponse<TituloReceberDTO> & { resumo: ResumoTitulosDTO };
export async function listarTitulos(params: ListarTitulosQueryInput) {
  return (await api.get<ListaTitulosResponse>(`${base}/titulos`, { params })).data;
}
export async function baixarTitulo(tituloId: string, body: BaixarTituloInput) {
  return (await api.post<ApiMutationResponse<BaixaTituloDTO>>(`${base}/titulos/${tituloId}/baixas`, body)).data;
}

// ---------- Inadimplência ----------
export async function enviarCobranca(clienteId: string, forcar = false) {
  return (
    await api.post<ApiMutationResponse<{ interacaoId: string; mensagem: string }>>(`${base}/inadimplentes/${clienteId}/cobrar`, forcar ? { forcar: true } : {})
  ).data;
}
export async function listarInadimplentes() {
  return (await api.get<{ data: InadimplenteDTO[] }>(`${base}/inadimplentes`)).data;
}
