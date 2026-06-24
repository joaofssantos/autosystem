import { useMutation, useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';

import {
  buscarPartNumber,
  consultarFipe,
  consultarPlaca,
  fichaTecnica,
  listarFipeAnos,
  listarFipeMarcas,
  listarFipeModelos,
  planoRevisao,
  statusPlacaJob,
  torqueApertos,
  type ConsultarPlacaBody,
  type FipeTipo,
} from '../services/pesquisa.service.js';

const keys = {
  placaJob: (jobId: string) => ['pesquisa', 'placa', 'job', jobId] as const,
  ficha: (veiculoId: string) => ['pesquisa', 'ficha', veiculoId] as const,
  revisao: (veiculoId: string) => ['pesquisa', 'revisao', veiculoId] as const,
  torque: (veiculoId: string) => ['pesquisa', 'torque', veiculoId] as const,
  fipe: (p: { tipo: FipeTipo; marcaId: string; modeloId: string; anoId: string }) => ['pesquisa', 'fipe', p] as const,
  partNumber: (p: { q: string; marca?: string; modelo?: string; ano?: string }) => ['pesquisa', 'partnumber', p] as const,
  fipeMarcas: (tipo: FipeTipo) => ['pesquisa', 'fipe', 'marcas', tipo] as const,
  fipeModelos: (tipo: FipeTipo, marcaId: string) => ['pesquisa', 'fipe', 'modelos', tipo, marcaId] as const,
  fipeAnos: (tipo: FipeTipo, marcaId: string, modeloId: string) => ['pesquisa', 'fipe', 'anos', tipo, marcaId, modeloId] as const,
};

export function usePesquisaPlaca() {
  const [jobId, setJobId] = useState<string | null>(null);

  const mutation = useMutation({
    mutationFn: async (body: ConsultarPlacaBody) => {
      const res = await consultarPlaca(body);
      const id = String(res.data.jobId);
      setJobId(id);
      return res;
    },
  });

  const statusQuery = useQuery({
    queryKey: keys.placaJob(jobId ?? ''),
    queryFn: () => statusPlacaJob(jobId!),
    enabled: Boolean(jobId),
    refetchInterval: (q) => {
      const status = q.state.data?.data.status;
      if (status === 'pending' || status === 'processing') return 2000;
      return false;
    },
  });

  const progress = useMemo(() => {
    const p = statusQuery.data?.data.progress;
    if (typeof p !== 'number' || !Number.isFinite(p)) return 0;
    return Math.max(0, Math.min(100, p));
  }, [statusQuery.data?.data.progress]);

  function reset() {
    setJobId(null);
    mutation.reset();
  }

  return { mutation, statusQuery, progress, jobId, reset } as const;
}

export function useFichaTecnica(veiculoId: string | undefined) {
  return useQuery({ queryKey: keys.ficha(veiculoId ?? ''), queryFn: () => fichaTecnica(veiculoId!), enabled: Boolean(veiculoId) });
}

export function usePlanoRevisao(veiculoId: string | undefined) {
  return useQuery({ queryKey: keys.revisao(veiculoId ?? ''), queryFn: () => planoRevisao(veiculoId!), enabled: Boolean(veiculoId) });
}

export function useTorqueApertos(veiculoId: string | undefined) {
  return useQuery({ queryKey: keys.torque(veiculoId ?? ''), queryFn: () => torqueApertos(veiculoId!), enabled: Boolean(veiculoId) });
}

export function useFipe(params: { tipo: FipeTipo; marcaId: string; modeloId: string; anoId: string } | undefined) {
  return useQuery({
    queryKey: keys.fipe(params ?? { tipo: 'carros', marcaId: '', modeloId: '', anoId: '' }),
    queryFn: () => consultarFipe(params!),
    enabled: Boolean(params?.marcaId && params?.modeloId && params?.anoId),
  });
}

export function usePartNumber(q: string, params?: { marca?: string; modelo?: string; ano?: string }) {
  return useQuery({
    queryKey: keys.partNumber({ q, ...params }),
    queryFn: () => buscarPartNumber({ q, ...params }),
    enabled: q.trim().length >= 2,
  });
}

export function useFipeMarcas(tipo: FipeTipo) {
  return useQuery({ queryKey: keys.fipeMarcas(tipo), queryFn: () => listarFipeMarcas({ tipo }) });
}

export function useFipeModelos(tipo: FipeTipo, marcaId: string | undefined) {
  return useQuery({
    queryKey: keys.fipeModelos(tipo, marcaId ?? ''),
    queryFn: () => listarFipeModelos({ tipo, marcaId: marcaId! }),
    enabled: Boolean(marcaId),
  });
}

export function useFipeAnos(tipo: FipeTipo, marcaId: string | undefined, modeloId: string | undefined) {
  return useQuery({
    queryKey: keys.fipeAnos(tipo, marcaId ?? '', modeloId ?? ''),
    queryFn: () => listarFipeAnos({ tipo, marcaId: marcaId!, modeloId: modeloId! }),
    enabled: Boolean(marcaId && modeloId),
  });
}

