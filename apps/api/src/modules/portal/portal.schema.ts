import { z } from 'zod';

export const SolicitarOtpBodySchema = z.object({
  telefone: z.string().min(8).max(40),
});

export const VerificarOtpBodySchema = z.object({
  telefone: z.string().min(8).max(40),
  otp: z.string().regex(/^\\d{6}$/),
});

export const OsParamsSchema = z.object({
  id: z.string().uuid(),
});

