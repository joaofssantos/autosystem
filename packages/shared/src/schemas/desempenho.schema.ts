import { z } from 'zod';

import { DiaSchema, MesSchema } from './datas.schema.js';

// Dias úteis do mês e painel de desempenho (W2-6, j-20261206-jn). Mês civil em America/Sao_Paulo.
// Valores monetários e percentuais saem como string com 2 casas (Decimal até a resposta).

/** Datas úteis de um mês (AAAA-MM-DD). A pertinência ao mês é conferida na API (400 com mensagem). */
export const CalendarioUtilBodySchema = z.object({
  dias: z.array(DiaSchema, { required_error: 'Informe os dias úteis', invalid_type_error: 'Informe os dias úteis' }).max(31, 'Um mês tem no máximo 31 dias'),
});
export type CalendarioUtilBody = z.infer<typeof CalendarioUtilBodySchema>;

export const CalendarioUtilParamsSchema = z.object({ mes: MesSchema });
export const DesempenhoQuerySchema = z.object({ mes: MesSchema.optional() });
export type DesempenhoQuery = z.infer<typeof DesempenhoQuerySchema>;

export interface CalendarioUtilDTO {
  mes: string; // AAAA-MM
  /** false → nunca salvo: `dias` traz só a sugestão (seg–sex) para o editor. */
  informado: boolean;
  dias: string[]; // datas úteis (salvas, ou a sugestão seg–sex quando não informado)
  editavel: boolean;
}

export interface DesempenhoDTO {
  mes: string;
  hoje: string;
  calendarioInformado: boolean;
  /** Tudo abaixo é null sem calendário. */
  diasUteis: { total: number; decorridos: number } | null;
  alvo: { valor: string | null; origem: 'OBJETIVO' | 'PE' | null } | null;
  metaDiaria: string | null;
  esperado: string | null;
  recebido: string | null;
  /** recebido ÷ esperado × 100; esperado 0/nulo → null. */
  performancePct: string | null;
  projecao: string | null;
  custoFornecedor: { pct: string | null; medio: string | null } | null;
  quantidade: { qtd: number; mediaDiaria: string | null; mediaHistorica: string | null } | null;
  ticket: { valor: string | null; medio: string | null } | null;
  avisos: string[];
}
