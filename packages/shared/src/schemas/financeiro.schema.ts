import { z } from 'zod';

import { PaginationSchema } from './pagination.schema.js';

// Contrato do Financeiro mínimo (specs/financeiro-minimo/spec.md).
// Entradas monetárias: number com no máximo 2 casas. Saídas monetárias: string decimal ("300.00").
// Datas de calendário (vencimento, efetuadoEm, dataPagamento): "YYYY-MM-DD".

export const TIPOS_CONTA_FINANCEIRA = ['CAIXA', 'BANCO'] as const;
export type TipoContaFinanceira = (typeof TIPOS_CONTA_FINANCEIRA)[number];

export const TIPOS_FORMA_PAGAMENTO = [
  'DINHEIRO',
  'PIX',
  'DEBITO',
  'CREDITO',
  'BOLETO',
  'TRANSFERENCIA',
  'OUTRO',
] as const;
export type TipoFormaPagamento = (typeof TIPOS_FORMA_PAGAMENTO)[number];

export const STATUS_PAGAMENTO = ['ATIVO', 'ESTORNADO'] as const;
export type StatusPagamento = (typeof STATUS_PAGAMENTO)[number];

/** Persistido no título. */
export const SITUACOES_TITULO = ['ABERTO', 'PAGO', 'CANCELADO'] as const;
export type SituacaoTitulo = (typeof SITUACOES_TITULO)[number];

/** Derivado: ABERTO vira ATRASADO (vencimento < hoje) ou A_VENCER. */
export const STATUS_TITULO = ['A_VENCER', 'ATRASADO', 'PAGO', 'CANCELADO'] as const;
export type StatusTitulo = (typeof STATUS_TITULO)[number];

const centavos = (v: number) => Math.abs(Math.round(v * 100) - v * 100) < 1e-6;

/** Valor em R$ (> 0, no máximo 2 casas decimais). */
export const ValorMonetarioSchema = z
  .number()
  .positive()
  .max(999_999_999)
  .refine(centavos, { message: 'Use no máximo 2 casas decimais' });

/** Valor em R$ (>= 0, no máximo 2 casas decimais). */
export const ValorMonetarioNaoNegativoSchema = z
  .number()
  .min(0)
  .max(999_999_999)
  .refine(centavos, { message: 'Use no máximo 2 casas decimais' });

export const DataCalendarioSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Data no formato AAAA-MM-DD')
  .refine((s) => !Number.isNaN(new Date(`${s}T00:00:00.000Z`).getTime()), { message: 'Data inválida' });

// ---------- Contas ----------

export const ContaFinanceiraSchema = z.object({
  nome: z.string().trim().min(2).max(100),
  tipo: z.enum(TIPOS_CONTA_FINANCEIRA),
  saldoInicial: z.number().min(-999_999_999).max(999_999_999).refine(centavos).optional(),
  ativo: z.boolean().optional(),
});
export type ContaFinanceiraInput = z.input<typeof ContaFinanceiraSchema>;
export const AtualizarContaFinanceiraSchema = ContaFinanceiraSchema.partial();
export type AtualizarContaFinanceiraInput = z.input<typeof AtualizarContaFinanceiraSchema>;

// ---------- Formas de pagamento ----------

const FormaPagamentoBase = z.object({
  nome: z.string().trim().min(2).max(100),
  tipo: z.enum(TIPOS_FORMA_PAGAMENTO),
  contaDestinoId: z.string().uuid().nullable().optional(),
  /** Fração 0–1 (0.035 = 3,5%). */
  tarifa: z.number().min(0).max(1).default(0),
  maxParcelas: z.number().int().min(1).max(48).default(1),
  diasPrimeiroVencimento: z.number().int().min(0).max(365).default(0),
  intervaloDias: z.number().int().min(1).max(365).default(30),
  /** Título nasce pago na data do lançamento (PIX, dinheiro, débito). Exige maxParcelas = 1. */
  baixaAutomatica: z.boolean().default(false),
  ativo: z.boolean().optional(),
});

const baixaAutomaticaUmaParcela = (d: { baixaAutomatica?: boolean; maxParcelas?: number }) =>
  !(d.baixaAutomatica && (d.maxParcelas ?? 1) > 1);
const msgBaixaAutomatica = {
  message: 'Forma com baixa automática aceita só 1 parcela',
  path: ['maxParcelas'],
};

export const FormaPagamentoSchema = FormaPagamentoBase.refine(baixaAutomaticaUmaParcela, msgBaixaAutomatica);
export type FormaPagamentoInput = z.input<typeof FormaPagamentoSchema>;

export const AtualizarFormaPagamentoSchema = FormaPagamentoBase.partial()
  .extend({
    tarifa: z.number().min(0).max(1).optional(),
    maxParcelas: z.number().int().min(1).max(48).optional(),
    diasPrimeiroVencimento: z.number().int().min(0).max(365).optional(),
    intervaloDias: z.number().int().min(1).max(365).optional(),
    baixaAutomatica: z.boolean().optional(),
  })
  .refine(baixaAutomaticaUmaParcela, msgBaixaAutomatica);
export type AtualizarFormaPagamentoInput = z.input<typeof AtualizarFormaPagamentoSchema>;

// ---------- Pagamentos da OS ----------

export const LancarPagamentoSchema = z.object({
  formaPagamentoId: z.string().uuid(),
  valor: ValorMonetarioSchema,
  parcelas: z.number().int().min(1).max(48).default(1),
  /** Padrão: hoje (America/Sao_Paulo). */
  efetuadoEm: DataCalendarioSchema.optional(),
  /** Padrão: conta destino da forma. */
  contaId: z.string().uuid().optional(),
  observacoes: z.string().max(500).optional(),
  /** Permite que a soma dos pagamentos passe do total da OS. */
  confirmarExcedente: z.boolean().default(false),
});
export type LancarPagamentoInput = z.input<typeof LancarPagamentoSchema>;

export const EstornarPagamentoSchema = z.object({
  motivo: z.string().max(500).optional(),
});
export type EstornarPagamentoInput = z.input<typeof EstornarPagamentoSchema>;

// ---------- Títulos ----------

export const BaixarTituloSchema = z.object({
  /** Padrão: valor em aberto (baixa total). */
  valor: ValorMonetarioSchema.optional(),
  /** Padrão: hoje (America/Sao_Paulo). */
  dataPagamento: DataCalendarioSchema.optional(),
  contaId: z.string().uuid().optional(),
  observacoes: z.string().max(500).optional(),
});
export type BaixarTituloInput = z.input<typeof BaixarTituloSchema>;

export const ListarTitulosQuerySchema = PaginationSchema.extend({
  status: z.enum(STATUS_TITULO).optional(),
  clienteId: z.string().uuid().optional(),
  ordemServicoId: z.string().uuid().optional(),
  vendaId: z.string().uuid().optional(),
  /** Vencimento >= de. */
  de: DataCalendarioSchema.optional(),
  /** Vencimento <= ate. */
  ate: DataCalendarioSchema.optional(),
});
export type ListarTitulosQueryInput = z.input<typeof ListarTitulosQuerySchema>;

// ---------- Respostas (DTOs) ----------

export type ContaFinanceiraDTO = {
  id: string;
  nome: string;
  tipo: TipoContaFinanceira;
  saldoInicial: string;
  ativo: boolean;
  createdAt: string;
  updatedAt: string;
};

export type FormaPagamentoDTO = {
  id: string;
  nome: string;
  tipo: TipoFormaPagamento;
  contaDestinoId: string | null;
  tarifa: string;
  maxParcelas: number;
  diasPrimeiroVencimento: number;
  intervaloDias: number;
  baixaAutomatica: boolean;
  ativo: boolean;
  createdAt: string;
  updatedAt: string;
};

export type TituloReceberDTO = {
  id: string;
  pagamentoId: string;
  /** Dono: OS ou venda de balcão (exatamente um). */
  ordemServicoId: string | null;
  vendaId: string | null;
  /** Nulo só em venda de balcão sem cliente (título já nasce pago). */
  clienteId: string | null;
  formaPagamentoId: string;
  contaId: string | null;
  numeroParcela: number;
  totalParcelas: number;
  valor: string;
  valorPago: string;
  valorAberto: string;
  vencimento: string;
  pagoEm: string | null;
  situacao: SituacaoTitulo;
  status: StatusTitulo;
  cliente?: { id: string; nome: string };
  ordemServico?: { id: string; numero: string };
  venda?: { id: string; numero: string };
  formaPagamento?: { id: string; nome: string; tipo: TipoFormaPagamento };
};

export type PagamentoOsDTO = {
  id: string;
  ordemServicoId: string | null;
  formaPagamentoId: string;
  formaPagamento: { id: string; nome: string; tipo: TipoFormaPagamento };
  contaId: string | null;
  valor: string;
  parcelas: number;
  tarifa: string;
  tarifaValor: string;
  efetuadoEm: string;
  observacoes: string | null;
  status: StatusPagamento;
  estornadoEm: string | null;
  motivoEstorno: string | null;
  createdAt: string;
  titulos: TituloReceberDTO[];
};

export type ResumoPagamentosOsDTO = {
  totalOs: string;
  /** Soma dos pagamentos ATIVOS lançados. */
  totalLancado: string;
  /** max(0, totalOs − totalLancado). */
  saldoALancar: string;
  /** Soma das baixas não estornadas. */
  recebido: string;
  /** Valor em aberto dos títulos não cancelados. */
  emAberto: string;
  atrasado: string;
  /** totalLancado >= totalOs (e totalOs > 0). */
  faturada: boolean;
};

export type PagamentosDaOsDTO = { resumo: ResumoPagamentosOsDTO; pagamentos: PagamentoOsDTO[] };

export type ResumoTitulosDTO = { aVencer: string; atrasado: string; pago: string };

export type BaixaTituloDTO = {
  baixa: {
    id: string;
    tituloId: string;
    valor: string;
    dataPagamento: string;
    contaId: string | null;
    observacoes: string | null;
  };
  titulo: TituloReceberDTO;
};

export type InadimplenteDTO = {
  clienteId: string;
  nome: string;
  telefone: string | null;
  whatsapp: string | null;
  valorAtrasado: string;
  titulosAtrasados: number;
  vencimentoMaisAntigo: string;
  bloqueioInadimplencia: boolean;
  limiteInadimplencia: string;
  /** bloqueioInadimplencia && valorAtrasado > limiteInadimplencia. */
  bloqueado: boolean;
  /** Última cobrança por mensagem (W1-6); null se nunca cobrado. */
  ultimaCobranca: { em: string; status: 'ENVIADO' | 'ENTREGUE' | 'LIDO' | 'ERRO' } | null;
};

/** Enviar cobrança (W1-6): `forcar` ignora o intervalo mínimo e só o dono pode usar. */
export const EnviarCobrancaSchema = z.object({ forcar: z.boolean().optional() });
export type EnviarCobranca = z.infer<typeof EnviarCobrancaSchema>;
