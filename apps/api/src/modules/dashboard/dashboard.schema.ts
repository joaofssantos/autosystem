import { z } from 'zod';

export const GerencialQuerySchema = z.object({
  periodo: z.enum(['hoje', 'semana', 'mes', 'personalizado']).default('hoje'),
  de: z.string().datetime().optional(),
  ate: z.string().datetime().optional(),
});

export type GerencialQuery = z.infer<typeof GerencialQuerySchema>;

