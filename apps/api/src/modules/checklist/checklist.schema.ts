import { z } from 'zod';
import { ChecklistTemplateSchema, PaginationSchema, SalvarRespostasSchema, TemplateItemSchema } from '@oficina/shared';

export const CriarTemplateBodySchema = ChecklistTemplateSchema;
export type CriarTemplateBody = z.infer<typeof CriarTemplateBodySchema>;

export const AtualizarTemplateBodySchema = ChecklistTemplateSchema.partial().omit({ itens: true });
export type AtualizarTemplateBody = z.infer<typeof AtualizarTemplateBodySchema>;

export const CriarTemplateItemBodySchema = TemplateItemSchema;
export type CriarTemplateItemBody = z.infer<typeof CriarTemplateItemBodySchema>;

export const AtualizarTemplateItemBodySchema = TemplateItemSchema.partial();
export type AtualizarTemplateItemBody = z.infer<typeof AtualizarTemplateItemBodySchema>;

export const IniciarChecklistBodySchema = z.object({
  templateId: z.string().uuid(),
  tipo: z.enum(['ENTRADA', 'SAIDA', 'DVI', 'INSPECAO']),
});

export type IniciarChecklistBody = z.infer<typeof IniciarChecklistBodySchema>;

export const SalvarRespostasBodySchema = SalvarRespostasSchema;
export type SalvarRespostasBody = z.infer<typeof SalvarRespostasBodySchema>;

export const AssinarBodySchema = z.object({
  assinaturaBase64: z.string().min(1),
});

export type AssinarBody = z.infer<typeof AssinarBodySchema>;

export const UploadUrlBodySchema = z.object({
  filename: z.string().min(1).max(200),
  contentType: z.enum(['image/jpeg', 'image/png', 'image/webp']),
});

export type UploadUrlBody = z.infer<typeof UploadUrlBodySchema>;

export const AprovarDviBodySchema = z.object({
  itensAprovados: z.array(z.string().uuid()).default([]),
});

export type AprovarDviBody = z.infer<typeof AprovarDviBodySchema>;

export const ListarTemplatesQuerySchema = PaginationSchema.extend({
  tipo: z.enum(['ENTRADA', 'SAIDA', 'DVI', 'INSPECAO']).optional(),
  ativo: z.coerce.boolean().optional(),
});

export type ListarTemplatesQuery = z.infer<typeof ListarTemplatesQuerySchema>;

