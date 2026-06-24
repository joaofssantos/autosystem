import { z } from 'zod';
import { AlocacaoSchema, PaginationSchema, VagaSchema } from '@oficina/shared';

export const ListarVagasQuerySchema = PaginationSchema.extend({
  tipo: z
    .enum([
      'ELEVADOR',
      'BAIA_INTERNA',
      'BAIA_EXTERNA',
      'AREA_LAVAGEM',
      'AREA_FUNILARIA',
      'ESTACIONAMENTO',
    ])
    .optional(),
  status: z.enum(['LIVRE', 'OCUPADA', 'RESERVADA', 'MANUTENCAO']).optional(),
});

export type ListarVagasQuery = z.infer<typeof ListarVagasQuerySchema>;

export const CriarVagaBodySchema = VagaSchema;
export type CriarVagaBody = z.infer<typeof CriarVagaBodySchema>;

export const AtualizarVagaBodySchema = VagaSchema.partial().omit({ codigo: true });
export type AtualizarVagaBody = z.infer<typeof AtualizarVagaBodySchema>;

export const ListarAlocacoesQuerySchema = PaginationSchema.extend({
  vagaId: z.string().uuid().optional(),
  funcionarioId: z.string().uuid().optional(),
  ordemServicoId: z.string().uuid().optional(),
});

export type ListarAlocacoesQuery = z.infer<typeof ListarAlocacoesQuerySchema>;

export const CriarAlocacaoBodySchema = AlocacaoSchema;
export type CriarAlocacaoBody = z.infer<typeof CriarAlocacaoBodySchema>;

