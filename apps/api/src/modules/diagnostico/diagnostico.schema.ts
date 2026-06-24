import { z } from 'zod';

export const OsParamsSchema = z.object({ osId: z.string().uuid() });
export const IdParamsSchema = z.object({ id: z.string().uuid() });

export const CriarDiagnosticoBodySchema = z.object({
  dtcs: z.array(z.string().min(1)).max(20).default([]),
  sintomas: z.string().min(1).max(5000),
});

export const EnviarMensagemBodySchema = z.object({
  conteudo: z.string().min(1).max(8000),
  fotos: z.array(z.string().url()).max(3).optional(),
});

