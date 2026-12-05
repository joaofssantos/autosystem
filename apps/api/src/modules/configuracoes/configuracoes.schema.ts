import { z } from 'zod';
import { LimiteDescontoPctSchema, MetodoPrecoSchema } from '@oficina/shared';

export const AtualizarConfiguracaoBodySchema = z.object({
  nomeOficina: z.string().min(1).optional(),
  cnpj: z.string().optional(),
  ie: z.string().optional(),
  im: z.string().optional(),
  telefone: z.string().optional(),
  email: z.string().email().optional(),
  site: z.string().url().optional(),
  endereco: z.unknown().optional(),
  logoUrl: z.string().url().optional(),
  textoGarantia: z.string().min(1).max(5000).optional(),
  valorHoraPadrao: z.coerce.number().nonnegative().optional(),
  osNumeroInicial: z.coerce.number().int().positive().optional(),
  diasGarantia: z.coerce.number().int().positive().optional(),
  whatsappProvider: z.enum(['evolution', 'twilio']).optional(),
  whatsappApiUrl: z.string().url().optional(),
  whatsappApiKey: z.string().optional(),
  whatsappNumero: z.string().optional(),
  placaApiUrl: z.string().url().optional(),
  placaApiKey: z.string().optional(),
  msgOrcamento: z.string().optional(),
  msgOsEntregue: z.string().optional(),
  msgLembreteRevisao: z.string().optional(),
  faturarSomenteComPagamento: z.boolean().optional(),
  itensNascemAprovados: z.boolean().optional(),
  limiteDescontoPecas: LimiteDescontoPctSchema,
  limiteDescontoServicos: LimiteDescontoPctSchema,
  metodoPreco: MetodoPrecoSchema.optional(),
});

export const LogoBodySchema = z.object({
  fileName: z.string().min(1),
  contentType: z.string().min(1),
});

