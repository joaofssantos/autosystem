// Fixtures SINTÉTICAS de NF-e de compra (modelo 55, layout 4.00): CNPJ, chaves, nomes e produtos INVENTADOS,
// com dígito verificador válido onde a regra exige. Nunca usar nota real. `npx tsx test/fixtures/nfe/gerar.ts`
// regrava os .xml desta pasta.

export function dvCnpj(base12: string): string {
  const calc = (s: string) => {
    const pesos = s.length === 12 ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2] : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
    const soma = [...s].reduce((a, d, i) => a + Number(d) * pesos[i], 0);
    const r = soma % 11;
    return r < 2 ? 0 : 11 - r;
  };
  const d1 = calc(base12);
  return `${d1}${calc(base12 + d1)}`;
}
export const cnpj = (base12: string) => base12 + dvCnpj(base12);

/** DV da chave de acesso (módulo 11, pesos 2..9 da direita para a esquerda). */
export function dvChave(base43: string): string {
  let peso = 2;
  let soma = 0;
  for (let i = base43.length - 1; i >= 0; i--) {
    soma += Number(base43[i]) * peso;
    peso = peso === 9 ? 2 : peso + 1;
  }
  const r = soma % 11;
  return String(r < 2 ? 0 : 11 - r);
}

export function dvGtin13(base12: string): string {
  const soma = [...base12].reduce((a, d, i) => a + Number(d) * (i % 2 === 0 ? 1 : 3), 0);
  return String((10 - (soma % 10)) % 10);
}
export const gtin13 = (base12: string) => base12 + dvGtin13(base12);

// Personagens inventados.
export const CNPJ_EMITENTE = cnpj('112223330001'); // Auto Peças Modelo
export const CNPJ_DESTINATARIO = cnpj('457231740001'); // Oficina de teste
export const CNPJ_OUTRO = cnpj('998877660001');
export const EAN_FILTRO = gtin13('789000000011');
export const EAN_PALHETA = gtin13('789000000028');

export interface ItemNfe {
  cProd: string;
  cEAN?: string;
  xProd: string;
  NCM?: string;
  uCom?: string;
  qCom: string;
  vUnCom: string;
  vProd: string;
  vFrete?: string;
  vSeg?: string;
  vDesc?: string;
  vOutro?: string;
  vIPI?: string;
  vICMSST?: string;
}

export interface OpcoesNfe {
  numero?: string;
  serie?: string;
  modelo?: string;
  versao?: string;
  emissao?: string; // AAAA-MM-DDThh:mm:ss-03:00
  cnpjEmitente?: string;
  cnpjDest?: string | null;
  xNomeEmit?: string;
  itens: ItemNfe[];
  duplicatas?: Array<{ nDup: string; dVenc: string; vDup: string }>;
  vNF?: string;
  protocolo?: boolean; // nfeProc ao redor
  dvErrado?: boolean;
  chave?: string;
  namespace?: string | null;
  cabecalho?: string; // prólogo extra (ex.: DOCTYPE)
  corpoEmit?: string;
}

const NS = 'http://www.portalfiscal.inf.br/nfe';

export function montarChave(o: { cnpjEmitente: string; modelo?: string; serie?: string; numero?: string; aamm?: string; dvErrado?: boolean }) {
  const base43 =
    '35' + (o.aamm ?? '2612') + o.cnpjEmitente + (o.modelo ?? '55').padStart(2, '0') + (o.serie ?? '1').padStart(3, '0') + (o.numero ?? '1234').padStart(9, '0') + '1' + '12345678';
  const dv = dvChave(base43);
  return base43 + (o.dvErrado ? String((Number(dv) + 1) % 10) : dv);
}

const tag = (n: string, v: string | undefined) => (v === undefined ? '' : `<${n}>${v}</${n}>`);

export function montarNfe(o: OpcoesNfe): string {
  const emit = o.cnpjEmitente ?? CNPJ_EMITENTE;
  const chave =
    o.chave ?? montarChave({ cnpjEmitente: emit, modelo: o.modelo, serie: o.serie, numero: o.numero, dvErrado: o.dvErrado });
  const itens = o.itens;
  const soma = (campo: keyof ItemNfe) => itens.reduce((a, i) => a + Math.round(Number(i[campo] ?? 0) * 100), 0) / 100;
  const vProd = soma('vProd');
  const vFrete = soma('vFrete');
  const vSeg = soma('vSeg');
  const vOutro = soma('vOutro');
  const vDesc = soma('vDesc');
  const vIPI = soma('vIPI');
  const vST = soma('vICMSST');
  const vNF = o.vNF ?? (vProd + vFrete + vSeg + vOutro + vIPI + vST - vDesc).toFixed(2);
  const dets = itens
    .map(
      (i, n) => `<det nItem="${n + 1}"><prod>${tag('cProd', i.cProd)}${tag('cEAN', i.cEAN ?? 'SEM GTIN')}${tag('xProd', i.xProd)}${tag('NCM', i.NCM ?? '87089990')}<CFOP>5102</CFOP>${tag('uCom', i.uCom ?? 'UN')}${tag('qCom', i.qCom)}${tag('vUnCom', i.vUnCom)}${tag('vProd', i.vProd)}${tag('cEANTrib', i.cEAN ?? 'SEM GTIN')}${tag('uTrib', i.uCom ?? 'UN')}${tag('qTrib', i.qCom)}${tag('vUnTrib', i.vUnCom)}${tag('vFrete', i.vFrete)}${tag('vSeg', i.vSeg)}${tag('vDesc', i.vDesc)}${tag('vOutro', i.vOutro)}<indTot>1</indTot></prod><imposto>${
        i.vICMSST ? `<ICMS><ICMS70><orig>0</orig><CST>70</CST><vICMSST>${i.vICMSST}</vICMSST></ICMS70></ICMS>` : '<ICMS><ICMS00><orig>0</orig><CST>00</CST><vICMS>0.00</vICMS></ICMS00></ICMS>'
      }${i.vIPI ? `<IPI><cEnq>999</cEnq><IPITrib><CST>50</CST><vIPI>${i.vIPI}</vIPI></IPITrib></IPI>` : ''}</imposto></det>`,
    )
    .join('');
  const cobr = o.duplicatas
    ? `<cobr><fat><nFat>${o.numero ?? '1234'}</nFat><vOrig>${vNF}</vOrig><vLiq>${vNF}</vLiq></fat>${o.duplicatas
        .map((d) => `<dup><nDup>${d.nDup}</nDup><dVenc>${d.dVenc}</dVenc><vDup>${d.vDup}</vDup></dup>`)
        .join('')}</cobr>`
    : '';
  const dest =
    o.cnpjDest === null
      ? ''
      : `<dest><CNPJ>${o.cnpjDest ?? CNPJ_DESTINATARIO}</CNPJ><xNome>Oficina de Teste Ltda</xNome></dest>`;
  const ns = o.namespace === null ? '' : ` xmlns="${o.namespace ?? NS}"`;
  const nfe = `<NFe${ns}><infNFe Id="NFe${chave}" versao="${o.versao ?? '4.00'}"><ide><cUF>35</cUF><natOp>Compra para comercializacao</natOp><mod>${o.modelo ?? '55'}</mod><serie>${o.serie ?? '1'}</serie><nNF>${o.numero ?? '1234'}</nNF><dhEmi>${o.emissao ?? '2026-12-05T10:30:00-03:00'}</dhEmi><tpNF>0</tpNF></ide><emit><CNPJ>${emit}</CNPJ><xNome>${o.xNomeEmit ?? 'Auto Pecas Modelo Ltda'}</xNome>${o.corpoEmit ?? '<enderEmit><xLgr>Rua Ficticia</xLgr><fone>1133334444</fone></enderEmit>'}</emit>${dest}${dets}<total><ICMSTot><vBC>0.00</vBC><vICMS>0.00</vICMS><vST>${vST.toFixed(2)}</vST><vProd>${vProd.toFixed(2)}</vProd><vFrete>${vFrete.toFixed(2)}</vFrete><vSeg>${vSeg.toFixed(2)}</vSeg><vDesc>${vDesc.toFixed(2)}</vDesc><vIPI>${vIPI.toFixed(2)}</vIPI><vOutro>${vOutro.toFixed(2)}</vOutro><vNF>${vNF}</vNF></ICMSTot></total>${cobr}</infNFe></NFe>`;
  const corpo = o.protocolo === false ? nfe : `<nfeProc xmlns="${NS}" versao="4.00">${nfe}<protNFe versao="4.00"><infProt><tpAmb>1</tpAmb><chNFe>${chave}</chNFe><cStat>100</cStat></infProt></protNFe></nfeProc>`;
  return `<?xml version="1.0" encoding="UTF-8"?>${o.cabecalho ?? ''}${corpo}`;
}

/** A nota do aceite: 5 itens (EAN que casa, cProd mapeado, nome igual, item novo, "SEM GTIN"), 3 duplicatas, frete, IPI, ST e desconto. */
export const ITENS_NOTA_5: ItemNfe[] = [
  { cProd: 'FL-001', cEAN: EAN_FILTRO, xProd: 'Filtro de oleo Modelo A', qCom: '10.0000', vUnCom: '20.0000', vProd: '200.00', vFrete: '10.00', vIPI: '5.00' },
  { cProd: 'PF-100', xProd: 'Pastilha de freio dianteira', qCom: '4.0000', vUnCom: '55.0000', vProd: '220.00', vFrete: '11.00', vICMSST: '9.40', vDesc: '20.00' },
  { cProd: 'OL-5W30', xProd: 'Oleo   5W30 Sintetico 1L', uCom: 'LT', qCom: '6.0000', vUnCom: '33.3333', vProd: '200.00', vFrete: '8.00' },
  { cProd: 'PL-024', cEAN: EAN_PALHETA, xProd: 'Palheta limpador 24 pol', qCom: '2.0000', vUnCom: '45.0000', vProd: '90.00', vFrete: '4.50', vOutro: '1.50' },
  { cProd: 'AD-RAD', xProd: 'Aditivo radiador 1L', uCom: 'LT', qCom: '3.0000', vUnCom: '12.5000', vProd: '37.50', vFrete: '1.88', vSeg: '0.50' },
];
export const DUPLICATAS_NOTA_5 = [
  { nDup: '001', dVenc: '2026-12-20', vDup: '259.76' },
  { nDup: '002', dVenc: '2027-01-19', vDup: '259.76' },
  { nDup: '003', dVenc: '2027-02-18', vDup: '259.76' },
];
