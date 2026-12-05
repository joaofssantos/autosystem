import type { Prisma } from '@prisma/client';
import type { IntervaloRecorrencia } from '@oficina/shared';

import { addDias, dividirEmParcelas, paraDate, deDate } from './financeiro.money.js';

/** Como no a receber, mas o resto de centavos vai para a ÚLTIMA parcela: 100 em 3 → 33,33 / 33,33 / 33,34. */
export function dividirComRestoNaUltima(valor: Prisma.Decimal, n: number): Prisma.Decimal[] {
  const [primeira, ...resto] = dividirEmParcelas(valor, n);
  return [...resto, primeira!];
}

/** Soma meses mantendo o dia; se o mês não tem o dia, usa o último (31/01 + 1 → 28/02). */
function addMeses(data: string, meses: number): string {
  const d = paraDate(data);
  const dia = d.getUTCDate();
  const alvo = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + meses, 1));
  const ultimo = new Date(Date.UTC(alvo.getUTCFullYear(), alvo.getUTCMonth() + 1, 0)).getUTCDate();
  alvo.setUTCDate(Math.min(dia, ultimo));
  return deDate(alvo);
}

/** Data da n-ésima ocorrência (n começa em 1), sempre calculada a partir da data inicial. */
export function vencimentoDaOcorrencia(inicio: string, intervalo: IntervaloRecorrencia, n: number): string {
  const k = n - 1;
  switch (intervalo) {
    case 'SEMANAL':
      return addDias(inicio, 7 * k);
    case 'QUINZENAL':
      return addDias(inicio, 15 * k);
    case 'MENSAL':
      return addMeses(inicio, k);
    case 'ANUAL':
      return addMeses(inicio, 12 * k);
  }
}
