import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import type { ChecklistTemplateInput, SalvarRespostasInput } from '@oficina/shared';
import {
  aprovarDvi,
  assinarChecklist,
  buscarChecklist,
  buscarDviPublico,
  criarTemplate,
  gerarDviToken,
  iniciarChecklist,
  listarTemplates,
  salvarChecklist,
  concluirChecklist,
  type ListarTemplatesParams,
} from '../services/checklist.service.js';

const keys = {
  templates: (params: ListarTemplatesParams) => ['checklist', 'templates', params] as const,
  checklist: (osId: string) => ['checklist', 'os', osId] as const,
  dvi: (token: string) => ['dvi', token] as const,
};

export function useTemplates(params: ListarTemplatesParams) {
  return useQuery({ queryKey: keys.templates(params), queryFn: () => listarTemplates(params) });
}

export function useChecklist(osId: string | undefined) {
  return useQuery({ queryKey: keys.checklist(osId ?? ''), queryFn: () => buscarChecklist(osId!), enabled: Boolean(osId) });
}

export function useIniciarChecklist() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ osId, data }: { osId: string; data: { templateId: string; tipo: 'ENTRADA' | 'SAIDA' | 'DVI' | 'INSPECAO' } }) =>
      iniciarChecklist(osId, data),
    onSuccess: async (_res, input) => {
      await qc.invalidateQueries({ queryKey: keys.checklist(input.osId) });
    },
  });
}

export function useSalvarRespostas() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ osId, checklistId, data }: { osId: string; checklistId: string; data: SalvarRespostasInput }) =>
      salvarChecklist(osId, checklistId, data),
    onSuccess: async (_res, input) => {
      await qc.invalidateQueries({ queryKey: keys.checklist(input.osId) });
    },
  });
}

export function useConcluirChecklist() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ osId, checklistId }: { osId: string; checklistId: string }) => concluirChecklist(osId, checklistId),
    onSuccess: async (_res, input) => {
      await qc.invalidateQueries({ queryKey: keys.checklist(input.osId) });
    },
  });
}

export function useAssinarChecklist() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ osId, checklistId, assinaturaBase64 }: { osId: string; checklistId: string; assinaturaBase64: string }) =>
      assinarChecklist(osId, checklistId, assinaturaBase64),
    onSuccess: async (_res, input) => {
      await qc.invalidateQueries({ queryKey: keys.checklist(input.osId) });
    },
  });
}

export function useGerarDviToken() {
  return useMutation({
    mutationFn: ({ osId, checklistId }: { osId: string; checklistId: string }) => gerarDviToken(osId, checklistId),
  });
}

export function useDviPublic(token: string | undefined) {
  return useQuery({ queryKey: keys.dvi(token ?? ''), queryFn: () => buscarDviPublico(token!), enabled: Boolean(token) });
}

export function useAprovarDvi() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ token, itensAprovados }: { token: string; itensAprovados: string[] }) => aprovarDvi(token, itensAprovados),
    onSuccess: async (_res, input) => {
      await qc.invalidateQueries({ queryKey: keys.dvi(input.token) });
    },
  });
}

export function useCriarTemplate() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data: ChecklistTemplateInput) => criarTemplate(data),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ['checklist', 'templates'] });
    },
  });
}

