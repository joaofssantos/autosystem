import type {
  ApiListResponse,
  ConfirmarImportacaoNfeInput,
  ImportacaoNfeResumoDTO,
  ParametrosImportacaoNfe,
  PreviaImportacaoNfeDTO,
  ResultadoImportacaoNfeDTO,
} from '@oficina/shared';
import { api } from '../lib/api.js';

const base = '/api/v1/estoque/importacao-nfe';

/** Passo 1: lê o XML e propõe. Não grava nada. */
export async function previaImportacao(arquivo: File, parametros: ParametrosImportacaoNfe) {
  const form = new FormData();
  form.append('arquivo', arquivo, arquivo.name);
  const params = new URLSearchParams({
    considerarDesconto: String(parametros.considerarDesconto),
    atualizacao: parametros.atualizacao,
    lancarFinanceiro: String(parametros.lancarFinanceiro),
    casamentoPadrao: parametros.casamentoPadrao,
  });
  return (await api.post<{ data: PreviaImportacaoNfeDTO }>(`${base}/previa?${params.toString()}`, form)).data.data;
}

/** Passo 2: grava tudo numa transação só (o servidor refaz as contas a partir do XML). */
export async function confirmarImportacao(body: ConfirmarImportacaoNfeInput) {
  return (await api.post<{ data: ResultadoImportacaoNfeDTO }>(`${base}/confirmar`, body)).data.data;
}

export async function listarImportacoes(params: { page: number; pageSize: number }) {
  return (await api.get<ApiListResponse<ImportacaoNfeResumoDTO>>(base, { params })).data;
}
