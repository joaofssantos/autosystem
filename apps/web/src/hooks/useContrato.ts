import { useEffect, useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import {
  assinarContrato,
  buscarContrato,
  enviarContratoWhatsapp,
  gerarContratoTexto,
  salvarContratoTexto,
} from '../services/contrato.service.js';

const keys = {
  contrato: (osId: string) => ['contrato', osId] as const,
};

export function useContrato(osId: string | undefined) {
  return useQuery({
    queryKey: keys.contrato(osId ?? ''),
    queryFn: () => buscarContrato(osId!),
    enabled: Boolean(osId),
  });
}

export function useGerarContrato() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (osId: string) => gerarContratoTexto(osId),
    onSuccess: async (_res, osId) => {
      await qc.invalidateQueries({ queryKey: keys.contrato(osId) });
    },
  });
}

export function useSalvarContrato() {
  const qc = useQueryClient();
  const mutation = useMutation({
    mutationFn: ({ osId, texto }: { osId: string; texto: string }) => salvarContratoTexto(osId, texto),
    onSuccess: async (_res, input) => {
      await qc.invalidateQueries({ queryKey: keys.contrato(input.osId) });
    },
  });

  // Debounce 2s com proteção de "não mudou"
  const [status, setStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const lastSent = useRef<string>('');
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (mutation.isError) setStatus('error');
    if (mutation.isSuccess) setStatus('saved');
  }, [mutation.isError, mutation.isSuccess]);

  const scheduleSave = useMemo(() => {
    return (input: { osId: string; texto: string }) => {
      if (!input.texto.trim()) return;
      if (input.texto === lastSent.current) return;

      setStatus('saving');
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(async () => {
        lastSent.current = input.texto;
        await mutation.mutateAsync(input);
      }, 2000);
    };
  }, [mutation]);

  const flush = useMemo(() => {
    return async (input: { osId: string; texto: string }) => {
      if (timer.current) clearTimeout(timer.current);
      timer.current = null;
      if (!input.texto.trim()) return;
      if (input.texto === lastSent.current) return;
      setStatus('saving');
      lastSent.current = input.texto;
      await mutation.mutateAsync(input);
    };
  }, [mutation]);

  useEffect(() => {
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, []);

  return { ...mutation, scheduleSave, flush, status };
}

export function useAssinarContrato() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ osId, assinaturaBase64 }: { osId: string; assinaturaBase64: string }) => assinarContrato(osId, assinaturaBase64),
    onSuccess: async (_res, input) => {
      await qc.invalidateQueries({ queryKey: keys.contrato(input.osId) });
    },
  });
}

export function useEnviarContrato() {
  return useMutation({
    mutationFn: (osId: string) => enviarContratoWhatsapp(osId),
  });
}

