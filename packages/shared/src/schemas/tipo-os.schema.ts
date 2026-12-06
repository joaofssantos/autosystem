import { z } from 'zod';

// W3-B — tipo de OS (cadastro por tenant), nível do tanque e campos de cabeçalho da OS.

export const NIVEIS_TANQUE = ['VAZIO', 'QUARTO', 'MEIO', 'TRES_QUARTOS', 'CHEIO'] as const;
export const NivelTanqueSchema = z.enum(NIVEIS_TANQUE);
export type NivelTanque = z.infer<typeof NivelTanqueSchema>;

/** 0/25/50/75/100% do tanque. */
export const NIVEL_TANQUE_PERCENTUAL: Record<NivelTanque, number> = { VAZIO: 0, QUARTO: 25, MEIO: 50, TRES_QUARTOS: 75, CHEIO: 100 };
/** Rótulo acessível ("Tanque: 1/4"). */
export const NIVEL_TANQUE_ROTULO: Record<NivelTanque, string> = {
  VAZIO: 'Tanque: vazio',
  QUARTO: 'Tanque: 1/4',
  MEIO: 'Tanque: 1/2',
  TRES_QUARTOS: 'Tanque: 3/4',
  CHEIO: 'Tanque: cheio',
};

export const CONTROLE_INTERNO_MAX = 40;
export const TIPO_OS_NOME_MAX = 60;

export const TipoOsBodySchema = z.object({
  nome: z.string().trim().min(1, 'Informe o nome do tipo').max(TIPO_OS_NOME_MAX, `Use até ${TIPO_OS_NOME_MAX} caracteres`),
  ativo: z.boolean().optional(),
});
export type TipoOsBody = z.infer<typeof TipoOsBodySchema>;

export const AtualizarTipoOsBodySchema = TipoOsBodySchema.partial();
export type AtualizarTipoOsBody = z.infer<typeof AtualizarTipoOsBodySchema>;

export const ListarTiposOsQuerySchema = z.object({
  ativo: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .optional(),
  search: z.string().trim().max(60).optional(),
});
export type ListarTiposOsQuery = z.infer<typeof ListarTiposOsQuerySchema>;

/** Campos de cabeçalho da OS (W3-B). Só dados: não mexem em total, estoque, comissão nem títulos. `null` limpa o campo. */
export const CamposCabecalhoOsSchema = z.object({
  tipoOsId: z.string().uuid().nullable().optional(),
  prioridade: z.boolean().optional(),
  nivelTanque: NivelTanqueSchema.nullable().optional(),
  /** Número interno/etiqueta: aparado, vazio vira nulo. */
  controleInterno: z
    .string()
    .trim()
    .max(CONTROLE_INTERNO_MAX, `Use até ${CONTROLE_INTERNO_MAX} caracteres`)
    .transform((v) => (v === '' ? null : v))
    .nullable()
    .optional(),
});
export type CamposCabecalhoOs = z.infer<typeof CamposCabecalhoOsSchema>;

/** Relatório "Faturamento por tipo de OS" (linha por tipo; `tipoId` nulo = "Sem tipo"). Sem custo/margem. */
export interface FaturamentoPorTipoLinhaDTO {
  tipoId: string | null;
  nome: string;
  ativo: boolean | null;
  quantidade: number;
  /** Decimal em string com 2 casas. */
  total: string;
}
export interface FaturamentoPorTipoDTO {
  linhas: FaturamentoPorTipoLinhaDTO[];
  totais: { quantidade: number; total: string };
}
