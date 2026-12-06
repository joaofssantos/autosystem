import { z } from 'zod';

import { MesSchema } from './datas.schema.js';

// DRE completo por categoria (W2-7, j-20261206-u2). Valores monetários e percentuais saem como string com
// 2 casas (Decimal até a resposta). O mês civil é o de America/Sao_Paulo.

export const GRUPOS_DRE = ['OPERACIONAL', 'ADMINISTRATIVA', 'FINANCEIRA', 'NAO_OPERACIONAL'] as const;
export type GrupoDre = (typeof GRUPOS_DRE)[number];
export const GrupoDreSchema = z.enum(GRUPOS_DRE);

export const GRUPO_DRE_ROTULO: Record<GrupoDre, string> = {
  OPERACIONAL: 'Operacional (custos)',
  ADMINISTRATIVA: 'Administrativa',
  FINANCEIRA: 'Financeira',
  NAO_OPERACIONAL: 'Não operacional',
};

export const REGIMES_DRE = ['competencia', 'caixa'] as const;
export type RegimeDre = (typeof REGIMES_DRE)[number];

export const DreMensalQuerySchema = z.object({
  mes: MesSchema,
  regime: z.enum(REGIMES_DRE).default('competencia'),
});
export type DreMensalQuery = z.infer<typeof DreMensalQuerySchema>;

/** Alíquota estimada de imposto em % (0 ≤ x < 100, até 2 casas); `null` remove. */
export const AliquotaSchema = z
  .number({ invalid_type_error: 'Informe a alíquota em %' })
  .min(0, 'A alíquota deve ser de no mínimo 0%')
  .lt(100, 'A alíquota deve ser menor que 100%')
  .refine((v) => Math.abs(Math.round(v * 100) - v * 100) < 1e-6, { message: 'Use no máximo 2 casas decimais' })
  .nullable()
  .optional();

export type DreNivel = 'grupo' | 'total' | 'categoria';

export interface DreLinhaDTO {
  /** Identificador estável da linha (ex.: `RB`, `ded.imposto_servicos`, `cat:<id>`). */
  chave: string;
  rotulo: string;
  nivel: DreNivel;
  /** Recuo na hierarquia: 0 = total/grupo, 1 = linha dentro do grupo. */
  profundidade: number;
  valor: string;
  /** % sobre a RB (RB = 0 → null). */
  pct: string | null;
  categoriaId?: string;
}

export interface DreTotaisDTO {
  RB: string;
  deducoes: string;
  RL: string;
  CS: string;
  MV: string;
  CSMV: string;
  MC: string;
  admin: string;
  financeiras: string;
  naoOperacionais: string;
  receitasNaoOperacionais: string;
  resultado: string;
}

export type DreAvisoCodigo =
  | 'CATEGORIAS_SEM_GRUPO'
  | 'ALIQUOTA_SERVICOS'
  | 'ALIQUOTA_PECAS'
  | 'ALIQUOTA_UMA_SO'
  | 'COMISSAO_CATEGORIA_FORA'
  | 'FORNECEDOR_PECAS_FORA'
  | 'CUSTO_COMPRA_OS_PENDENTE'
  | 'IMPOSTOS_FORA'
  | 'SEM_CATEGORIA_COMISSAO'
  | 'MES_CORRENTE';

export interface DreAvisoDTO {
  codigo: DreAvisoCodigo;
  mensagem: string;
  /** Rota do app que resolve o aviso. */
  link?: string;
}

export interface DreDTO {
  mes: string;
  regime: RegimeDre;
  linhas: DreLinhaDTO[];
  totais: DreTotaisDTO;
  avisos: DreAvisoDTO[];
}
