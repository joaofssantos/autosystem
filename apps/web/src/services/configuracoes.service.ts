import type { ApiItemResponse, ApiMutationResponse, MetodoPreco } from '@oficina/shared';
import { api } from '../lib/api.js';

export type Configuracao = {
  nomeOficina: string;
  cnpj?: string | null;
  ie?: string | null;
  im?: string | null;
  telefone?: string | null;
  email?: string | null;
  site?: string | null;
  endereco?: unknown | null;
  logoUrl?: string | null;
  textoGarantia?: string | null;
  valorHoraPadrao?: string | number | null;
  osNumeroInicial?: number | null;
  diasGarantia?: number | null;
  whatsappProvider?: string | null;
  whatsappApiUrl?: string | null;
  whatsappApiKey?: string | null;
  whatsappNumero?: string | null;
  placaApiUrl?: string | null;
  placaApiKey?: string | null;
  msgOrcamento?: string | null;
  msgOsEntregue?: string | null;
  msgLembreteRevisao?: string | null;
  faturarSomenteComPagamento?: boolean;
  itensNascemAprovados?: boolean;
  limiteDescontoPecas?: string | number | null;
  limiteDescontoServicos?: string | number | null;
  metodoPreco?: MetodoPreco;
  /** AAAA-MM-DD (data de calendário). */
  inicioApuracao?: string | null;
  /** % de lucro desejado (0 ≤ x < 100). */
  metaLucroEquipe?: string | number | null;
  /** Alíquotas estimadas de imposto do DRE, em % (0 ≤ x < 100). */
  aliquotaServicos?: string | number | null;
  aliquotaPecas?: string | number | null;
  updatedAt?: string;
};

export async function buscarConfiguracao() {
  const res = await api.get<ApiItemResponse<Configuracao>>('/api/v1/configuracoes');
  return res.data;
}

export async function atualizarConfiguracao(body: Partial<Configuracao>) {
  const res = await api.put<ApiMutationResponse<Configuracao>>('/api/v1/configuracoes', body);
  return res.data;
}

export async function gerarUrlLogo(body: { fileName: string; contentType: string }) {
  const res = await api.post<ApiItemResponse<{ presignedUrl: string; fileUrl: string }>>('/api/v1/configuracoes/logo', body);
  return res.data;
}

export async function testarWhatsapp() {
  const res = await api.get<ApiItemResponse<{ ok: boolean; erro?: string }>>('/api/v1/configuracoes/testar-whatsapp');
  return res.data;
}

