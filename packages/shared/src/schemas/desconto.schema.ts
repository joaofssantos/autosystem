import { z } from 'zod';

/** Limite de desconto em % (0–100, até 2 casas). `null` remove o limite daquela fonte. */
export const LimiteDescontoPctSchema = z
  .number()
  .min(0)
  .max(100)
  .refine((v) => Math.abs(Math.round(v * 100) - v * 100) < 1e-6, { message: 'Use no máximo 2 casas decimais' })
  .nullable()
  .optional();

export const LimitesDescontoSchema = z.object({
  limiteDescontoPecas: LimiteDescontoPctSchema,
  limiteDescontoServicos: LimiteDescontoPctSchema,
});
export type LimitesDesconto = z.infer<typeof LimitesDescontoSchema>;

export type FonteLimite = 'oficina' | 'usuario' | 'cliente';
export type LimiteEfetivo = { limite: number; fonte: FonteLimite } | null;
/** Limites que valem para quem está logado numa OS; `null` = sem limite. */
export type LimitesEfetivos = { pecas: LimiteEfetivo; servicos: LimiteEfetivo; geral: LimiteEfetivo };
