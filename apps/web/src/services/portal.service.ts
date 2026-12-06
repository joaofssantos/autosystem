import type { ApiItemResponse } from '@oficina/shared';
import { env } from '../lib/env.js';

const TOKEN_KEY = 'portal_token';

export function getPortalToken(): string {
  return localStorage.getItem(TOKEN_KEY) ?? '';
}

export function setPortalToken(token: string) {
  localStorage.setItem(TOKEN_KEY, token);
}

export function clearPortalToken() {
  localStorage.removeItem(TOKEN_KEY);
}

export class PortalRequestError extends Error {
  constructor(
    readonly status: number,
    readonly serverMessage?: string,
  ) {
    super('PORTAL_REQUEST_FAILED');
    this.name = 'PortalRequestError';
  }
}

async function portalFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const base = env.API_URL.replace(/\/$/, '');
  const url = `${base}${path.startsWith('/') ? path : `/${path}`}`;

  const token = getPortalToken();
  const headers = new Headers(init?.headers);
  headers.set('Content-Type', 'application/json');
  if (token) headers.set('Authorization', `Bearer ${token}`);

  const res = await fetch(url, { ...init, headers });
  const json = (await res.json()) as T;
  if (!res.ok) {
    throw new PortalRequestError(res.status, (json as { error?: { message?: string } }).error?.message);
  }
  return json;
}

export async function solicitarOtp(telefone: string) {
  return portalFetch<ApiItemResponse<{ ok: true }>>('/api/v1/portal/auth/solicitar-otp', {
    method: 'POST',
    body: JSON.stringify({ telefone }),
  });
}

export async function verificarOtp(telefone: string, otp: string) {
  return portalFetch<ApiItemResponse<{ token: string }>>('/api/v1/portal/auth/verificar-otp', {
    method: 'POST',
    body: JSON.stringify({ telefone, otp }),
  });
}

export type PortalOsRow = {
  id: string;
  numero: string;
  status: string;
  createdAt: string;
  veiculo?: { placa: string; marca: string; modelo: string } | null;
  servicos?: string[]; // opcional
};

export async function listarOsPortal() {
  return portalFetch<ApiItemResponse<PortalOsRow[]>>('/api/v1/portal/os', { method: 'GET' });
}

export type PortalOsDetalhe = PortalOsRow & {
  cliente?: { nome: string } | null;
  /** W3-B: o cliente vê o tanque e o tipo; controle interno e prioridade nunca chegam ao portal. */
  nivelTanque?: 'VAZIO' | 'QUARTO' | 'MEIO' | 'TRES_QUARTOS' | 'CHEIO' | null;
  tipoOs?: { nome: string } | null;
  desconto: string;
  total: string;
  updatedAt: string;
  itens?: Array<{
    id: string;
    descricao: string;
    tipo: 'PECA' | 'MAO_OBRA';
    fornecidoPeloCliente?: boolean;
    aprovado: boolean;
    total: string;
  }>;
};

export async function buscarOsPortal(id: string) {
  return portalFetch<ApiItemResponse<PortalOsDetalhe>>(`/api/v1/portal/os/${id}`, { method: 'GET' });
}

export async function aprovarOrcamentoPortal(id: string, itensAprovados?: string[], itensExibidos?: string[], versaoExibida?: string) {
  return portalFetch<ApiItemResponse<{ ok: true }>>(`/api/v1/portal/os/${id}/aprovar`, {
    method: 'POST',
    body: JSON.stringify({
      ...(itensAprovados?.length ? { itensAprovados } : {}),
      ...(itensExibidos ? { itensExibidos } : {}),
      ...(versaoExibida ? { versaoExibida } : {}),
    }),
  });
}

