import { z } from 'zod';
import { MovimentacaoSchema, PaginationSchema, PedidoCompraSchema, ProdutoSchema } from '@oficina/shared';

export const ListarProdutosQuerySchema = PaginationSchema.extend({
  categoria: z.enum(['PECA', 'FLUIDO', 'FILTRO', 'FERRAMENTA', 'CONSUMIVEL', 'OUTROS']).optional(),
  alerta: z.coerce.boolean().optional(),
  search: z.string().trim().min(1).optional(),
});

export type ListarProdutosQuery = z.infer<typeof ListarProdutosQuerySchema>;

export const CriarProdutoBodySchema = ProdutoSchema;
export type CriarProdutoBody = z.infer<typeof CriarProdutoBodySchema>;

export const AtualizarProdutoBodySchema = ProdutoSchema.partial();
export type AtualizarProdutoBody = z.infer<typeof AtualizarProdutoBodySchema>;

export const RegistrarMovimentacaoBodySchema = MovimentacaoSchema.extend({
  osId: z.string().uuid().optional(),
  pedidoId: z.string().uuid().optional(),
});

export type RegistrarMovimentacaoBody = z.infer<typeof RegistrarMovimentacaoBodySchema>;

export const ListarMovimentacoesQuerySchema = PaginationSchema.extend({
  produtoId: z.string().uuid().optional(),
  tipo: z.enum(['ENTRADA', 'SAIDA', 'AJUSTE_POSITIVO', 'AJUSTE_NEGATIVO']).optional(),
  from: z.string().datetime().optional(),
  to: z.string().datetime().optional(),
});

export type ListarMovimentacoesQuery = z.infer<typeof ListarMovimentacoesQuerySchema>;

export const ListarPedidosQuerySchema = PaginationSchema.extend({
  status: z.enum(['RASCUNHO', 'ENVIADO', 'RECEBIDO', 'CANCELADO']).optional(),
  fornecedorId: z.string().uuid().optional(),
});

export type ListarPedidosQuery = z.infer<typeof ListarPedidosQuerySchema>;

export const CriarPedidoBodySchema = PedidoCompraSchema;
export type CriarPedidoBody = z.infer<typeof CriarPedidoBodySchema>;

export const AtualizarPedidoBodySchema = PedidoCompraSchema.partial().omit({ fornecedorId: true });
export type AtualizarPedidoBody = z.infer<typeof AtualizarPedidoBodySchema>;

