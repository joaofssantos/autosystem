import { z } from 'zod';
import { PaginationSchema } from '@oficina/shared';
import { FornecedorSchema } from '@oficina/shared';

export const ListarFornecedoresQuerySchema = PaginationSchema.extend({
  search: z.string().trim().min(1).optional(),
  ativo: z.coerce.boolean().optional(),
});

export type ListarFornecedoresQuery = z.infer<typeof ListarFornecedoresQuerySchema>;

export const CriarFornecedorBodySchema = FornecedorSchema;

export type CriarFornecedorBody = z.infer<typeof CriarFornecedorBodySchema>;

export const AtualizarFornecedorBodySchema = CriarFornecedorBodySchema.partial();
export type AtualizarFornecedorBody = z.infer<typeof AtualizarFornecedorBodySchema>;
