import { z } from 'zod';
import { PaginationSchema } from '@oficina/shared';
import { FuncionarioSchema } from '@oficina/shared';

export const ListarFuncionariosQuerySchema = PaginationSchema.extend({
  ativo: z.coerce.boolean().optional(),
  especialidade: z.string().trim().min(1).optional(),
  search: z.string().trim().min(1).optional(),
});

export type ListarFuncionariosQuery = z.infer<typeof ListarFuncionariosQuerySchema>;

export const CriarFuncionarioBodySchema = FuncionarioSchema;

export type CriarFuncionarioBody = z.infer<typeof CriarFuncionarioBodySchema>;

export const AtualizarFuncionarioBodySchema = CriarFuncionarioBodySchema.partial();
export type AtualizarFuncionarioBody = z.infer<typeof AtualizarFuncionarioBodySchema>;

export const ComissoesQuerySchema = z.object({
  mes: z.string().regex(/^\d{4}-\d{2}$/),
});

export type ComissoesQuery = z.infer<typeof ComissoesQuerySchema>;
