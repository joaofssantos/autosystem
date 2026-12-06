import { describe, expect, it } from 'vitest';

import { montarMensagemCobranca, podeCobrarEm } from '../src/modules/financeiro/cobranca.regras.js';

describe('montarMensagemCobranca (D-W16-1)', () => {
  it('substitui todos os placeholders (valor em BRL, vencimento dd/mm/aaaa)', () => {
    const msg = montarMensagemCobranca('Oi {nome}: {parcelas} parcela(s), {valor}, desde {vencimento} — {origem}', {
      nome: 'Ana',
      valor: '1234.5',
      vencimento: '2026-11-03',
      parcelas: 2,
      origem: ['OS-1', 'VD-9'],
    });
    expect(msg).toBe('Oi Ana: 2 parcela(s), R$ 1.234,50, desde 03/11/2026 — OS-1, VD-9');
  });
});

describe('podeCobrarEm (D-W16-3)', () => {
  it('sem cobrança anterior pode', () => expect(podeCobrarEm(null, '2026-12-10', 7)).toEqual({ pode: true }));
  it('dentro do intervalo não pode e informa o dia', () =>
    expect(podeCobrarEm('2026-12-04', '2026-12-10', 7)).toEqual({ pode: false, enviadaEm: '2026-12-04' }));
  it('no dia exato do intervalo pode', () => expect(podeCobrarEm('2026-12-03', '2026-12-10', 7)).toEqual({ pode: true }));
});
