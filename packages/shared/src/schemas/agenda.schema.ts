import { z } from 'zod';

import { KM_MAX } from './preventiva.schema.js';

/** ATRASADO não é situação: é derivado (ABERTO com início no passado). */
export const SituacaoAgendamentoSchema = z.enum(['ABERTO', 'REALIZADO', 'CANCELADO']);
export type SituacaoAgendamento = z.infer<typeof SituacaoAgendamentoSchema>;

export const AGENDA_DURACAO_PADRAO_MIN = 60;
export const AGENDA_INTERVALO_MAX_DIAS = 62;

/**
 * Meia-noite do dia "YYYY-MM-DD" em São Paulo. O Brasil não tem horário de verão desde 2019, então o
 * deslocamento é fixo (-03:00); revisar se voltar a existir.
 */
export function instanteSP(dia: string, hora = '00:00'): Date {
  return new Date(`${dia}T${hora}:00-03:00`);
}

const campos = {
  inicio: z.string().datetime({ offset: true }),
  duracaoMin: z.number().int().min(5).max(1440),
  clienteId: z.string().uuid(),
  veiculoId: z.string().uuid().nullable(),
  descricao: z.string().trim().max(1000).nullable(),
};

export const CriarAgendamentoSchema = z.object({
  ...campos,
  duracaoMin: campos.duracaoMin.default(AGENDA_DURACAO_PADRAO_MIN),
  veiculoId: campos.veiculoId.optional(),
  descricao: campos.descricao.optional(),
});
export type CriarAgendamentoInput = z.input<typeof CriarAgendamentoSchema>;
export type CriarAgendamento = z.infer<typeof CriarAgendamentoSchema>;

export const AtualizarAgendamentoSchema = z.object(campos).partial();
export type AtualizarAgendamento = z.infer<typeof AtualizarAgendamentoSchema>;

export const SituacaoAgendamentoBodySchema = z.object({ situacao: SituacaoAgendamentoSchema });

export const AbrirOsAgendamentoSchema = z.object({
  kmEntrada: z.number().int().min(0).max(KM_MAX, 'Quilometragem acima do limite (9.999.999)'),
  veiculoId: z.string().uuid().optional(),
});
export type AbrirOsAgendamento = z.infer<typeof AbrirOsAgendamentoSchema>;

const dia = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use AAAA-MM-DD')
  .refine((v) => {
    const d = new Date(`${v}T00:00:00Z`);
    return !Number.isNaN(d.getTime()) && d.toISOString().startsWith(v);
  }, 'Data inválida');

/** `de` e `ate` são dias de calendário em São Paulo, inclusivos. */
export const ListarAgendaQuerySchema = z
  .object({ de: dia, ate: dia })
  .refine((q) => q.de <= q.ate, { message: '`ate` deve ser igual ou posterior a `de`', path: ['ate'] })
  .refine((q) => (Date.parse(q.ate) - Date.parse(q.de)) / 86_400_000 < AGENDA_INTERVALO_MAX_DIAS, {
    message: `Intervalo máximo de ${AGENDA_INTERVALO_MAX_DIAS} dias`,
    path: ['ate'],
  });
export type ListarAgendaQuery = z.infer<typeof ListarAgendaQuerySchema>;

export type AgendamentoDto = {
  id: string;
  inicio: string;
  duracaoMin: number;
  clienteId: string;
  veiculoId: string | null;
  descricao: string | null;
  situacao: SituacaoAgendamento;
  atrasado: boolean;
  ordemServicoId: string | null;
  cliente: { id: string; nome: string; telefone: string | null; whatsapp: string | null };
  veiculo: { id: string; placa: string; marca: string; modelo: string; km: number } | null;
  ordemServico: { id: string; numero: string } | null;
};
