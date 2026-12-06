import { z } from 'zod';

import { ValidadeKmSchema, ValidadeMesesSchema } from './preventiva.schema.js';

export const TipoServicoSchema = z.object({
  nome: z.string().min(2).max(150),
  categoria: z.enum([
    'FREIOS',
    'SUSPENSAO',
    'MOTOR',
    'CAMBIO',
    'ELETRICA',
    'AR_CONDICIONADO',
    'FUNILARIA',
    'LUBRIFICACAO',
    'REVISAO',
    'OUTROS',
  ]),
  descricao: z.string().optional(),
  // W1-10: validade para gerar a preventiva (nulo = sem preventiva).
  validadeMeses: ValidadeMesesSchema,
  validadeKm: ValidadeKmSchema,
});

export type TipoServicoInput = z.input<typeof TipoServicoSchema>;
export type TipoServico = z.infer<typeof TipoServicoSchema>;

export const TemparioSchema = z.object({
  tipoServicoId: z.string().uuid(),
  marca: z.string().optional(),
  modelo: z.string().optional(),
  anoInicio: z.number().int().min(1900).optional(),
  anoFim: z.number().int().optional(),
  tempoHoras: z.number().positive().multipleOf(0.25),
});

export type TemparioInput = z.input<typeof TemparioSchema>;
export type Tempario = z.infer<typeof TemparioSchema>;

export const ResolverTemparioQuerySchema = z.object({
  tipoServicoId: z.string().uuid(),
  marca: z.string().optional(),
  modelo: z.string().optional(),
  ano: z.number().int().optional(),
});

export type ResolverTemparioQueryInput = z.input<typeof ResolverTemparioQuerySchema>;
export type ResolverTemparioQuery = z.infer<typeof ResolverTemparioQuerySchema>;

