import type { ApiItemResponse, ApiMutationResponse, LimitesDesconto, LimitesEfetivos } from '@oficina/shared';
import { api } from '../lib/api.js';

export type UsuarioComLimite = {
  id: string;
  nome: string;
  email: string;
  role: string;
  ativo: boolean;
  limiteDescontoPecas: string | null;
  limiteDescontoServicos: string | null;
};

export async function listarUsuarios() {
  const res = await api.get<ApiItemResponse<UsuarioComLimite[]>>('/api/v1/usuarios');
  return res.data;
}

export async function salvarLimitesUsuario(id: string, body: LimitesDesconto) {
  const res = await api.put<ApiMutationResponse<UsuarioComLimite>>(`/api/v1/usuarios/${id}/limites-desconto`, body);
  return res.data;
}

export async function buscarLimitesDaOs(osId: string) {
  const res = await api.get<ApiItemResponse<LimitesEfetivos>>(`/api/v1/os/${osId}/limites-desconto`);
  return res.data;
}
