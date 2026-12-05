import type {
  AbrirOsAgendamento,
  AgendamentoDto,
  AtualizarAgendamento,
  CriarAgendamentoInput,
  SituacaoAgendamento,
} from '@oficina/shared';
import { api } from '../lib/api.js';

const url = '/api/v1/agenda';

export const listarAgenda = async (de: string, ate: string) =>
  (await api.get<{ data: AgendamentoDto[] }>(url, { params: { de, ate } })).data.data;
export const listarAtrasados = async () =>
  (await api.get<{ data: AgendamentoDto[]; meta: { total: number } }>(`${url}/atrasados`)).data;
export const criarAgendamento = async (data: CriarAgendamentoInput) => (await api.post(url, data)).data;
export const atualizarAgendamento = async (id: string, data: AtualizarAgendamento) =>
  (await api.put(`${url}/${id}`, data)).data;
export const mudarSituacao = async (id: string, situacao: SituacaoAgendamento) =>
  (await api.post(`${url}/${id}/situacao`, { situacao })).data;
export const removerAgendamento = async (id: string) => (await api.delete(`${url}/${id}`)).data;
export const abrirOsDoAgendamento = async (id: string, data: AbrirOsAgendamento) =>
  (await api.post<{ data: { id: string } }>(`${url}/${id}/abrir-os`, data)).data.data;
