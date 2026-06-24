import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { api } from '../lib/api.js';
import { env } from '../lib/env.js';

export type DiagnosticoStatus = 'EM_ANDAMENTO' | 'CONCLUIDO';

export type MensagemChat = {
  role: 'user' | 'assistant';
  content:
    | string
    | Array<
        | { type: 'text'; text: string }
        | {
            type: 'image';
            source: { type: 'url'; url: string };
          }
      >;
  timestamp: string;
};

export type DiagnosticoListItem = {
  id: string;
  status: DiagnosticoStatus;
  dtcs: string[];
  sintomas: string | null;
  createdAt: string;
  updatedAt: string;
  createdBy: string;
};

export type DiagnosticoDetalhe = {
  id: string;
  ordemServicoId: string;
  dtcs: string[];
  sintomas: string | null;
  historico: MensagemChat[];
  status: DiagnosticoStatus;
  createdAt: string;
  updatedAt: string;
  createdBy: string;
  historicoOs?: Array<{ id: string; numero: string; status: string; createdAt: string; entregueEm?: string | null; total: string }>;
};

const keys = {
  list: (osId: string) => ['diagnostico', 'list', osId] as const,
  item: (id: string) => ['diagnostico', 'item', id] as const,
};

export function useDiagnosticos(osId: string | undefined) {
  return useQuery({
    queryKey: keys.list(osId ?? ''),
    enabled: Boolean(osId),
    queryFn: async () => {
      const res = await api.get<{ data: DiagnosticoListItem[] }>(`/api/v1/os/${osId}/diagnosticos`);
      return res.data;
    },
  });
}

export function useCriarDiagnostico() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: { osId: string; dtcs: string[]; sintomas: string }) => {
      const res = await api.post<{ data: { diagnosticoId: string } }>(`/api/v1/os/${input.osId}/diagnosticos`, {
        dtcs: input.dtcs,
        sintomas: input.sintomas,
      });
      return res.data;
    },
    onSuccess: async (_res, input) => {
      await qc.invalidateQueries({ queryKey: keys.list(input.osId) });
    },
  });
}

export function useDiagnostico(id: string | undefined) {
  return useQuery({
    queryKey: keys.item(id ?? ''),
    enabled: Boolean(id),
    queryFn: async () => {
      const res = await api.get<{ data: DiagnosticoDetalhe }>(`/api/v1/diagnosticos/${id}`);
      return res.data;
    },
  });
}

export function useConcluirDiagnostico() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const res = await api.post<{ data: { id: string; status: DiagnosticoStatus; updatedAt: string }; message: string }>(
        `/api/v1/diagnosticos/${id}/concluir`,
      );
      return res.data;
    },
    onSuccess: async (_res, id) => {
      await qc.invalidateQueries({ queryKey: keys.item(id) });
    },
  });
}

export function useReabrirDiagnostico() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const res = await api.post<{ data: { id: string; status: DiagnosticoStatus; updatedAt: string }; message: string }>(
        `/api/v1/diagnosticos/${id}/reabrir`,
      );
      return res.data;
    },
    onSuccess: async (_res, id) => {
      await qc.invalidateQueries({ queryKey: keys.item(id) });
    },
  });
}

type ClerkLike = {
  session?: { getToken: () => Promise<string | null> };
};

declare global {
  interface Window {
    Clerk?: ClerkLike;
  }
}

async function resolveAuthHeader(): Promise<string> {
  if (env.API_TOKEN) return `Bearer ${env.API_TOKEN}`;
  const clerkToken = await window.Clerk?.session?.getToken?.();
  if (clerkToken) return `Bearer ${clerkToken}`;
  const isLocalApi = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(?::\d+)?/i.test(env.API_URL);
  if (import.meta.env.DEV || isLocalApi) return 'Bearer dev-token';
  return '';
}

export function useStreamMensagem() {
  const [texto, setTexto] = useState('');
  const [isStreaming, setIsStreaming] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);

  const start = useCallback(
    async (input: {
      diagnosticoId: string;
      conteudo: string;
      fotos?: string[];
      onChunk?: (delta: string) => void;
      onDone?: () => void;
    }) => {
      setError(null);
      setTexto('');
      setIsStreaming(true);

      const abort = new AbortController();
      abortRef.current = abort;

      try {
        const auth = await resolveAuthHeader();
        const base = env.API_URL.replace(/\/$/, '');
        const url = `${base}/api/v1/diagnosticos/${input.diagnosticoId}/mensagem`;

        const res = await fetch(url, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(auth ? { Authorization: auth } : {}),
          },
          body: JSON.stringify({ conteudo: input.conteudo, fotos: input.fotos?.slice(0, 3) ?? [] }),
          signal: abort.signal,
        });

        if (!res.ok) {
          setError('Erro ao enviar mensagem.');
          setIsStreaming(false);
          return;
        }

        const reader = res.body?.getReader();
        if (!reader) {
          setError('Stream indisponível.');
          setIsStreaming(false);
          return;
        }

        const decoder = new TextDecoder('utf-8');
        let buffer = '';

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });

          const parts = buffer.split('\n\n');
          buffer = parts.pop() ?? '';

          for (const part of parts) {
            const line = part
              .split('\n')
              .map((l) => l.trim())
              .find((l) => l.startsWith('data:'));
            if (!line) continue;

            const payload = line.replace(/^data:\s*/, '');
            if (payload === '[DONE]') {
              setIsStreaming(false);
              input.onDone?.();
              return;
            }

            try {
              const parsed = JSON.parse(payload) as { texto?: string };
              const delta = typeof parsed.texto === 'string' ? parsed.texto : '';
              if (!delta) continue;
              setTexto((t) => t + delta);
              input.onChunk?.(delta);
            } catch {
              // Ignora chunks inválidos
            }
          }
        }

        setIsStreaming(false);
        input.onDone?.();
      } catch (e) {
        if ((e as { name?: string }).name !== 'AbortError') {
          setError('Erro no streaming.');
        }
        setIsStreaming(false);
      } finally {
        abortRef.current = null;
      }
    },
    [],
  );

  const stop = useCallback(() => {
    abortRef.current?.abort();
  }, []);

  useEffect(() => () => abortRef.current?.abort(), []);

  return useMemo(() => ({ texto, isStreaming, error, start, stop }), [texto, isStreaming, error, start, stop]);
}
