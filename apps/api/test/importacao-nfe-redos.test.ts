import { describe, expect, it } from 'vitest';
import { ConfirmarImportacaoNfeSchema, TAMANHO_MAXIMO_XML_NFE } from '@oficina/shared';

import { parseNfe } from '../src/modules/estoque/nfe/nfe.parser.js';

// R3/B2 — ReDoS: nenhuma entrada do cliente pode custar mais que tempo linear.
const CHAVE = '3'.repeat(44);
const corpo = (xmlBase64: string) => ({ chave: CHAVE, xmlBase64, itens: [{ nItem: 1, acao: 'IGNORAR' }] });
const tempo = (fn: () => void) => {
  const t0 = performance.now();
  fn();
  return performance.now() - t0;
};

describe('R3/B2 — xmlBase64 sem backtracking', () => {
  it.each([' ', '\n', '\t', ' \n'])('200 mil espaços em branco + "!" é recusado em < 100 ms (%j)', (ws) => {
    const hostil = ws.repeat(100_000) + '!';
    let ok: boolean | undefined;
    const ms = tempo(() => {
      ok = ConfirmarImportacaoNfeSchema.safeParse(corpo(hostil)).success;
    });
    expect(ok).toBe(false);
    expect(ms).toBeLessThan(100);
  });

  it('só espaços (sem nenhum base64) é recusado', () => {
    expect(ConfirmarImportacaoNfeSchema.safeParse(corpo(' '.repeat(5000))).success).toBe(false);
  });

  it('base64 válido grande (perto do limite) continua aceito; com quebras de linha de 76 colunas também (arquivo menor)', () => {
    const bytes = Buffer.alloc(TAMANHO_MAXIMO_XML_NFE - 16, 0x41);
    const b64 = bytes.toString('base64');
    expect(ConfirmarImportacaoNfeSchema.safeParse(corpo(Buffer.alloc(100_000, 0x41).toString('base64').replace(/(.{76})/g, '$1\r\n'))).success).toBe(true);
    let ok: boolean | undefined;
    const ms = tempo(() => {
      ok = ConfirmarImportacaoNfeSchema.safeParse(corpo(b64)).success;
    });
    expect(ok).toBe(true);
    expect(ms).toBeLessThan(500);
  });

  it('base64 com "=" no meio ou caractere fora do alfabeto é recusado', () => {
    expect(ConfirmarImportacaoNfeSchema.safeParse(corpo('QUJD=REVG')).success).toBe(false);
    expect(ConfirmarImportacaoNfeSchema.safeParse(corpo('QUJD*REVG')).success).toBe(false);
    expect(ConfirmarImportacaoNfeSchema.safeParse(corpo('QUJDREVG')).success).toBe(true);
  });
});

describe('R3/B2 — varredura: o parser do XML também é linear', () => {
  it('muitos "<![CDATA[" sem fechar não custam tempo quadrático', () => {
    const xml = '<a>' + '<![CDATA['.repeat(200_000) + '</a>';
    const ms = tempo(() => {
      expect(() => parseNfe(Buffer.from(xml))).toThrow();
    });
    expect(ms).toBeLessThan(200);
  });
});
