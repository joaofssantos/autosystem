import type { AgendarPreventiva, PreventivaDto, SituacaoPreventiva } from '@oficina/shared';
import { api } from '../lib/api.js';

export type ListarPreventivasParams = {
  situacao?: SituacaoPreventiva;
  de?: string;
  ate?: string;
  atrasadas?: boolean;
  /** Só por km (ver ListarPreventivasQuerySchema). */
  porKm?: boolean;
  /** Base 1. */
  page?: number;
  pageSize?: number;
};

export type PreventivasMeta = { total: number; page: number; pageSize: number };

export const listarPreventivas = async (params: ListarPreventivasParams) =>
  (await api.get<{ data: PreventivaDto[]; meta: PreventivasMeta }>('/api/v1/preventivas', { params })).data;
export const preventivasDaOs = async (osId: string) =>
  (await api.get<{ data: PreventivaDto[] }>(`/api/v1/os/${osId}/preventivas`)).data.data;
export const lembrarPreventiva = async (id: string) => (await api.post(`/api/v1/preventivas/${id}/lembrar`, {})).data;
export const agendarPreventiva = async (id: string, body: Pick<AgendarPreventiva, 'inicio'> & { duracaoMin?: number }) =>
  (await api.post(`/api/v1/preventivas/${id}/agendar`, body)).data;
export const cancelarPreventiva = async (id: string) => (await api.post(`/api/v1/preventivas/${id}/cancelar`, {})).data;
