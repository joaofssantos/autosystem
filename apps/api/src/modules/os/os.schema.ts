import { z } from 'zod';
import { AdicionarItemSchema, CamposCabecalhoOsSchema, CriarOsSchema, OrigemPecaSchema, PaginationSchema, TransitarStatusSchema, origemDaPeca } from '@oficina/shared';

export const ListarOsQuerySchema = PaginationSchema.extend({
  status: z
    .enum([
      'ABERTA',
      'AGUARDANDO_APROVACAO',
      'APROVADA',
      'EM_EXECUCAO',
      'AGUARDANDO_PECA',
      'PRONTA',
      'ENTREGUE',
      'CANCELADA',
    ])
    .optional(),
  clienteId: z.string().uuid().optional(),
  veiculoId: z.string().uuid().optional(),
  from: z.string().datetime().optional(),
  to: z.string().datetime().optional(),
  /** W3-B: `true` = só as prioritárias. */
  prioridade: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .optional(),
  /** W3-B: filtra por tipo; `sem-tipo` = OS sem tipo. */
  tipoOsId: z.union([z.string().uuid(), z.literal('sem-tipo')]).optional(),
  /** W3-B: fila do pátio — só OS em andamento sem vaga alocada (a ordem já põe as prioritárias primeiro). */
  semVaga: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .optional(),
  /** W3-B: busca por controle interno / número da OS. */
  search: z.string().trim().max(60).optional(),
});

export type ListarOsQuery = z.infer<typeof ListarOsQuerySchema>;

export const CriarOsBodySchema = CriarOsSchema;
export type CriarOsBody = z.infer<typeof CriarOsBodySchema>;

export const AtualizarOsBodySchema = z.object({
  kmEntrada: z.number().int().min(0).optional(),
  descricaoCliente: z.string().max(1000).optional(),
  observacoes: z.string().optional(),
  previsaoEntrega: z.string().datetime().optional(),
  desconto: z.number().min(0).max(1).optional(),
}).merge(CamposCabecalhoOsSchema);

export type AtualizarOsBody = z.infer<typeof AtualizarOsBodySchema>;

export const GrupoBodySchema = z.object({
  nome: z.string().min(2).max(200),
  ordem: z.number().int().min(0).optional(),
});

export type GrupoBody = z.infer<typeof GrupoBodySchema>;

export const AtualizarGrupoBodySchema = GrupoBodySchema.partial();
export type AtualizarGrupoBody = z.infer<typeof AtualizarGrupoBodySchema>;

export const AdicionarItemBodySchema = AdicionarItemSchema;
export type AdicionarItemBody = z.infer<typeof AdicionarItemBodySchema>;

export const AtualizarItemBodySchema = z
  .object({
    grupoId: z.string().uuid().optional(),
    tipo: z.enum(['PECA', 'MAO_OBRA']).optional(),
    produtoId: z.string().uuid().optional(),
    tipoServicoId: z.string().uuid().optional(),
    funcionarioId: z.string().uuid().optional(),
    descricao: z.string().trim().min(1).optional(),
    quantidade: z.number().positive().optional(),
    precoUnitario: z.number().min(0).optional(),
    desconto: z.number().min(0).max(1).optional(),
    fornecidoPeloCliente: z.boolean().optional(),
    // W3-A: troca de origem e dados da compra (COMPRA_OS). `fornecedorId: null` tira o fornecedor.
    origem: OrigemPecaSchema.optional(),
    fornecedorId: z.string().uuid().nullable().optional(),
    custoUnitario: z.number().min(0).max(999_999_999).optional(),
    observacoes: z.string().optional(),
  })
  .refine((d) => d.origem === undefined || origemDaPeca(d) !== null, {
    message: 'origem e fornecidoPeloCliente em contradição',
    path: ['origem'],
  });
export type AtualizarItemBody = z.infer<typeof AtualizarItemBodySchema>;

/** W3-A (M-1): só o custo (e o fornecedor, opcional) de uma peça comprada para a OS. */
export const InformarCustoItemBodySchema = z.object({
  custoUnitario: z.number().min(0).max(999_999_999),
  fornecedorId: z.string().uuid().nullable().optional(),
});
export type InformarCustoItemBody = z.infer<typeof InformarCustoItemBodySchema>;

export const TransitarStatusBodySchema = TransitarStatusSchema;
export type TransitarStatusBody = z.infer<typeof TransitarStatusBodySchema>;

export const AlocarVagaBodySchema = z.object({
  vagaId: z.string().uuid(),
  funcionarioId: z.string().uuid().optional(),
});

export type AlocarVagaBody = z.infer<typeof AlocarVagaBodySchema>;
