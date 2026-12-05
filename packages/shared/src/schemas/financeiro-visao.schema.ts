import { z } from 'zod';

import type { TipoContaFinanceira } from './financeiro.schema.js';

// Visão financeira do mês (j-20261205-az). Somente leitura; saídas monetárias em string decimal.

export const VisaoFinanceiraQuerySchema = z.object({
  /** "AAAA-MM". Padrão: mês corrente (America/Sao_Paulo). */
  mes: z
    .string()
    .regex(/^[1-9]\d{3}-(0[1-9]|1[0-2])$/, 'Mês no formato AAAA-MM')
    .optional(),
});

export type TituloAtrasadoDTO = { id: string; descricao: string; vencimento: string; valorAberto: string };

/** Um lado da visão (a receber ou a pagar). */
export type VisaoLadoDTO = {
  /**
   * Em aberto e vencido antes de hoje. No mês corrente: de qualquer mês; nos outros: só do mês.
   * Igual a atrasadasNoMes + atrasadasAnteriores.
   */
  atrasadas: string;
  atrasadasNoMes: string;
  /** Vencido antes do mês corrente; "0.00" nos outros meses. */
  atrasadasAnteriores: string;
  /** Em aberto com vencimento no mês, de hoje em diante. */
  proximas: string;
  /** atrasadas + proximas. */
  emAberto: string;
  /** Baixas não estornadas com data de pagamento no mês (recebido / pago). */
  realizado: string;
  qtdAtrasadas: number;
  /** As mais antigas (no máximo 5). */
  listaAtrasadas: TituloAtrasadoDTO[];
};

export type SaldoContaDTO = {
  id: string;
  nome: string;
  tipo: TipoContaFinanceira;
  removida: boolean;
  saldoInicial: string;
  entradas: string;
  saidas: string;
  saldo: string;
};

export type VisaoFinanceiraDTO = {
  mes: string;
  de: string;
  ate: string;
  hoje: string;
  receber: VisaoLadoDTO;
  pagar: VisaoLadoDTO;
  /** Saldo atual (todas as baixas), independente do mês navegado. */
  contas: SaldoContaDTO[];
  /** Baixas sem conta informada: não entram no saldo de nenhuma conta nem no total. */
  semConta: { entradas: string; saidas: string };
  saldoTotal: string;
  /** (recebido + a receber do mês) − (pago + a pagar do mês). */
  resultadoPrevisto: string;
};
