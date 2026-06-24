import type {
  ApiItemResponse,
  ApiListResponse,
  ApiMutationResponse,
  ChecklistTemplateInput,
  RespostaItemInput,
  SalvarRespostasInput,
  TemplateItemInput,
} from '@oficina/shared';
import { api } from '../lib/api.js';

export type ChecklistTemplateRow = {
  id: string;
  nome: string;
  tipo: 'ENTRADA' | 'SAIDA' | 'DVI' | 'INSPECAO';
  ativo: boolean;
  createdAt: string;
  updatedAt: string;
  deletedAt?: string | null;
  _count?: { itens: number };
  itens?: Array<ChecklistTemplateItemRow>;
};

export type ChecklistTemplateItemRow = {
  id: string;
  templateId: string;
  categoria: string;
  descricao: string;
  tipo: 'SEMAFORO' | 'TEXTO' | 'NUMERO' | 'FOTO' | 'ASSINATURA';
  obrigatorio: boolean;
  ordem: number;
  createdAt: string;
  updatedAt: string;
};

export type ChecklistRespostaRow = {
  id: string;
  checklistId: string;
  itemDescricao: string;
  categoria: string;
  status?: 'OK' | 'ATENCAO' | 'CRITICO' | null;
  valor?: string | null;
  observacao?: string | null;
  fotos: string[];
  createdAt: string;
  updatedAt: string;
};

export type ChecklistRow = {
  id: string;
  ordemServicoId: string;
  templateId: string;
  tipo: 'ENTRADA' | 'SAIDA' | 'DVI' | 'INSPECAO';
  assinaturaUrl?: string | null;
  concluidoEm?: string | null;
  createdAt: string;
  updatedAt: string;
  template: ChecklistTemplateRow & { itens: ChecklistTemplateItemRow[] };
  respostas: ChecklistRespostaRow[];
};

export type ListarTemplatesParams = { page?: number; pageSize?: number; tipo?: ChecklistTemplateRow['tipo']; ativo?: boolean };

export async function listarTemplates(params: ListarTemplatesParams) {
  const res = await api.get<ApiListResponse<ChecklistTemplateRow>>('/api/v1/checklist/templates', { params });
  return res.data;
}

export async function buscarTemplate(id: string) {
  const res = await api.get<ApiItemResponse<ChecklistTemplateRow>>(`/api/v1/checklist/templates/${id}`);
  return res.data;
}

export async function criarTemplate(body: ChecklistTemplateInput) {
  const res = await api.post<ApiMutationResponse<ChecklistTemplateRow>>('/api/v1/checklist/templates', body);
  return res.data;
}

export async function atualizarTemplate(id: string, body: Partial<ChecklistTemplateInput>) {
  const res = await api.put<ApiMutationResponse<ChecklistTemplateRow>>(`/api/v1/checklist/templates/${id}`, body);
  return res.data;
}

export async function inativarTemplate(id: string) {
  const res = await api.delete<ApiMutationResponse<{ id: string }>>(`/api/v1/checklist/templates/${id}`);
  return res.data;
}

export async function adicionarTemplateItem(templateId: string, body: TemplateItemInput) {
  const res = await api.post<ApiMutationResponse<ChecklistTemplateItemRow>>(`/api/v1/checklist/templates/${templateId}/itens`, body);
  return res.data;
}

export async function salvarChecklist(osId: string, checklistId: string, body: SalvarRespostasInput) {
  const res = await api.put<ApiMutationResponse<ChecklistRow>>(`/api/v1/os/${osId}/checklist/${checklistId}`, body);
  return res.data;
}

export async function buscarChecklist(osId: string) {
  const res = await api.get<ApiItemResponse<ChecklistRow | null>>(`/api/v1/os/${osId}/checklist`);
  return res.data;
}

export async function iniciarChecklist(osId: string, body: { templateId: string; tipo: ChecklistRow['tipo'] }) {
  const res = await api.post<ApiMutationResponse<ChecklistRow>>(`/api/v1/os/${osId}/checklist`, body);
  return res.data;
}

export async function concluirChecklist(osId: string, checklistId: string) {
  const res = await api.post<ApiMutationResponse<ChecklistRow>>(`/api/v1/os/${osId}/checklist/${checklistId}/concluir`);
  return res.data;
}

export async function assinarChecklist(osId: string, checklistId: string, assinaturaBase64: string) {
  const res = await api.post<ApiMutationResponse<ChecklistRow>>(`/api/v1/os/${osId}/checklist/${checklistId}/assinar`, { assinaturaBase64 });
  return res.data;
}

export async function gerarDviToken(osId: string, checklistId: string) {
  const res = await api.post<ApiMutationResponse<{ token: string; expiresAt: string }>>(`/api/v1/os/${osId}/checklist/${checklistId}/dvi-token`);
  return res.data;
}

export async function getUploadUrl(filename: string, contentType: 'image/jpeg' | 'image/png' | 'image/webp') {
  const res = await api.post<ApiItemResponse<{ presignedUrl: string; fileUrl: string }>>('/api/v1/checklist/upload-url', {
    filename,
    contentType,
  });
  return res.data;
}

// Public DVI (sem auth)
export async function buscarDviPublico(token: string) {
  const res = await api.get<ApiItemResponse<{ token: string; expiresAt: string; ordemServico: any }>>(`/dvi/${token}`);
  return res.data;
}

export async function aprovarDvi(token: string, itensAprovados: string[]) {
  const res = await api.post<ApiMutationResponse<{ token: string }>>(`/dvi/${token}/aprovar`, { itensAprovados });
  return res.data;
}

export function respostaToInput(r: ChecklistRespostaRow): RespostaItemInput {
  return {
    checklistRespostaId: r.id,
    itemDescricao: r.itemDescricao,
    categoria: r.categoria,
    status: r.status ?? undefined,
    valor: r.valor ?? undefined,
    observacao: r.observacao ?? undefined,
    fotos: r.fotos ?? [],
  };
}

