import { z } from 'zod';

export const TemplateItemSchema = z.object({
  categoria: z.string().min(1).max(100),
  descricao: z.string().min(1).max(300),
  tipo: z.enum(['SEMAFORO', 'TEXTO', 'NUMERO', 'FOTO', 'ASSINATURA']),
  obrigatorio: z.boolean().default(false),
  ordem: z.number().int().default(0),
});

export type TemplateItemInput = z.input<typeof TemplateItemSchema>;
export type TemplateItem = z.infer<typeof TemplateItemSchema>;

export const ChecklistTemplateSchema = z.object({
  nome: z.string().min(2).max(150),
  tipo: z.enum(['ENTRADA', 'SAIDA', 'DVI', 'INSPECAO']),
  itens: z.array(TemplateItemSchema).optional(),
});

export type ChecklistTemplateInput = z.input<typeof ChecklistTemplateSchema>;
export type ChecklistTemplate = z.infer<typeof ChecklistTemplateSchema>;

export const RespostaItemSchema = z.object({
  checklistRespostaId: z.string().uuid().optional(),
  itemDescricao: z.string().min(1),
  categoria: z.string().min(1),
  status: z.enum(['OK', 'ATENCAO', 'CRITICO']).optional(),
  valor: z.string().optional(),
  observacao: z.string().optional(),
  fotos: z.array(z.string().url()).default([]),
});

export type RespostaItemInput = z.input<typeof RespostaItemSchema>;
export type RespostaItem = z.infer<typeof RespostaItemSchema>;

export const SalvarRespostasSchema = z.object({
  respostas: z.array(RespostaItemSchema),
});

export type SalvarRespostasInput = z.input<typeof SalvarRespostasSchema>;
export type SalvarRespostas = z.infer<typeof SalvarRespostasSchema>;

