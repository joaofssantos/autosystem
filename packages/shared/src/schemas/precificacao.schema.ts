import { z } from 'zod';

// W1-12 — precificação por margem/markup. Função pura única, usada pela API e pela tela.

export const MetodoPrecoSchema = z.enum(['MARGEM', 'MARKUP']);
export type MetodoPreco = z.infer<typeof MetodoPrecoSchema>;

/** Lucro padrão em % (0–1000, até 2 casas). O teto de MARGEM (< 100) depende do método da oficina. */
export const LucroPadraoSchema = z
  .number()
  .min(0)
  .max(1000)
  .refine((v) => Math.abs(Math.round(v * 100) - v * 100) < 1e-6, { message: 'Use no máximo 2 casas decimais' })
  .nullable()
  .optional();

export const ERRO_MARGEM_MAXIMA = 'No método de margem, o lucro padrão precisa ser menor que 100%';

// Contas em inteiros (BigInt, 8 casas) para o meio centavo não se perder em ponto flutuante.
const escalar = (v: number) => BigInt(v.toFixed(8).replace('.', ''));

/** Divisão inteira com arredondamento "meio para longe do zero" (`d` > 0). */
function dividir(n: bigint, d: bigint) {
  const um = BigInt(1);
  const dois = um + um;
  const abs = n < BigInt(0) ? -n : n;
  const q = (abs * dois + d) / (d * dois);
  return n < BigInt(0) ? -q : q;
}

/**
 * MARGEM: custo / (1 − t); MARKUP: custo × (1 + t); `t` = lucro / 100. Resultado com 2 casas.
 * Lança `RangeError` se o lucro não valer no método.
 */
export function calcularPrecoVenda(custo: number, lucroPct: number, metodo: MetodoPreco): number {
  if (custo < 0 || lucroPct < 0) throw new RangeError('Custo e lucro padrão não podem ser negativos');
  if (metodo === 'MARGEM' && lucroPct >= 100) throw new RangeError(ERRO_MARGEM_MAXIMA);
  const t = BigInt(Math.round(lucroPct * 100)); // em 1/10000
  const base = BigInt(10000);
  const paraCentavos = BigInt(1_000_000); // de 8 casas para 2
  const centavos =
    metodo === 'MARGEM'
      ? dividir(escalar(custo) * base, (base - t) * paraCentavos)
      : dividir(escalar(custo) * (base + t), base * paraCentavos);
  return Number(centavos) / 100;
}

/** Margem real `(PV − custo) / PV` e markup real `(PV − custo) / custo`, em %; `null` = não se aplica. */
export function calcularMargens(custo: number, precoVenda: number): { margem: number | null; markup: number | null } {
  if (!(custo > 0)) return { margem: null, markup: null };
  const c = escalar(custo);
  const pv = escalar(precoVenda);
  const pct = (d: bigint) => Number(dividir((pv - c) * BigInt(10000), d)) / 100;
  return { margem: pv > BigInt(0) ? pct(pv) : null, markup: pct(c) };
}
