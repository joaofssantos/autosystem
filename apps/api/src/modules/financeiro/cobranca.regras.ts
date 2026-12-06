import { brl, dec } from './financeiro.money.js';

// Regras puras da cobrança de inadimplentes (W1-6): sem banco e sem relógio ("hoje" entra por parâmetro).

const dmy = (dia: string) => dia.split('-').reverse().join('/');

export const dataSP = (instante: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(instante);

export const addDiasStr = (dia: string, dias: number) => {
  const d = new Date(`${dia}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
};

export type DadosMensagemCobranca = {
  nome: string;
  valor: string | number;
  /** AAAA-MM-DD do vencimento mais antigo. */
  vencimento: string;
  parcelas: number;
  origem: string[];
};

/** Substitui {nome} {valor} {vencimento} {parcelas} {origem}. */
export function montarMensagemCobranca(modelo: string, d: DadosMensagemCobranca): string {
  return modelo
    .split('{nome}').join(d.nome)
    .split('{valor}').join(brl(dec(d.valor)))
    .split('{vencimento}').join(dmy(d.vencimento))
    .split('{parcelas}').join(String(d.parcelas))
    .split('{origem}').join(d.origem.join(', '));
}

/** Antispam: nova cobrança só `diasEntre` dias (de calendário) depois da última. */
export function podeCobrarEm(
  ultimaCobrancaDia: string | null,
  hoje: string,
  diasEntre: number,
): { pode: true } | { pode: false; enviadaEm: string } {
  if (ultimaCobrancaDia === null || addDiasStr(ultimaCobrancaDia, diasEntre) <= hoje) return { pode: true };
  return { pode: false, enviadaEm: ultimaCobrancaDia };
}

export const formatarDiaCobranca = dmy;
