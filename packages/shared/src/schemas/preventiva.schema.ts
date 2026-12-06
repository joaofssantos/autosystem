import { z } from 'zod';

/** Validade do item (W1-10): 1..120 meses e 1..1.000.000 km; nulo = sem preventiva. */
export const VALIDADE_MESES_MAX = 120;
export const VALIDADE_KM_MAX = 1_000_000;
export const ValidadeMesesSchema = z.number().int().min(1).max(VALIDADE_MESES_MAX).nullable().optional();
export const ValidadeKmSchema = z.number().int().min(1).max(VALIDADE_KM_MAX).nullable().optional();

export const SituacaoPreventivaSchema = z.enum(['PENDENTE', 'LEMBRADA', 'AGENDADA', 'REALIZADA', 'CANCELADA']);
export type SituacaoPreventiva = z.infer<typeof SituacaoPreventivaSchema>;

const dia = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use AAAA-MM-DD');

export const ListarPreventivasQuerySchema = z.object({
  situacao: SituacaoPreventivaSchema.optional(),
  /** Período da data prevista (inclusivo, dia de calendário em São Paulo). */
  de: dia.optional(),
  ate: dia.optional(),
  /** Só as vencidas: PENDENTE/LEMBRADA com data prevista passada ou km previsto já atingido. */
  atrasadas: z.enum(['true', 'false']).transform((v) => v === 'true').optional(),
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
