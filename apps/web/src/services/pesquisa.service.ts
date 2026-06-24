import type { ApiItemResponse } from '@oficina/shared';
import { api } from '../lib/api.js';

export type DadosTecnicos = {
  chassi?: string;
  motor?: string;
  cilindradas?: number;
  potencia?: string;
  torqueMotor?: string;
  combustivel?: string;
  cambio?: string;

  comprimento?: number;
  largura?: number;
  altura?: number;
  pesoKg?: number;

  oleoMotor?: string;
  capacidadeOleoL?: number;
  oleoGasolina?: string;
  fluido_freio?: string;
  fluido_cambio?: string;

  fipe?: { codigo: string; valor: string; referencia: string };
  planoRevisao?: Array<{ km: number; descricao: string; itens: string[] }>;
  torqueApertos?: Array<{ componente: string; torque: string }>;

  fonte?: string;
  consultadoEm?: string;
};

export type ConsultarPlacaBody = { placa: string; veiculoId?: string };
export type ConsultarPlacaResponse = { jobId: string };

export async function consultarPlaca(body: ConsultarPlacaBody) {
  const res = await api.post<ApiItemResponse<ConsultarPlacaResponse>>('/api/v1/pesquisa/placa', body);
  return res.data;
}

export type JobStatus =
  | { status: 'pending' | 'processing'; progress: number }
  | { status: 'done'; progress: 100; dadosTecnicos: DadosTecnicos }
  | { status: 'error'; progress: number };

export async function statusPlacaJob(jobId: string) {
  const res = await api.get<ApiItemResponse<JobStatus>>(`/api/v1/pesquisa/placa/${jobId}/status`);
  return res.data;
}

export type FipeTipo = 'carros' | 'motos' | 'caminhoes';
export type FipeMarca = { codigo: string; nome: string };
export type FipeModelo = { codigo: number; nome: string };
export type FipeAno = { codigo: string; nome: string };

export async function listarFipeMarcas(params: { tipo?: FipeTipo }) {
  const res = await api.get<ApiItemResponse<FipeMarca[]>>('/api/v1/pesquisa/fipe/marcas', { params });
  return res.data;
}

export async function listarFipeModelos(params: { tipo?: FipeTipo; marcaId: string }) {
  const res = await api.get<ApiItemResponse<FipeModelo[]>>('/api/v1/pesquisa/fipe/modelos', { params });
  return res.data;
}

export async function listarFipeAnos(params: { tipo?: FipeTipo; marcaId: string; modeloId: string }) {
  const res = await api.get<ApiItemResponse<FipeAno[]>>('/api/v1/pesquisa/fipe/anos', { params });
  return res.data;
}

export type FipeValor = {
  Valor: string;
  Marca: string;
  Modelo: string;
  AnoModelo: number;
  Combustivel: string;
  CodigoFipe: string;
  MesReferencia: string;
  TipoVeiculo: number;
  SiglaCombustivel: string;
};

export async function consultarFipe(params: { tipo?: FipeTipo; marcaId: string; modeloId: string; anoId: string }) {
  const res = await api.get<ApiItemResponse<FipeValor>>('/api/v1/pesquisa/fipe', { params });
  return res.data;
}

export async function fichaTecnica(veiculoId: string, forcar?: boolean) {
  const res = await api.get<ApiItemResponse<DadosTecnicos | null>>(`/api/v1/pesquisa/ficha/${veiculoId}`, { params: { forcar } });
  return res.data;
}

export async function planoRevisao(veiculoId: string) {
  const res = await api.get<ApiItemResponse<Array<{ km: number; descricao: string; itens: string[] }>>>(`/api/v1/pesquisa/revisao/${veiculoId}`);
  return res.data;
}

export async function torqueApertos(veiculoId: string) {
  const res = await api.get<ApiItemResponse<Array<{ componente: string; torque: string }>>>(`/api/v1/pesquisa/torque/${veiculoId}`);
  return res.data;
}

export type PartNumberResult = {
  origem: 'TENANT' | 'EXTERNA';
  produtoId?: string;
  partNumber?: string | null;
  nome: string;
  categoria?: string;
  estoque?: string;
  precoVenda?: string;
};

export async function buscarPartNumber(params: { q: string; marca?: string; modelo?: string; ano?: string }) {
  const res = await api.get<ApiItemResponse<PartNumberResult[]>>('/api/v1/pesquisa/partnumber', { params });
  return res.data;
}

