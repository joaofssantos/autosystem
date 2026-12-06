import { z } from 'zod';

import { MesSchema } from './datas.schema.js';

// Indicadores econômicos (W2-5, j-20261206-de). Regime de caixa, mês civil em America/Sao_Paulo.
// Valores monetários e percentuais saem como string com 2 casas (Decimal até a resposta).

/** Máximo de meses por consulta (D-W25-4). */
export const INDICADORES_MESES_MAX = 36;

/** Meta de lucro da equipe em % (0 ≤ x < 100, até 2 casas); `null` remove. */
export const MetaLucroEquipeSchema = z
  .number({ invalid_type_error: 'Informe a meta de lucro em %' })
  .min(0, 'A meta de lucro deve ser de no mínimo 0%')
  .lt(100, 'A meta de lucro deve ser menor que 100%')
  .refine((v) => Math.abs(Math.round(v * 100) - v * 100) < 1e-6, { message: 'Use no máximo 2 casas decimais' })
  .nullable()
  .optional();

export const IndicadoresQuerySchema = z.object({
  de: MesSchema.optional(),
  ate: MesSchema.optional(),
});
export type IndicadoresQuery = z.infer<typeof IndicadoresQuerySchema>;

export type CorLlc = 'ACIMA_MEDIA' | 'ABAIXO_MEDIA' | 'PREJUIZO';

export interface IndicadorMesDTO {
  mes: string; // AAAA-MM
  /** false só no mês corrente: fica fora das médias e somas. */
  completo: boolean;
  recebido: string; // R
  qtd: number;
  ticket: string | null; // R ÷ Qtd (Qtd 0 → null)
  cf: string; // custo variável (contas VARIAVEL pagas + comissões)
  co: string; // custo de operação (FIXA ou sem natureza)
  despesa: string; // DT = CF + CO
  mc: string; // R − CF
  llc: string; // R − DT
  pctCf: string | null; // % do recebido (R = 0 → null)
  pctCo: string | null;
  pctDespesa: string | null;
  pctLlc: string | null;
  cor: CorLlc | null;
}

export interface IndicadoresTotaisDTO {
  recebido: string | null;
  qtd: string | null;
  ticket: string | null;
  cf: string | null;
  co: string | null;
  despesa: string | null;
  mc: string | null;
  llc: string | null;
  pctCf: string | null;
  pctCo: string | null;
  pctDespesa: string | null;
  pctLlc: string | null;
}

export interface IndicadoresDTO {
  periodo: {
    de: string; // mês inicial efetivo (já cortado no início da apuração)
    ate: string; // mês final efetivo (nunca depois do mês corrente)
    deSolicitado: string;
    ateSolicitado: string;
    hoje: string;
    mesCorrente: string;
    inicioApuracao: string | null;
    cortadoNoInicioApuracao: boolean;
    metaLucroEquipe: string | null;
    mesesCompletos: number;
  };
  meses: IndicadorMesDTO[];
  /** Média dos meses completos (null quando não há mês completo). */
  medias: IndicadoresTotaisDTO;
  /** Soma dos meses completos. */
  somas: IndicadoresTotaisDTO;
  cards: {
    mc: { media: string | null; soma: string | null };
    /** ΣMC ÷ ΣR em % (null com R = 0). */
    imc: string | null;
    /** PE = CO médio ÷ IMC; `indefinido` quando IMC ≤ 0 ou nulo. */
    pe: { valor: string | null; indefinido: boolean };
    /** OB = MDP ÷ (1 − meta/100); null sem meta configurada. */
    objetivo: string | null;
    mdp: string | null;
    pctCf: string | null;
    pctCo: string | null;
    llcMedio: string | null;
  };
  /** Categorias de despesa ativas sem natureza (contam como fixas). */
  categoriasSemNatureza: number;
  avisos: string[];
}
