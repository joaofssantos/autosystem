import { z } from 'zod';

import { PaginationSchema } from '@oficina/shared';

export const SegmentoSchema = z.enum(['ativo', 'em_risco', 'inativo', 'vip']);

export const ListarClientesQuerySchema = PaginationSchema.extend({
  search: z.string().optional(),
  segmento: SegmentoSchema.optional(),
});

export const EnviarMensagemBodySchema = z.object({
  clienteIds: z.array(z.string().uuid()).min(1).max(500),
  mensagem: z.string().min(1).max(5000),
  tipo: z.enum(['texto', 'os_pdf']).default('texto'),
});

export const ListarInteracoesQuerySchema = PaginationSchema.extend({
  clienteId: z.string().uuid().optional(),
  tipo: z.enum(['LEMBRETE', 'ORCAMENTO', 'OS_ENTREGUE', 'ANIVERSARIO', 'MANUAL', 'PREVENTIVA', 'COBRANCA']).optional(),
  de: z.string().datetime().optional(),
  ate: z.string().datetime().optional(),
});

export const AtualizarConfigBodySchema = z.object({
  lembreteInatividade: z.boolean().optional(),
  diasInatividade: z.coerce.number().int().positive().optional(),
  lembreteAniversario: z.boolean().optional(),
  mensagemAniversario: z.string().min(1).max(500).optional(),
  lembreteRevisao: z.boolean().optional(),
  kmAntecedencia: z.coerce.number().int().positive().optional(),
  diasAntecedenciaPreventiva: z.coerce.number().int().min(1).max(365).optional(),
  mensagemPreventiva: z.string().min(1).max(500).optional(),
  mensagemCobranca: z.string().min(1).max(500).optional(),
  diasEntreCobrancas: z.coerce.number().int().min(1).max(90).optional(),
  cobrancaAutomatica: z.boolean().optional(),
  diasAtrasoMinimo: z.coerce.number().int().min(0).max(365).optional(),
});
