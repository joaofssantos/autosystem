import { z } from 'zod';

export const ConsultarPlacaBodySchema = z.object({
  placa: z
    .string()
    .min(1)
    .transform((v) => v.replace(/[^a-zA-Z0-9]/g, '').toUpperCase())
    .refine((v) => v.length >= 7, { message: 'Placa inválida' }),
  veiculoId: z.string().uuid().optional(),
});

export const JobParamsSchema = z.object({
  jobId: z.string().min(1),
});

export const ConsultarFipeQuerySchema = z.object({
  tipo: z.enum(['carros', 'motos', 'caminhoes']).default('carros'),
  marcaId: z.string().min(1),
  modeloId: z.string().min(1),
  anoId: z.string().min(1),
});

export const ListarMarcasQuerySchema = z.object({
  tipo: z.enum(['carros', 'motos', 'caminhoes']).default('carros'),
});

export const ListarModelosQuerySchema = z.object({
  tipo: z.enum(['carros', 'motos', 'caminhoes']).default('carros'),
  marcaId: z.string().min(1),
});

export const ListarAnosQuerySchema = z.object({
  tipo: z.enum(['carros', 'motos', 'caminhoes']).default('carros'),
  marcaId: z.string().min(1),
  modeloId: z.string().min(1),
});

export const FichaTecnicaParamsSchema = z.object({
  veiculoId: z.string().uuid(),
});

export const FichaTecnicaQuerySchema = z.object({
  forcar: z
    .union([z.literal('true'), z.literal('false')])
    .optional()
    .transform((v) => v === 'true'),
});

export const PartNumberQuerySchema = z.object({
  q: z.string().min(1),
  marca: z.string().optional(),
  modelo: z.string().optional(),
  ano: z.string().optional(),
});
