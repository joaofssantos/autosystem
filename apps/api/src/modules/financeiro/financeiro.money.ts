import { Prisma } from '@prisma/client';

// Dinheiro e datas do financeiro — sempre Decimal, nunca float (specs/financeiro-minimo, A6/A10).

export const FUSO_OFICINA = 'America/Sao_Paulo';

export function dec(value: Prisma.Decimal.Value): Prisma.Decimal {
  return new Prisma.Decimal(value);
}

/** Converte a entrada (number já validado com no máximo 2 casas) para Decimal com 2 casas exatas. */
export function decDeEntrada(value: number): Prisma.Decimal {
  return new Prisma.Decimal(value.toFixed(2));
}

export function centavos(value: Prisma.Decimal): Prisma.Decimal {
  return value.toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
}

/** "300.00" — formato de saída das rotas do financeiro. */
export function fmt(value: Prisma.Decimal): string {
  return centavos(value).toFixed(2);
}

/** "R$ 1.234,56" — para mensagens ao usuário. */
export function brl(value: Prisma.Decimal): string {
  const [inteiro, frac] = fmt(value).split('.');
  const negativo = inteiro!.startsWith('-');
  const digits = negativo ? inteiro!.slice(1) : inteiro!;
  const milhar = digits.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${negativo ? '-' : ''}R$ ${milhar},${frac}`;
}

/**
 * Divide `valor` em `n` parcelas iguais em centavos; o resto do arredondamento vai para a 1ª parcela.
 * Ex.: 100 em 3 → [33.34, 33.33, 33.33]. A soma é sempre exatamente `valor`.
 */
export function dividirEmParcelas(valor: Prisma.Decimal, n: number): Prisma.Decimal[] {
  if (!Number.isInteger(n) || n < 1) throw new Error('Número de parcelas inválido');
  const totalCentavos = BigInt(centavos(valor).mul(100).toFixed(0));
  const base = totalCentavos / BigInt(n);
  const resto = totalCentavos - base * BigInt(n);
  return Array.from({ length: n }, (_, i) => {
    const c = i === 0 ? base + resto : base;
    return new Prisma.Decimal(c.toString()).div(100);
  });
}

/** Data de calendário de hoje ("YYYY-MM-DD") no fuso da oficina. */
export function hoje(agora: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: FUSO_OFICINA }).format(agora);
}

export function addDias(data: string, dias: number): string {
  const d = paraDate(data);
  d.setUTCDate(d.getUTCDate() + dias);
  return deDate(d);
}

/** "YYYY-MM-DD" → Date à meia-noite UTC (como o Prisma grava/lê colunas @db.Date). */
export function paraDate(data: string): Date {
  return new Date(`${data}T00:00:00.000Z`);
}

export function deDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}
