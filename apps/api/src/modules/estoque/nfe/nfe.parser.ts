import { Prisma } from '@prisma/client';
import { XMLParser, XMLValidator } from 'fast-xml-parser';

import { ValidationError } from '../../../lib/errors.js';

/**
 * W2-4 — leitura SEGURA do XML da NF-e de compra (modelo 55, layout 4.00). Só lemos o que o fornecedor emitiu.
 *
 * Segurança (D-W24-2):
 *  - DOCTYPE e declaração de entidade são recusados ANTES de qualquer parse (XXE, "billion laughs"): o parser nunca
 *    vê uma entidade customizada, e nunca abre arquivo nem faz requisição de rede;
 *  - `processEntities: false`: o parser não expande nada; só as 5 entidades predefinidas e as numéricas são
 *    decodificadas aqui, por tabela fixa;
 *  - limite de 2 MB também aqui (a rota tem o próprio limite).
 * Números lidos como Decimal a partir do texto (nada de float).
 */

export const LIMITE_XML_BYTES = 2 * 1024 * 1024;
const NAMESPACE_NFE = 'http://www.portalfiscal.inf.br/nfe';
const MAX_ITENS = 990;

const Decimal = Prisma.Decimal;
type Decimal = Prisma.Decimal;
const ZERO = new Decimal(0);

export interface ItemNfe {
  nItem: number;
  cProd: string;
  /** Só dígitos (8–14) ou null ("SEM GTIN", vazio ou fora do padrão). */
  ean: string | null;
  /** Dígito verificador do GTIN confere. */
  eanValido: boolean;
  xProd: string;
  ncm: string | null;
  unidade: string;
  qCom: Decimal;
  vUnCom: Decimal;
  vProd: Decimal;
  vFrete: Decimal;
  vSeg: Decimal;
  vDesc: Decimal;
  vOutro: Decimal;
  vIPI: Decimal;
  vICMSST: Decimal;
}

export interface DuplicataNfe {
  numero: string;
  /** AAAA-MM-DD */
  vencimento: string;
  valor: Decimal;
}

export interface NotaNfe {
  chave: string;
  numero: string;
  serie: string;
  /** AAAA-MM-DD (data de emissão como escrita na nota) */
  emissao: string;
  emitente: { documento: string; nome: string; telefone: string | null; email: string | null };
  destinatario: { documento: string | null };
  itens: ItemNfe[];
  duplicatas: DuplicataNfe[];
  valorNF: Decimal;
}

// ---------- decodificação ----------

export function decodificar(bytes: Buffer): string {
  if (bytes.length === 0) throw new ValidationError('Arquivo vazio');
  if (bytes.length > LIMITE_XML_BYTES) throw new ValidationError('O arquivo passa de 2 MB');
  if ((bytes[0] === 0xff && bytes[1] === 0xfe) || (bytes[0] === 0xfe && bytes[1] === 0xff)) {
    throw new ValidationError('Codificação não suportada: use um XML em UTF-8');
  }
  const inicio = bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf ? 3 : 0;
  const cabeca = bytes.subarray(inicio, inicio + 200).toString('latin1');
  const declarada = /^\s*<\?xml[^>]*encoding\s*=\s*["']([^"']+)["']/i.exec(cabeca)?.[1]?.toLowerCase();
  try {
    if (declarada && ['iso-8859-1', 'latin1', 'windows-1252'].includes(declarada)) {
      return new TextDecoder('windows-1252').decode(bytes.subarray(inicio));
    }
    if (declarada && declarada !== 'utf-8' && declarada !== 'utf8') {
      throw new ValidationError('Codificação não suportada: use um XML em UTF-8');
    }
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(inicio));
  } catch (e) {
    if (e instanceof ValidationError) throw e;
    throw new ValidationError('O arquivo não está em UTF-8 válido');
  }
}

const ENTIDADES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
/** Só as 5 predefinidas e as numéricas; nada que dependa de declaração. */
function decodificarEntidades(s: string): string {
  return s.replace(/&(#x[0-9a-fA-F]{1,6}|#\d{1,7}|amp|lt|gt|quot|apos);/g, (_m, ref: string) => {
    if (ref[0] !== '#') return ENTIDADES[ref] ?? '';
    const cod = ref[1] === 'x' ? parseInt(ref.slice(2), 16) : parseInt(ref.slice(1), 10);
    return cod > 0 && cod <= 0x10ffff && !(cod >= 0xd800 && cod <= 0xdfff) ? String.fromCodePoint(cod) : '';
  });
}

const PARSER = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  parseTagValue: false,
  parseAttributeValue: false,
  removeNSPrefix: true,
  processEntities: false,
  trimValues: true,
  isArray: (nome) => nome === 'det' || nome === 'dup',
});

/** Sem removeNSPrefix: preserva os atributos xmlns para conferir o namespace. */
const PARSER_NS = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  parseTagValue: false,
  parseAttributeValue: false,
  processEntities: false,
});

// ---------- leitura tipada ----------

type No = Record<string, unknown>;
const ehNo = (v: unknown): v is No => v !== null && typeof v === 'object' && !Array.isArray(v);

function texto(v: unknown): string | null {
  if (Array.isArray(v)) throw new ValidationError('NF-e inválida: campo repetido onde só cabe um valor (ex.: vFrete duplicado no item)');
  const bruto = ehNo(v) ? v['#text'] : v;
  if (typeof bruto !== 'string' && typeof bruto !== 'number') return null;
  const t = decodificarEntidades(String(bruto)).trim();
  return t === '' ? null : t;
}

function obrigatorio(v: unknown, rotulo: string): string {
  const t = texto(v);
  if (t === null) throw new ValidationError(`NF-e inválida: falta ${rotulo}`);
  return t;
}

function decimal(v: unknown, rotulo: string, opcoes: { obrigatorio?: boolean; positivo?: boolean } = {}): Decimal {
  const t = texto(v);
  if (t === null) {
    if (opcoes.obrigatorio) throw new ValidationError(`NF-e inválida: falta ${rotulo}`);
    return ZERO;
  }
  if (!/^\d{1,15}(\.\d{1,10})?$/.test(t)) throw new ValidationError(`NF-e inválida: valor numérico inválido em ${rotulo}`);
  const d = new Decimal(t);
  if (opcoes.positivo && !d.gt(0)) throw new ValidationError(`NF-e inválida: ${rotulo} precisa ser maior que zero`);
  return d;
}

function dataIso(v: unknown, rotulo: string): string {
  const t = obrigatorio(v, rotulo).slice(0, 10);
  const d = new Date(`${t}T00:00:00.000Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(t) || Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== t) {
    throw new ValidationError(`NF-e inválida: data inválida em ${rotulo}`);
  }
  return t;
}

const soDigitos = (s: string) => s.replace(/\D/g, '');

/** DV da chave de acesso: módulo 11, pesos 2..9 da direita para a esquerda. */
export function dvDaChave(base43: string): number {
  let peso = 2;
  let soma = 0;
  for (let i = base43.length - 1; i >= 0; i--) {
    soma += Number(base43[i]) * peso;
    peso = peso === 9 ? 2 : peso + 1;
  }
  const r = soma % 11;
  return r < 2 ? 0 : 11 - r;
}

/** GTIN-8/12/13/14: dígito verificador módulo 10. */
export function gtinValido(codigo: string): boolean {
  if (!/^\d+$/.test(codigo) || ![8, 12, 13, 14].includes(codigo.length)) return false;
  const corpo = codigo.slice(0, -1);
  let soma = 0;
  for (let i = 0; i < corpo.length; i++) soma += Number(corpo[corpo.length - 1 - i]) * (i % 2 === 0 ? 3 : 1);
  return (10 - (soma % 10)) % 10 === Number(codigo[codigo.length - 1]);
}

function eanDoItem(prod: No): string | null {
  for (const bruto of [texto(prod.cEAN), texto(prod.cEANTrib)]) {
    if (bruto && /^\d{8,14}$/.test(bruto)) return bruto;
  }
  return null;
}

// ---------- parse ----------

/** Remove os blocos CDATA em passada única (indexOf, linear): a regex lazy repetida era quadrática com "<![CDATA[" sem fechar. */
function semCdata(xml: string): string {
  let saida = '';
  let pos = 0;
  for (;;) {
    const ini = xml.indexOf('<![CDATA[', pos);
    if (ini < 0) return saida + xml.slice(pos);
    const fim = xml.indexOf(']]>', ini + 9);
    if (fim < 0) return saida + xml.slice(pos);
    saida += xml.slice(pos, ini);
    pos = fim + 3;
  }
}

export function parseNfe(bytes: Buffer): NotaNfe {
  const xml = decodificar(bytes);

  if (/<!\s*(DOCTYPE|ENTITY|ELEMENT|ATTLIST|NOTATION)/i.test(xml)) {
    throw new ValidationError('XML com DOCTYPE ou declaração de entidade não é aceito (por segurança)');
  }
  // Referência de entidade que não é predefinida nem numérica: sem declaração ela não existe → malformado.
  if (/&(?!(?:#x[0-9a-fA-F]{1,6}|#\d{1,7}|amp|lt|gt|quot|apos);)/.test(semCdata(xml))) {
    throw new ValidationError('XML malformado: referência de entidade não permitida');
  }
  const valido = XMLValidator.validate(xml);
  if (valido !== true) throw new ValidationError(`XML malformado: ${valido.err.msg} (linha ${valido.err.line})`);

  let doc: No;
  try {
    doc = PARSER.parse(xml) as No;
  } catch {
    throw new ValidationError('XML malformado');
  }

  const raiz = ehNo(doc.nfeProc) ? doc.nfeProc : doc;
  const nfe = raiz.NFe;
  if (!ehNo(nfe)) throw new ValidationError('O arquivo não é uma NF-e (esperado nfeProc ou NFe)');

  // Namespace conferido no XML PARSEADO (comentário/texto não conta): xmlns na raiz (nfeProc/NFe) ou no NFe interno.
  const comNamespace = (no: unknown) =>
    ehNo(no) && Object.entries(no).some(([k, v]) => /^@_xmlns(:[\w.-]+)?$/.test(k) && v === NAMESPACE_NFE);
  const docNs = PARSER_NS.parse(xml) as No;
  const chaveRaiz = Object.keys(docNs).find((k) => /^(?:[\w.-]+:)?(?:nfeProc|NFe)$/.test(k));
  const raizNs = chaveRaiz ? docNs[chaveRaiz] : undefined;
  const nfeInternoNs = ehNo(raizNs) ? Object.entries(raizNs).find(([k]) => /^(?:[\w.-]+:)?NFe$/.test(k))?.[1] : undefined;
  if (!comNamespace(raizNs) && !comNamespace(nfeInternoNs)) {
    throw new ValidationError(`NF-e inválida: namespace ${NAMESPACE_NFE} ausente`);
  }

  const inf = nfe.infNFe;
  if (!ehNo(inf)) throw new ValidationError('NF-e inválida: falta infNFe');
  if (texto(inf['@_versao']) !== '4.00') throw new ValidationError('Só aceitamos NF-e no layout 4.00');

  const id = texto(inf['@_Id']) ?? '';
  const chave = /^NFe(\d{44})$/.exec(id)?.[1];
  if (!chave) throw new ValidationError('NF-e inválida: chave de acesso (Id) ausente ou fora do padrão de 44 dígitos');
  if (dvDaChave(chave.slice(0, 43)) !== Number(chave[43])) {
    throw new ValidationError('NF-e inválida: dígito verificador da chave de acesso não confere');
  }

  const ide = ehNo(inf.ide) ? inf.ide : null;
  if (!ide) throw new ValidationError('NF-e inválida: falta ide');
  if (texto(ide.mod) !== '55') throw new ValidationError('Só aceitamos NF-e modelo 55 (a nota informada é de outro modelo)');

  const emit = ehNo(inf.emit) ? inf.emit : null;
  if (!emit) throw new ValidationError('NF-e inválida: falta emit');
  const docEmit = soDigitos(texto(emit.CNPJ) ?? texto(emit.CPF) ?? '');
  if (![11, 14].includes(docEmit.length)) throw new ValidationError('NF-e inválida: documento do emitente ausente ou inválido');
  const endEmit = ehNo(emit.enderEmit) ? emit.enderEmit : {};

  const dest = ehNo(inf.dest) ? inf.dest : {};
  const docDest = soDigitos(texto(dest.CNPJ) ?? texto(dest.CPF) ?? '');

  const dets = Array.isArray(inf.det) ? (inf.det as unknown[]) : [];
  if (dets.length === 0) throw new ValidationError('NF-e sem itens (det)');
  if (dets.length > MAX_ITENS) throw new ValidationError(`NF-e com itens demais (máximo ${MAX_ITENS})`);

  const itens: ItemNfe[] = dets.map((d, i) => {
    if (!ehNo(d) || !ehNo(d.prod)) throw new ValidationError(`NF-e inválida: item ${i + 1} sem prod`);
    const prod = d.prod;
    const imposto = ehNo(d.imposto) ? d.imposto : {};
    const ipi = ehNo(imposto.IPI) && ehNo(imposto.IPI.IPITrib) ? imposto.IPI.IPITrib : {};
    const icms = ehNo(imposto.ICMS) ? Object.values(imposto.ICMS).find(ehNo) : undefined;
    const ean = eanDoItem(prod);
    const rotulo = `item ${i + 1}`;
    return {
      nItem: Number(texto(d['@_nItem'])) || i + 1,
      cProd: obrigatorio(prod.cProd, `cProd do ${rotulo}`),
      ean,
      eanValido: ean !== null && gtinValido(ean),
      xProd: obrigatorio(prod.xProd, `xProd do ${rotulo}`),
      ncm: texto(prod.NCM),
      unidade: texto(prod.uCom) ?? 'UN',
      qCom: decimal(prod.qCom, `qCom do ${rotulo}`, { obrigatorio: true, positivo: true }),
      vUnCom: decimal(prod.vUnCom, `vUnCom do ${rotulo}`, { obrigatorio: true }),
      vProd: decimal(prod.vProd, `vProd do ${rotulo}`, { obrigatorio: true }),
      vFrete: decimal(prod.vFrete, `vFrete do ${rotulo}`),
      vSeg: decimal(prod.vSeg, `vSeg do ${rotulo}`),
      vDesc: decimal(prod.vDesc, `vDesc do ${rotulo}`),
      vOutro: decimal(prod.vOutro, `vOutro do ${rotulo}`),
      vIPI: decimal(ipi.vIPI, `vIPI do ${rotulo}`),
      vICMSST: decimal(icms?.vICMSST, `vICMSST do ${rotulo}`),
    };
  });

  const total = ehNo(inf.total) && ehNo(inf.total.ICMSTot) ? inf.total.ICMSTot : null;
  if (!total) throw new ValidationError('NF-e inválida: falta total/ICMSTot');

  const cobr = ehNo(inf.cobr) ? inf.cobr : {};
  const dups = Array.isArray(cobr.dup) ? (cobr.dup as unknown[]) : [];
  const duplicatas: DuplicataNfe[] = dups.map((d, i) => {
    if (!ehNo(d)) throw new ValidationError(`NF-e inválida: duplicata ${i + 1}`);
    return {
      numero: texto(d.nDup) ?? String(i + 1).padStart(3, '0'),
      vencimento: dataIso(d.dVenc, `dVenc da duplicata ${i + 1}`),
      valor: decimal(d.vDup, `vDup da duplicata ${i + 1}`, { obrigatorio: true, positivo: true }),
    };
  });

  return {
    chave,
    numero: obrigatorio(ide.nNF, 'nNF'),
    serie: texto(ide.serie) ?? '0',
    emissao: dataIso(ide.dhEmi ?? ide.dEmi, 'dhEmi'),
    emitente: {
      documento: docEmit,
      nome: obrigatorio(emit.xNome, 'xNome do emitente'),
      telefone: texto(endEmit.fone) ?? texto(emit.fone),
      email: texto(emit.email) ?? texto(endEmit.email),
    },
    destinatario: { documento: docDest.length > 0 ? docDest : null },
    itens,
    duplicatas,
    valorNF: decimal(total.vNF, 'vNF', { obrigatorio: true }),
  };
}

// ---------- custo (D-W24-7) ----------

/**
 * Custo cheio de entrada do item: (vProd + vFrete + vSeg + vOutro + IPI + ICMS-ST − vDesc*) ÷ qCom.
 * *O desconto só abate com o parâmetro "considerar desconto" (padrão desligado). `total` é exato (a soma dos itens
 * é a entrada da nota); `unitario` arredonda em 4 casas (meio para cima).
 */
export function custoDoItem(item: ItemNfe, considerarDesconto: boolean): { total: Decimal; unitario: Decimal } {
  let total = item.vProd.plus(item.vFrete).plus(item.vSeg).plus(item.vOutro).plus(item.vIPI).plus(item.vICMSST);
  if (considerarDesconto) total = total.minus(item.vDesc);
  return { total, unitario: total.div(item.qCom).toDecimalPlaces(4, Decimal.ROUND_HALF_UP) };
}
