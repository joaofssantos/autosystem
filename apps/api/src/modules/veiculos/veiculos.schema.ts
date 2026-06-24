import { z } from 'zod';
import { PaginationSchema, VeiculoSchema } from '@oficina/shared';

export const ListarVeiculosQuerySchema = PaginationSchema.extend({
  clienteId: z.string().uuid().optional(),
  placa: z.string().trim().min(1).optional(),
});

export type ListarVeiculosQuery = z.infer<typeof ListarVeiculosQuerySchema>;

export const CriarVeiculoBodySchema = VeiculoSchema;

export type CriarVeiculoBody = z.infer<typeof CriarVeiculoBodySchema>;

export const AtualizarVeiculoBodySchema = CriarVeiculoBodySchema.partial();
export type AtualizarVeiculoBody = z.infer<typeof AtualizarVeiculoBodySchema>;
