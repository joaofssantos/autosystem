import { z } from 'zod';
import { AliquotaSchema, DiaSchema, LimiteDescontoPctSchema, MetaLucroEquipeSchema, MetodoPrecoSchema } from '@oficina/shared';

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
  // W2-5: início da apuração (AAAA-MM-DD) e meta de lucro da equipe (%, 0 ≤ x < 100); null limpa.
  inicioApuracao: DiaSchema.nullable().optional(),
  metaLucroEquipe: MetaLucroEquipeSchema,
  // W2-7: alíquotas estimadas de imposto do DRE (%, 0 ≤ x < 100); null limpa.
  aliquotaServicos: AliquotaSchema,
  aliquotaPecas: AliquotaSchema,
});

export const LogoBodySchema = z.object({
  fileName: z.string().min(1),
  contentType: z.string().min(1),
});

