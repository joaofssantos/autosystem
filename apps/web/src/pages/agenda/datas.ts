// Datas da agenda: tudo no fuso da oficina (São Paulo), independente do fuso do navegador.
const FUSO = 'America/Sao_Paulo';

export const diaSP = (d: Date | string = new Date()) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: FUSO }).format(new Date(d));
export const horaSP = (d: string) =>
  new Intl.DateTimeFormat('pt-BR', { timeZone: FUSO, hour: '2-digit', minute: '2-digit' }).format(new Date(d));

const utc = (dia: string) => new Date(`${dia}T00:00:00Z`);

export function addDias(dia: string, n: number): string {
  const d = utc(dia);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** Segunda-feira da semana do dia. */
export const inicioDaSemana = (dia: string) => addDias(dia, -((utc(dia).getUTCDay() + 6) % 7));

export const rotuloDia = (dia: string) =>
  new Intl.DateTimeFormat('pt-BR', { timeZone: 'UTC', weekday: 'short', day: '2-digit', month: '2-digit' }).format(utc(dia));
