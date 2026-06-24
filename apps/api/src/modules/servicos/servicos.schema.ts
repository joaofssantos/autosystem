import { z } from 'zod';
import { PaginationSchema, ResolverTemparioQuerySchema, TemparioSchema, TipoServicoSchema } from '@oficina/shared';

export const ListarServicosQuerySchema = PaginationSchema.extend({
  categoria: TipoServicoSchema.shape.categoria.optional(),
  ativo: z.coerce.boolean().optional(),
});

export type ListarServicosQuery = z.infer<typeof ListarServicosQuerySchema>;

export const CriarServicoBodySchema = TipoServicoSchema;
export type CriarServicoBody = z.infer<typeof CriarServicoBodySchema>;

export const AtualizarServicoBodySchema = TipoServicoSchema.partial();
export type AtualizarServicoBody = z.infer<typeof AtualizarServicoBodySchema>;

export const ListarTemparioQuerySchema = PaginationSchema.extend({
  tipoServicoId: z.string().uuid().optional(),
  marca: z.string().trim().min(1).optional(),
  modelo: z.string().trim().min(1).optional(),
});

export type ListarTemparioQuery = z.infer<typeof ListarTemparioQuerySchema>;

export const CriarTemparioBodySchema = TemparioSchema;
export type CriarTemparioBody = z.infer<typeof CriarTemparioBodySchema>;

export const AtualizarTemparioBodySchema = TemparioSchema.partial().omit({ tipoServicoId: true });
export type AtualizarTemparioBody = z.infer<typeof AtualizarTemparioBodySchema>;

export const ResolverTemparioQueryInputSchema = ResolverTemparioQuerySchema.extend({
  ano: z.coerce.number().int().optional(),
});

export type ResolverTemparioQueryInput = z.infer<typeof ResolverTemparioQueryInputSchema>;

