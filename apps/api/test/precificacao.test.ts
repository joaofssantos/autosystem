import { describe, expect, it } from 'vitest';
import { calcularMargens, calcularPrecoVenda } from '@oficina/shared';

// W1-12 — função pura de precificação (j-20261205-id, D-W112-1/2/6).

describe('calcularPrecoVenda', () => {
  it.each([
    [60, 40, 'MARGEM', 100],
    [60, 40, 'MARKUP', 84],
    [100, 40, 'MARGEM', 166.67],
    [60, 0, 'MARGEM', 60],
    [60, 0, 'MARKUP', 60],
    [1, 99.99, 'MARGEM', 10000],
    [0, 40, 'MARGEM', 0],
    [0, 40, 'MARKUP', 0],
    [10, 1000, 'MARKUP', 110],
    // meio centavo sobe, sem erro de ponto flutuante
    [1.005, 0, 'MARGEM', 1.01],
    [2.675, 0, 'MARKUP', 2.68],
    [0.5, 1, 'MARKUP', 0.51],
  ] as const)('custo %s, lucro %s%% em %s → %s', (custo, lucro, metodo, pv) => {
    expect(calcularPrecoVenda(custo, lucro, metodo)).toBe(pv);
  });

  it.each([100, 150])('MARGEM com lucro de %s%% é erro', (lucro) => {
    expect(() => calcularPrecoVenda(60, lucro, 'MARGEM')).toThrow(/menor que 100/);
  });
});

describe('calcularMargens', () => {
  it('margem sobre o preço e markup sobre o custo', () => {
    expect(calcularMargens(60, 100)).toEqual({ margem: 40, markup: 66.67 });
    expect(calcularMargens(60, 84)).toEqual({ margem: 28.57, markup: 40 });
  });
  it('venda abaixo do custo dá valores negativos', () => {
    expect(calcularMargens(100, 80)).toEqual({ margem: -25, markup: -20 });
  });
  it('custo 0 não tem margem nem markup; preço 0 não tem margem', () => {
    expect(calcularMargens(0, 10)).toEqual({ margem: null, markup: null });
    expect(calcularMargens(10, 0)).toEqual({ margem: null, markup: -100 });
  });
});
