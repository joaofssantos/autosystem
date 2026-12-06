import { z } from 'zod';

import { GrupoDreSchema, type GrupoDre } from './dre.schema.js';

import {
  DataCalendarioSchema,
  STATUS_TITULO,
  ValorMonetarioSchema,
  type StatusTitulo,
  type SituacaoTitulo,
} from './financeiro.schema.js';
import { PaginationSchema } from './pagination.schema.js';

// Contas a pagar manual (j-20261205-y3). Mesmas convenções do contas a receber:
// entradas em number (2 casas), saídas em string decimal, datas "YYYY-MM-DD".

export const TIPOS_CATEGORIA = ['RECEITA', 'DESPESA'] as const;
export type TipoCategoriaFinanceira = (typeof TIPOS_CATEGORIA)[number];

export const NATUREZAS_GASTO = ['FIXA', 'VARIAVEL'] as const;
export type NaturezaGasto = (typeof NATUREZAS_GASTO)[number];

export const TIPOS_GASTO = ['CUSTO', 'DESPESA'] as const;
export type TipoGasto = (typeof TIPOS_GASTO)[number];

export const MODOS_LANCAMENTO = ['AVISTA', 'PARCELADO', 'RECORRENTE'] as const;
export type ModoLancamento = (typeof MODOS_LANCAMENTO)[number];

export const INTERVALOS_RECORRENCIA = ['SEMANAL', 'QUINZENAL', 'MENSAL', 'ANUAL'] as const;
export type IntervaloRecorrencia = (typeof INTERVALOS_RECORRENCIA)[number];

export const ESCOPOS_PARCELA = ['ESTA', 'ESTA_E_SEGUINTES'] as const;
export type EscopoParcela = (typeof ESCOPOS_PARCELA)[number];

/** Máximo de parcelas/ocorrências geradas de uma vez. */
export const MAX_OCORRENCIAS = 120;
/** Ocorrências futuras mantidas em uma recorrência sem fim. */
export const OCORRENCIAS_FUTURAS = 12;

// ---------- Categorias ----------

const CorSchema = z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Cor no formato #RRGGBB');

const CategoriaBase = z.object({
  titulo: z.string().trim().min(2, 'Informe o título').max(80),
  cor: CorSchema.default('#607d8b'),
  grupoPaiId: z.string().uuid().nullable().optional(),
  tipo: z.enum(TIPOS_CATEGORIA),
  natureza: z.enum(NATUREZAS_GASTO).nullable().optional(),
  tipoGasto: z.enum(TIPOS_GASTO).nullable().optional(),
  /** Grupo da categoria no DRE (W2-7); nulo = sem classificação. */
  grupoDre: GrupoDreSchema.nullable().optional(),
  ativa: z.boolean().optional(),
});

export const CategoriaFinanceiraSchema = CategoriaBase.refine(
  (c) => c.tipo !== 'DESPESA' || (Boolean(c.natureza) && Boolean(c.tipoGasto)),
  { message: 'Categoria de despesa precisa de classificação (fixa/variável e custo/despesa)', path: ['natureza'] },
);
export type CategoriaFinanceiraInput = z.input<typeof CategoriaFinanceiraSchema>;

/** O tipo (receita/despesa) não muda depois de criada. */
export const AtualizarCategoriaFinanceiraSchema = CategoriaBase.omit({ tipo: true })
  .partial()
  .extend({ cor: CorSchema.optional() });
export type AtualizarCategoriaFinanceiraInput = z.input<typeof AtualizarCategoriaFinanceiraSchema>;

// ---------- Lançamento de despesa ----------

export const LancarDespesaSchema = z
  .object({
    descricao: z.string().trim().min(2, 'Informe a descrição').max(200),
    fornecedorId: z.string().uuid().nullable().optional(),
    categoriaId: z.string().uuid(),
    contaId: z.string().uuid().nullable().optional(),
    formaPagamentoId: z.string().uuid().nullable().optional(),
    /** À vista/parcelado: valor total. Recorrente: valor de cada ocorrência. */
    valor: ValorMonetarioSchema,
    dataCompetencia: DataCalendarioSchema,
    /** Vencimento da 1ª parcela (data inicial na recorrência). */
    vencimento: DataCalendarioSchema,
    observacoes: z.string().max(500).optional(),
    modo: z.enum(MODOS_LANCAMENTO),
    parcelas: z.number().int().min(2).max(MAX_OCORRENCIAS).optional(),
    intervalo: z.enum(INTERVALOS_RECORRENCIA).optional(),
    dataFim: DataCalendarioSchema.optional(),
    quantidade: z.number().int().min(1).max(MAX_OCORRENCIAS).optional(),
  })
  .superRefine((d, ctx) => {
    const erro = (path: string, message: string) => ctx.addIssue({ code: z.ZodIssueCode.custom, path: [path], message });
    if (d.modo === 'PARCELADO') {
      if (!d.parcelas) erro('parcelas', 'Informe o número de parcelas');
      else if (Math.round(d.valor * 100) < d.parcelas) erro('parcelas', 'Cada parcela precisa de pelo menos R$ 0,01');
    }
    if (d.modo === 'RECORRENTE') {
      if (!d.intervalo) erro('intervalo', 'Informe o intervalo');
      if (d.dataFim && d.quantidade) erro('dataFim', 'Informe a data final ou a quantidade, não as duas');
      if (d.dataFim && d.dataFim < d.vencimento) erro('dataFim', 'A data final é anterior à data inicial');
    }
  });
export type LancarDespesaInput = z.input<typeof LancarDespesaSchema>;

// ---------- Títulos a pagar ----------

export const EditarTituloPagarSchema = z.object({
  escopo: z.enum(ESCOPOS_PARCELA).default('ESTA'),
  descricao: z.string().trim().min(2).max(200).optional(),
  valor: ValorMonetarioSchema.optional(),
  vencimento: DataCalendarioSchema.optional(),
  categoriaId: z.string().uuid().optional(),
  contaId: z.string().uuid().nullable().optional(),
  formaPagamentoId: z.string().uuid().nullable().optional(),
});
export type EditarTituloPagarInput = z.input<typeof EditarTituloPagarSchema>;

export const CancelarTituloPagarSchema = z.object({
  escopo: z.enum(ESCOPOS_PARCELA).default('ESTA'),
});
export type CancelarTituloPagarInput = z.input<typeof CancelarTituloPagarSchema>;

export const BaixarTituloPagarSchema = z.object({
  /** Quanto abate do título. Padrão: o valor em aberto (baixa total). */
  valor: ValorMonetarioSchema.optional(),
  /** Taxa/juros (positivo) ou desconto (negativo) sobre o que saiu da conta; não muda o abatimento. */
  ajuste: z
    .number()
    .min(-999_999_999)
    .max(999_999_999)
    .refine((v) => Math.abs(Math.round(v * 100) - v * 100) < 1e-6, { message: 'Use no máximo 2 casas decimais' })
    .default(0),
  dataPagamento: DataCalendarioSchema.optional(),
  contaId: z.string().uuid().optional(),
  observacoes: z.string().max(500).optional(),
});
export type BaixarTituloPagarInput = z.input<typeof BaixarTituloPagarSchema>;

export const ListarTitulosPagarQuerySchema = PaginationSchema.extend({
  lancamentoId: z.string().uuid().optional(),
  status: z.enum(STATUS_TITULO).optional(),
  categoriaId: z.string().uuid().optional(),
  fornecedorId: z.string().uuid().optional(),
  /** Vencimento >= de. */
  de: DataCalendarioSchema.optional(),
  /** Vencimento <= ate. */
  ate: DataCalendarioSchema.optional(),
});
export type ListarTitulosPagarQueryInput = z.input<typeof ListarTitulosPagarQuerySchema>;

// ---------- DTOs ----------

export type CategoriaFinanceiraDTO = {
  id: string;
  titulo: string;
  cor: string;
  grupoPaiId: string | null;
  tipo: TipoCategoriaFinanceira;
  natureza: NaturezaGasto | null;
  tipoGasto: TipoGasto | null;
  grupoDre: GrupoDre | null;
  ativa: boolean;
  /** É a categoria "de comissões" (no máximo uma; só o dono marca). */
  comissao: boolean;
  /** Marcação estável de sistema (COMISSAO_FUNCIONARIO, FORNECEDOR_PECAS ou IMPOSTOS), ou null. */
  chaveSistema: string | null;
};

/** Marcações de sistema que o dono pode ligar/desligar (K1, W2-6). */
export const CHAVES_CATEGORIA_SISTEMA = ['COMISSAO_FUNCIONARIO', 'FORNECEDOR_PECAS', 'IMPOSTOS'] as const;
export const MarcaCategoriaSchema = z.object({
  chave: z.enum(CHAVES_CATEGORIA_SISTEMA, { errorMap: () => ({ message: 'Marcação inválida' }) }),
  marcada: z.boolean({ required_error: 'Informe se a categoria fica marcada', invalid_type_error: 'Informe se a categoria fica marcada' }),
});

export type BaixaPagarDTO = {
  id: string;
  tituloId: string;
  contaId: string | null;
  valor: string;
  ajuste: string;
  /** valor + ajuste: o que saiu da conta. */
  totalPago: string;
  dataPagamento: string;
  observacoes: string | null;
  estornadaEm: string | null;
};

export type TituloPagarDTO = {
  id: string;
  lancamentoId: string;
  descricao: string;
  numeroParcela: number;
  /** null em recorrência sem fim. */
  totalParcelas: number | null;
  modo: ModoLancamento;
  valor: string;
  valorPago: string;
  valorAberto: string;
  vencimento: string;
  dataCompetencia: string;
  pagoEm: string | null;
  situacao: SituacaoTitulo;
  status: StatusTitulo;
  categoria: { id: string; titulo: string; cor: string };
  fornecedor: { id: string; nome: string } | null;
  contaId: string | null;
  formaPagamentoId: string | null;
  observacoes: string | null;
  baixas: BaixaPagarDTO[];
};

export type DespesaLancadaDTO = {
  id: string;
  modo: ModoLancamento;
  titulos: TituloPagarDTO[];
};

export type ResumoTitulosPagarDTO = { aVencer: string; atrasado: string; pago: string };
