import { z } from 'zod';
import {
  AtualizarContaFinanceiraSchema,
  AtualizarFormaPagamentoSchema,
  BaixarTituloSchema,
  ContaFinanceiraSchema,
  EstornarPagamentoSchema,
  FormaPagamentoSchema,
  LancarPagamentoSchema,
  ListarTitulosQuerySchema,
} from '@oficina/shared';

export const IdParamsSchema = z.object({ id: z.string().uuid() });
export const PagamentoParamsSchema = z.object({ id: z.string().uuid(), pagamentoId: z.string().uuid() });

export const CriarContaBodySchema = ContaFinanceiraSchema;
export type CriarContaBody = z.infer<typeof CriarContaBodySchema>;
export const AtualizarContaBodySchema = AtualizarContaFinanceiraSchema;
export type AtualizarContaBody = z.infer<typeof AtualizarContaBodySchema>;

export const CriarFormaBodySchema = FormaPagamentoSchema;
export type CriarFormaBody = z.infer<typeof CriarFormaBodySchema>;
export const AtualizarFormaBodySchema = AtualizarFormaPagamentoSchema;
export type AtualizarFormaBody = z.infer<typeof AtualizarFormaBodySchema>;

export const LancarPagamentoBodySchema = LancarPagamentoSchema;
export type LancarPagamentoBody = z.infer<typeof LancarPagamentoBodySchema>;
export const EstornarPagamentoBodySchema = EstornarPagamentoSchema;
export type EstornarPagamentoBody = z.infer<typeof EstornarPagamentoBodySchema>;

export const BaixarTituloBodySchema = BaixarTituloSchema;
export type BaixarTituloBody = z.infer<typeof BaixarTituloBodySchema>;

export const ListarTitulosQuerySchemaApi = ListarTitulosQuerySchema;
export type ListarTitulosQuery = z.infer<typeof ListarTitulosQuerySchema>;
