import { z } from 'zod';
import { LucroPadraoSchema } from './precificacao.schema.js';
import { ValidadeKmSchema, ValidadeMesesSchema } from './preventiva.schema.js';

/**
 * Teto (exclusivo) dos campos de dinheiro do produto e do custo da movimentação (E1 da W1-11; m1/m2 da
 * rodada 2): o valor precisa ser MENOR que isso — daí para cima a conta de preço deixa de ser exata.
 */
export const PRECO_PRODUTO_MAXIMO = 1e12;

export const ProdutoSchema = z.object({
  codigo: z.string().optional(),
  partNumber: z.string().optional(),
  nome: z.string().min(2).max(200),
  descricao: z.string().optional(),
  categoria: z.enum(['PECA', 'FLUIDO', 'FILTRO', 'FERRAMENTA', 'CONSUMIVEL', 'OUTROS']),
  unidade: z.string().default('UN'),
  precoCompra: z.number().min(0).lt(PRECO_PRODUTO_MAXIMO).default(0),
  // Sem preço no corpo: calculado pelo lucro padrão (se houver); senão 0 na criação.
  precoVenda: z.number().min(0).lt(PRECO_PRODUTO_MAXIMO).optional(),
  lucroPadrao: LucroPadraoSchema,
  estoqueMinimo: z.number().min(0).default(0),
  localizacao: z.string().optional(),
  // W1-10: validade para gerar a preventiva (nulo = sem preventiva).
  validadeMeses: ValidadeMesesSchema,
  validadeKm: ValidadeKmSchema,
});

export type ProdutoInput = z.input<typeof ProdutoSchema>;
export type Produto = z.infer<typeof ProdutoSchema>;

export const MovimentacaoSchema = z.object({
  produtoId: z.string().uuid(),
  tipo: z.enum(['ENTRADA', 'SAIDA', 'AJUSTE_POSITIVO', 'AJUSTE_NEGATIVO']),
  quantidade: z.number().positive(),
  custo: z.number().min(0).lt(PRECO_PRODUTO_MAXIMO).optional(),
  motivo: z.string().optional(),
});

export type MovimentacaoInput = z.input<typeof MovimentacaoSchema>;
export type Movimentacao = z.infer<typeof MovimentacaoSchema>;

export const PedidoCompraSchema = z.object({
  fornecedorId: z.string().uuid(),
  observacoes: z.string().optional(),
  itens: z
    .array(
      z.object({
        produtoId: z.string().uuid(),
        quantidade: z.number().positive(),
        precoUnitario: z.number().min(0),
      }),
    )
    .min(1),
});

export type PedidoCompraInput = z.input<typeof PedidoCompraSchema>;
export type PedidoCompra = z.infer<typeof PedidoCompraSchema>;

