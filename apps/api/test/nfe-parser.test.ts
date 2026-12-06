import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

import { ValidationError } from '../src/lib/errors.js';
import { custoDoItem, LIMITE_XML_BYTES, parseNfe } from '../src/modules/estoque/nfe/nfe.parser.js';
import { CNPJ_EMITENTE, DUPLICATAS_NOTA_5, EAN_FILTRO, ITENS_NOTA_5, montarNfe } from './fixtures/nfe/montar-nfe.js';

const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures', 'nfe');
const lerFixture = (nome: string) => readFileSync(path.join(dir, nome));
const recusa = (xml: string | Buffer) => {
  try {
    parseNfe(typeof xml === 'string' ? Buffer.from(xml, 'utf8') : xml);
  } catch (e) {
    expect(e).toBeInstanceOf(ValidationError);
    return (e as Error).message;
  }
  throw new Error('deveria ter recusado o XML');
};

describe('SEGURANÇA — XXE e DOCTYPE (D-W24-2)', () => {
  it('entidade externa de ARQUIVO LOCAL: recusa com ValidationError, sem ler o arquivo', () => {
    const msg = recusa(lerFixture('xxe-arquivo-local.xml'));
    expect(msg).toMatch(/DOCTYPE/i);
    expect(msg).not.toMatch(/root:|nobody|daemon/);
  });

  it('entidade externa de URL: recusa e NÃO faz nenhuma requisição', async () => {
    let acessos = 0;
    const srv = createServer((_req, res) => {
      acessos += 1;
      res.end('x');
    });
    await new Promise<void>((ok) => srv.listen(0, '127.0.0.1', ok));
    const porta = (srv.address() as { port: number }).port;
    try {
      const xml = montarNfe({
        itens: [ITENS_NOTA_5[0]],
        cabecalho: `<!DOCTYPE NFe [<!ENTITY xxe SYSTEM "http://127.0.0.1:${porta}/xxe">]>`,
        xNomeEmit: '&xxe;',
      });
      expect(recusa(xml)).toMatch(/DOCTYPE/i);
      await new Promise((r) => setTimeout(r, 150));
      expect(acessos).toBe(0);
    } finally {
      srv.close();
    }
  });

  it('a fixture com URL externa também é recusada', () => {
    expect(recusa(lerFixture('xxe-url-externa.xml'))).toMatch(/DOCTYPE/i);
  });

  it('DOCTYPE em qualquer caixa, ENTITY solta e bomba de entidades são recusados', () => {
    const ok = montarNfe({ itens: [ITENS_NOTA_5[0]] });
    expect(recusa(ok.replace('?>', '?><!doctype NFe>'))).toMatch(/DOCTYPE/i);
    expect(recusa(ok.replace('?>', '?><!DocType NFe [<!ENTITY a "aaaa"><!ENTITY b "&a;&a;&a;&a;">]>'))).toMatch(/DOCTYPE/i);
    expect(recusa(ok.replace('<ide>', '<!ENTITY x "y"><ide>'))).toMatch(/entidade|DOCTYPE/i);
  });

  it('não expande as entidades predefinidas de forma insegura: &amp; vira &, mas sem entidade customizada', () => {
    const xml = montarNfe({ itens: [{ ...ITENS_NOTA_5[0], xProd: 'Filtro &amp; cia &#233; &lt;A&gt;' }] });
    expect(parseNfe(Buffer.from(xml)).itens[0].xProd).toBe('Filtro & cia é <A>');
  });

  it('arquivo acima de 2 MB é recusado já no parser', () => {
    expect(LIMITE_XML_BYTES).toBe(2 * 1024 * 1024);
    expect(recusa(Buffer.alloc(LIMITE_XML_BYTES + 1, 32))).toMatch(/2 MB/);
  });
});

describe('formato (D-W24-2/3)', () => {
  it('nfeProc: lê cabeçalho, emitente, destinatário e chave com DV válido', () => {
    const n = parseNfe(lerFixture('nota-5-itens.xml'));
    expect(n.chave).toHaveLength(44);
    expect(n.numero).toBe('1234');
    expect(n.serie).toBe('1');
    expect(n.emissao).toBe('2026-12-05');
    expect(n.emitente.documento).toBe(CNPJ_EMITENTE);
    expect(n.emitente.nome).toBe('Auto Pecas Modelo Ltda');
    expect(n.emitente.telefone).toBe('1133334444');
    expect(n.destinatario.documento).toHaveLength(14);
    expect(n.valorNF.toString()).toBe('779.28');
  });

  it('NFe puro (sem protocolo) e sem cobr (duplicatas vazias)', () => {
    expect(parseNfe(lerFixture('nfe-sem-protocolo.xml')).itens).toHaveLength(5);
    expect(parseNfe(lerFixture('sem-cobranca.xml')).duplicatas).toEqual([]);
  });

  it('5 itens com EAN, "SEM GTIN" => null e unidades', () => {
    const { itens } = parseNfe(lerFixture('nota-5-itens.xml'));
    expect(itens.map((i) => i.cProd)).toEqual(['FL-001', 'PF-100', 'OL-5W30', 'PL-024', 'AD-RAD']);
    expect(itens[0].ean).toBe(EAN_FILTRO);
    expect(itens[1].ean).toBeNull();
    expect(itens[2].unidade).toBe('LT');
    expect(itens[0].ncm).toBe('87089990');
  });

  it('3 duplicatas como Decimal exato', () => {
    const { duplicatas } = parseNfe(lerFixture('nota-5-itens.xml'));
    expect(duplicatas.map((d) => [d.numero, d.vencimento, d.valor.toString()])).toEqual(
      DUPLICATAS_NOTA_5.map((d) => [d.nDup, d.dVenc, d.vDup]),
    );
  });

  it.each([
    ['chave-dv-errado.xml', /dígito verificador/i],
    ['modelo-65.xml', /modelo 55/i],
    ['layout-3-10.xml', /4\.00/],
    ['malformado.xml', /XML/i],
  ])('%s → ValidationError', (arq, re) => {
    expect(recusa(lerFixture(arq))).toMatch(re);
  });

  it('sem namespace da NF-e, sem itens, UTF-16 e lixo → recusa', () => {
    expect(recusa(montarNfe({ itens: [ITENS_NOTA_5[0]], namespace: null, protocolo: false }))).toMatch(/namespace/i);
    expect(recusa(montarNfe({ itens: [] }))).toMatch(/itens/i);
    expect(recusa(Buffer.from([0xff, 0xfe, 0x3c, 0x00]))).toMatch(/UTF-8|codificação/i);
    expect(recusa('isto não é xml')).toMatch(/XML/i);
    expect(recusa('')).toMatch(/vazio|XML/i);
  });

  it('número fora do padrão (notação científica, vírgula, NaN) → recusa; nada de float', () => {
    const base = montarNfe({ itens: [ITENS_NOTA_5[0]] });
    for (const ruim of ['1e3', '1,5', 'NaN', '-4', '0']) {
      expect(() => parseNfe(Buffer.from(base.replace('<qCom>10.0000</qCom>', `<qCom>${ruim}</qCom>`)))).toThrow(ValidationError);
    }
    const grande = montarNfe({ itens: [{ ...ITENS_NOTA_5[0], vUnCom: '0.1000', vProd: '0.30', qCom: '3.0000' }] });
    expect(parseNfe(Buffer.from(grande)).itens[0].vProd.plus(0.1).toString()).toBe('0.4');
  });
});

describe('custo unitário de aquisição (D-W24-7) — contas à mão', () => {
  const itens = parseNfe(lerFixture('nota-5-itens.xml')).itens;
  const c = (i: number, desc: boolean) => {
    const r = custoDoItem(itens[i], desc);
    return [r.total.toString(), r.unitario.toString()];
  };

  it('sem considerar desconto (padrão): (vProd+frete+seg+outro+IPI+ST)/qCom, 4 casas', () => {
    expect(c(0, false)).toEqual(['215', '21.5']); // 200+10+5 / 10
    expect(c(1, false)).toEqual(['240.4', '60.1']); // 220+11+9,40 / 4 (desconto de 20 ignorado)
    expect(c(2, false)).toEqual(['208', '34.6667']); // 200+8 / 6 = 34,666666…
    expect(c(3, false)).toEqual(['96', '48']); // 90+4,50+1,50 / 2
    expect(c(4, false)).toEqual(['39.88', '13.2933']); // 37,50+1,88+0,50 / 3 = 13,29333…
  });

  it('considerando o desconto: abate o vDesc do item', () => {
    expect(c(1, true)).toEqual(['220.4', '55.1']); // 240,40 − 20 / 4
    expect(c(0, true)).toEqual(['215', '21.5']); // item sem desconto não muda
  });

  it('soma dos itens (sem desconto) = 799,28; com desconto = 779,28 = vNF', () => {
    const soma = (d: boolean) => itens.reduce((a, i) => a.plus(custoDoItem(i, d).total), custoDoItem(itens[0], d).total.minus(custoDoItem(itens[0], d).total));
    expect(soma(false).toString()).toBe('799.28');
    expect(soma(true).toString()).toBe('779.28');
  });
});
