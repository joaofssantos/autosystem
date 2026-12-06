import { z } from 'zod';

import { KM_MAX } from './preventiva.schema.js';

export const CriarOsSchema = z.object({
  clienteId: z.string().uuid(),
  veiculoId: z.string().uuid(),
  kmEntrada: z.number().int().min(0).max(KM_MAX, 'Quilometragem acima do limite (9.999.999)'),
  descricaoCliente: z.string().max(1000).optional(),
  observacoes: z.string().optional(),
  previsaoEntrega: z.string().datetime().optional(),
  vagaId: z.string().uuid().optional(),
  funcionarioId: z.string().uuid().optional(),
});

export type CriarOsInput = z.input<typeof CriarOsSchema>;
export type CriarOs = z.infer<typeof CriarOsSchema>;

export const AdicionarItemSchema = z
  .object({
    grupoId: z.string().uuid().optional(),
    tipo: z.enum(['PECA', 'MAO_OBRA']),
    produtoId: z.string().uuid().optional(),
    tipoServicoId: z.string().uuid().optional(),
    funcionarioId: z.string().uuid().optional(),
    descricao: z.string().min(1),
    quantidade: z.number().positive().default(1),
    precoUnitario: z.number().min(0),
    desconto: z.number().min(0).max(1).default(0),
    fornecidoPeloCliente: z.boolean().default(false),
    observacoes: z.string().optional(),
  })
  .refine((d) => (d.tipo === 'PECA' ? Boolean(d.produtoId) : true), {
    message: 'PECA requer produtoId',
  });

export type AdicionarItemInput = z.input<typeof AdicionarItemSchema>;
export type AdicionarItem = z.infer<typeof AdicionarItemSchema>;

export const TransitarStatusSchema = z.object({
  novoStatus: z.enum([
    'ABERTA',
    'AGUARDANDO_APROVACAO',
    'APROVADA',
    'EM_EXECUCAO',
    'AGUARDANDO_PECA',
    'PRONTA',
    'ENTREGUE',
    'CANCELADA',
  ]),
  motivo: z.string().optional(),
  kmSaida: z.number().int().min(0).max(KM_MAX, 'Quilometragem acima do limite (9.999.999)').optional(),
});

export type TransitarStatusInput = z.input<typeof TransitarStatusSchema>;
export type TransitarStatus = z.infer<typeof TransitarStatusSchema>;

export const AprovacaoItemSchema = z.object({ aprovado: z.boolean() });
export type AprovacaoItem = z.infer<typeof AprovacaoItemSchema>;

/** Portal: sem a lista aprova todos; com a lista, os itens fora dela ficam reprovados. */
export const AprovarOrcamentoSchema = z.object({
  itensAprovados: z.array(z.string().uuid()).min(1).optional(),
  /** Itens que a tela do cliente mostrava: se o orçamento mudou desde então, 409 (recarregar). */
  itensExibidos: z.array(z.string().uuid()).optional(),
  /** `updatedAt` da OS exibida: pega mudança só de preço/quantidade/desconto (mesmo 409). */
  versaoExibida: z.string().datetime().optional(),
});
export type AprovarOrcamento = z.infer<typeof AprovarOrcamentoSchema>;
