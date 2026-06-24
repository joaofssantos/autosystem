import { z } from 'zod';
import { PaginationSchema, ClienteSchema } from '@oficina/shared';

export const ListarClientesQuerySchema = PaginationSchema.extend({
  search: z.string().trim().min(1).optional(),
  tipo: z.enum(['PF', 'PJ']).optional(),
  ativo: z.coerce.boolean().optional(),
});

export type ListarClientesQuery = z.infer<typeof ListarClientesQuerySchema>;

export const CriarClienteBodySchema = ClienteSchema;

export type CriarClienteBody = z.infer<typeof CriarClienteBodySchema>;

export const AtualizarClienteBodySchema = CriarClienteBodySchema.partial();
export type AtualizarClienteBody = z.infer<typeof AtualizarClienteBodySchema>;
