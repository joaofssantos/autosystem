import { describe, expect, it } from 'vitest';
import { Prisma } from '@prisma/client';

import { dividirComRestoNaUltima, vencimentoDaOcorrencia } from '../src/modules/financeiro/pagar.datas.js';

describe('divisão com o resto de centavos na última parcela', () => {
  it('R$ 100 em 3× → 33,33 / 33,33 / 33,34', () => {
    expect(dividirComRestoNaUltima(new Prisma.Decimal(100), 3).map((d) => d.toFixed(2))).toEqual(['33.33', '33.33', '33.34']);
  });
});

describe('vencimento da n-ésima ocorrência (n começa em 1)', () => {
  it('mensal mantém o dia, ajustando ao fim de mês sem acumular o ajuste', () => {
    expect([1, 2, 3, 4].map((n) => vencimentoDaOcorrencia('2027-01-31', 'MENSAL', n))).toEqual([
      '2027-01-31',
      '2027-02-28',
      '2027-03-31',
      '2027-04-30',
    ]);
  });
  it('semanal, quinzenal (15 dias) e anual', () => {
    expect(vencimentoDaOcorrencia('2027-01-01', 'SEMANAL', 3)).toBe('2027-01-15');
    expect(vencimentoDaOcorrencia('2027-01-01', 'QUINZENAL', 3)).toBe('2027-01-31');
    expect(vencimentoDaOcorrencia('2028-02-29', 'ANUAL', 2)).toBe('2029-02-28');
  });
});
