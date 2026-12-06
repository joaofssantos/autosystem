import { z } from 'zod';

import { DataCalendarioSchema, ValorMonetarioSchema, type TipoFormaPagamento } from './financeiro.schema.js';
import { PaginationSchema } from './pagination.schema.js';

// Venda de balcão (W1-11, j-20261205-w3): só peças do estoque, cliente opcional.
// Desconto como no item da OS: fração 0–1. Saídas monetárias como string decimal ("300.00").

export const SITUACOES_VENDA = ['RASCUNHO', 'FINALIZADA', 'CANCELADA'] as const;
export type SituacaoVenda = (typeof SITUACOES_VENDA)[number];

const Desconto = z.number().min(0).max(1);

export const CriarVendaSchema = z.object({
  /** Sem cliente: só pagamento à vista com baixa imediata. */
  clienteId: z.string().uuid().nullable().optional(),
  /** Usuário responsável (comissão vai para o funcionário ligado a ele). Padrão: quem cria. */
  responsavelId: z.string().uuid().nullable().optional(),
  /** Padrão: agora. */
  dataVenda: z.string().datetime().optional(),
  observacoes: z.string().max(1000).nullable().optional(),
  /** Desconto geral da venda (fração 0–1). */
  desconto: Desconto.optional(),
});
export type CriarVendaInput = z.input<typeof CriarVendaSchema>;

export const AtualizarVendaSchema = CriarVendaSchema;
export type AtualizarVendaInput = z.input<typeof AtualizarVendaSchema>;

export const VendaItemSchema = z.object({
  produtoId: z.string().uuid(),
  quantidade: z.number().positive().max(1_000_000),
  desconto: Desconto.default(0),
});
export type VendaItemInput = z.input<typeof VendaItemSchema>;

export const AtualizarVendaItemSchema = z.object({
  quantidade: z.number().positive().max(1_000_000).optional(),
  desconto: Desconto.optional(),
});
export type AtualizarVendaItemInput = z.input<typeof AtualizarVendaItemSchema>;

export const PagamentoVendaSchema = z.object({
  formaPagamentoId: z.string().uuid(),
  /** Padrão: conta destino da forma. */
  contaId: z.string().uuid().optional(),
  valor: ValorMonetarioSchema,
  parcelas: z.number().int().min(1).max(48).default(1),
});
export type PagamentoVendaInput = z.input<typeof PagamentoVendaSchema>;

export const FinalizarVendaSchema = z.object({
  /** A soma precisa ser igual ao total da venda. */
  pagamentos: z.array(PagamentoVendaSchema).min(1).max(20),
});
export type FinalizarVendaInput = z.input<typeof FinalizarVendaSchema>;

export const CancelarVendaSchema = z.object({
  motivo: z.string().max(500).optional(),
});
export type CancelarVendaInput = z.input<typeof CancelarVendaSchema>;

export const ListarVendasQuerySchema = PaginationSchema.extend({
  situacao: z.enum(SITUACOES_VENDA).optional(),
  clienteId: z.string().uuid().optional(),
  /** Data da venda >= de (calendário, America/Sao_Paulo). */
  de: DataCalendarioSchema.optional(),
  /** Data da venda <= ate. */
  ate: DataCalendarioSchema.optional(),
});
export type ListarVendasQueryInput = z.input<typeof ListarVendasQuerySchema>;

// ---------- DTOs ----------

export type VendaItemDTO = {
  id: string;
  produtoId: string;
  produto: { id: string; nome: string; codigo: string | null; unidade: string; estoque: string };
  descricao: string;
  quantidade: string;
  precoUnitario: string;
  desconto: string;
  total: string;
};

export type VendaPagamentoDTO = {
  id: string;
  formaPagamento: { id: string; nome: string; tipo: TipoFormaPagamento };
  contaId: string | null;
  valor: string;
  parcelas: number;
  status: 'ATIVO' | 'ESTORNADO';
};

export type VendaResumoDTO = {
  id: string;
  numero: string;
  dataVenda: string;
  situacao: SituacaoVenda;
  cliente: { id: string; nome: string } | null;
  responsavel: { id: string; nome: string } | null;
  totalBruto: string;
  desconto: string;
  total: string;
  finalizadaEm: string | null;
  canceladaEm: string | null;
};

export type VendaDTO = VendaResumoDTO & {
  observacoes: string | null;
  /** Funcionário que recebe a comissão (do responsável); null = sem comissão. */
  funcionario: { id: string; nome: string } | null;
  motivoCancelamento: string | null;
  itens: VendaItemDTO[];
  pagamentos: VendaPagamentoDTO[];
  createdAt: string;
  updatedAt: string;
};

export type TotaisVendasDTO = { quantidade: number; total: string };
