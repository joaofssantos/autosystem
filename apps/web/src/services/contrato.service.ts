import type { ApiItemResponse, ApiMutationResponse } from '@oficina/shared';
import { api } from '../lib/api.js';

export type ContratoData = {
  osId: string;
  numero: string;
  texto: string;
  contratoUrl?: string | null;
  assinado: boolean;
  assinadoEm?: string | null;
};

export async function buscarContrato(osId: string) {
  const res = await api.get<ApiItemResponse<ContratoData>>(`/api/v1/os/${osId}/contrato`);
  return res.data;
}

export async function gerarContratoTexto(osId: string) {
  const res = await api.post<ApiItemResponse<{ texto: string }>>(`/api/v1/os/${osId}/contrato/gerar`);
  return res.data;
}

export async function salvarContratoTexto(osId: string, texto: string) {
  const res = await api.put<ApiMutationResponse<{ osId: string; texto: string }>>(`/api/v1/os/${osId}/contrato`, { texto });
  return res.data;
}

export async function assinarContrato(osId: string, assinaturaBase64: string) {
  const res = await api.post<ApiMutationResponse<{ osId: string; contratoUrl: string | null; assinadoEm: string | null }>>(
    `/api/v1/os/${osId}/contrato/assinar`,
    { assinaturaBase64 },
  );
  return res.data;
}

export async function enviarContratoWhatsapp(osId: string) {
  const res = await api.post<ApiMutationResponse<{ ok: true }>>(`/api/v1/os/${osId}/contrato/enviar-whatsapp`);
  return res.data;
}

