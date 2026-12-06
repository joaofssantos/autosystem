import { describe, expect, it } from 'vitest';

import { addMeses, dataSP, montarMensagemPreventiva } from '../src/modules/preventiva/preventiva.regras.js';

describe('regras puras da preventiva (W1-10)', () => {
  it('dataSP usa o calendário de São Paulo (virada do dia)', () => {
    expect(dataSP(new Date('2026-07-03T03:00:00Z'))).toBe('2026-07-03'); // 00:00 em SP
    expect(dataSP(new Date('2026-07-03T02:59:00Z'))).toBe('2026-07-02'); // 23:59 em SP
  });

  it('addMeses soma meses de calendário e limita ao último dia do mês', () => {
    expect(addMeses('2026-01-10', 6)).toBe('2026-07-10');
    expect(addMeses('2026-01-31', 1)).toBe('2026-02-28');
    expect(addMeses('2024-01-31', 1)).toBe('2024-02-29');
    expect(addMeses('2026-11-15', 3)).toBe('2027-02-15');
    expect(addMeses('2026-03-31', 120)).toBe('2036-03-31');
  });

  it('monta a mensagem com os placeholders {nome} {veiculo} {servico} {data}', () => {
    const msg = montarMensagemPreventiva('Oi {nome}, {servico} do {veiculo} vence {data}.', {
      nome: 'Ana',
      veiculo: 'Fiat Uno ABC1D23',
      servico: 'Troca de óleo',
      dataPrevista: '2026-07-10',
      kmPrevisto: null,
    });
    expect(msg).toBe('Oi Ana, Troca de óleo do Fiat Uno ABC1D23 vence 10/07/2026.');
    expect(
      montarMensagemPreventiva('{data}', { nome: 'a', veiculo: 'b', servico: 'c', dataPrevista: null, kmPrevisto: 60000 }),
    ).toBe('60.000 km');
  });
});
