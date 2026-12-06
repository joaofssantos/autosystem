import { z } from 'zod';

import { KM_MAX } from './preventiva.schema.js';
import { CamposCabecalhoOsSchema } from './tipo-os.schema.js';

export const CriarOsSchema = z.object({
  clienteId: z.string().uuid(),
  veiculoId: z.string().uuid(),
  kmEntrada: z.number().int().min(0).max(KM_MAX, 'Quilometragem acima do limite (9.999.999)'),
  descricaoCliente: z.string().max(1000).optional(),
  observacoes: z.string().optional(),
  previsaoEntrega: z.string().datetime().optional(),
  vagaId: z.string().uuid().optional(),
  funcionarioId: z.string().uuid().optional(),
}).merge(CamposCabecalhoOsSchema);

export type CriarOsInput = z.input<typeof CriarOsSchema>;
export type CriarOs = z.infer<typeof CriarOsSchema>;

/** W3-A: de onde vem a peça do item de OS. ESTOQUE baixa na entrega; COMPRA_OS e CLIENTE nunca mexem em estoque. */
export const ORIGENS_PECA = ['ESTOQUE', 'COMPRA_OS', 'CLIENTE'] as const;
export const OrigemPecaSchema = z.enum(ORIGENS_PECA);
export type OrigemPeca = z.infer<typeof OrigemPecaSchema>;

/**
 * Origem efetiva de uma peça a partir do que a API recebeu: `origem` manda; sem ela vale o flag legado
 * `fornecidoPeloCliente` (true → CLIENTE; ausente/false → ESTOQUE). `null` quando os dois se contradizem.
 */
export function origemDaPeca(i: { origem?: OrigemPeca | undefined; fornecidoPeloCliente?: boolean | undefined }): OrigemPeca | null {
  if (i.origem === undefined) return i.fornecidoPeloCliente ? 'CLIENTE' : 'ESTOQUE';
  if (i.fornecidoPeloCliente !== undefined && (i.origem === 'CLIENTE') !== i.fornecidoPeloCliente) return null;
  return i.origem;
}

export const AdicionarItemSchema = z
  .object({
    grupoId: z.string().uuid().optional(),
    tipo: z.enum(['PECA', 'MAO_OBRA']),
    produtoId: z.string().uuid().optional(),
    tipoServicoId: z.string().uuid().optional(),
    funcionarioId: z.string().uuid().optional(),
    descricao: z.string().trim().min(1),
    quantidade: z.number().positive().default(1),
    precoUnitario: z.number().min(0),
    desconto: z.number().min(0).max(1).default(0),
    /** Legado: sincronizado com `origem` (true ⇔ CLIENTE). Sem `origem`, true vira CLIENTE. */
    fornecidoPeloCliente: z.boolean().optional(),
    /** W3-A: só peça. Sem informar: ESTOQUE (ou CLIENTE se o flag legado vier true). */
    origem: OrigemPecaSchema.optional(),
    /** W3-A: só COMPRA_OS — fornecedor da compra (opcional). */
    fornecedorId: z.string().uuid().optional(),
    /** W3-A: só COMPRA_OS — custo desta compra (quem não vê custo não informa: fica pendente). */
    custoUnitario: z.number().min(0).max(999_999_999).optional(),
    observacoes: z.string().optional(),
  })
  .superRefine((d, ctx) => {
    const erro = (message: string, path: string) => ctx.addIssue({ code: z.ZodIssueCode.custom, message, path: [path] });
    if (d.tipo !== 'PECA') {
      if (d.origem !== undefined) erro('Origem só vale para peça', 'origem');
      if (d.fornecedorId !== undefined) erro('Fornecedor só vale para peça comprada para a OS', 'fornecedorId');
      if (d.custoUnitario !== undefined) erro('Custo só vale para peça comprada para a OS', 'custoUnitario');
      return;
    }
    const origem = origemDaPeca(d);
    if (origem === null) return erro('origem e fornecidoPeloCliente em contradição', 'origem');
    if (origem === 'COMPRA_OS') {
      if (!(d.precoUnitario > 0)) erro('Informe o preço unitário da peça comprada (maior que zero)', 'precoUnitario');
      return;
    }
    if (!d.produtoId) erro('PECA requer produtoId', 'produtoId');
    if (d.fornecedorId !== undefined) erro('Fornecedor só vale para peça comprada para a OS', 'fornecedorId');
    if (d.custoUnitario !== undefined) erro('Custo só vale para peça comprada para a OS', 'custoUnitario');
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
