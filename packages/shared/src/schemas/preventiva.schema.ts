import { z } from 'zod';

/** Validade do item (W1-10): 1..120 meses e 1..1.000.000 km; nulo = sem preventiva. */
export const VALIDADE_MESES_MAX = 120;
export const VALIDADE_KM_MAX = 1_000_000;
export const ValidadeMesesSchema = z
  .number({ invalid_type_error: 'Validade em meses deve ser um número' })
  .int('Validade em meses deve ser um número inteiro')
  .min(1, 'Validade em meses deve ser de pelo menos 1')
  .max(VALIDADE_MESES_MAX, `Validade em meses deve ser de no máximo ${VALIDADE_MESES_MAX}`)
  .nullable()
  .optional();
export const ValidadeKmSchema = z
  .number({ invalid_type_error: 'Validade em km deve ser um número' })
  .int('Validade em km deve ser um número inteiro')
  .min(1, 'Validade em km deve ser de pelo menos 1')
  .max(VALIDADE_KM_MAX, 'Validade em km deve ser de no máximo 1.000.000')
  .nullable()
  .optional();

export const SituacaoPreventivaSchema = z.enum(['PENDENTE', 'LEMBRADA', 'AGENDADA', 'REALIZADA', 'CANCELADA']);
export type SituacaoPreventiva = z.infer<typeof SituacaoPreventivaSchema>;

/** Teto de km (hodômetro) aceito nas entradas: evita estouro do int4 em kmSaida + validadeKm (G2). */
export const KM_MAX = 9_999_999;

const dia = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use AAAA-MM-DD');

export const ListarPreventivasQuerySchema = z.object({
  situacao: SituacaoPreventivaSchema.optional(),
  /** Período da data prevista (inclusivo, dia de calendário em São Paulo). */
  de: dia.optional(),
  ate: dia.optional(),
  /** Só as vencidas: PENDENTE/LEMBRADA com data prevista passada ou km previsto já atingido. */
  atrasadas: z.enum(['true', 'false']).transform((v) => v === 'true').optional(),
  /** Só as preventivas com km previsto (as que não têm data entram aqui; o período considera só as com data). */
  porKm: z.enum(['true', 'false']).transform((v) => v === 'true').optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(1000).default(200),
});
export type ListarPreventivasQuery = z.infer<typeof ListarPreventivasQuerySchema>;

export const AgendarPreventivaSchema = z.object({
  inicio: z.string().datetime({ offset: true }),
  duracaoMin: z.number().int().min(5).max(1440).default(60),
});
export type AgendarPreventiva = z.infer<typeof AgendarPreventivaSchema>;

export type PreventivaDto = {
  id: string;
  situacao: SituacaoPreventiva;
  descricao: string;
  /** AAAA-MM-DD */
  dataPrevista: string | null;
  kmPrevisto: number | null;
  lembreteEnviadoEm: string | null;
  agendamentoId: string | null;
  ordemServicoId: string;
  atrasada: boolean;
  semWhatsapp: boolean;
  cliente: { id: string; nome: string; telefone: string | null; whatsapp: string | null };
  veiculo: { id: string; placa: string; marca: string; modelo: string; km: number };
};
