// Regras puras da preventiva por validade (W1-10): sem banco, sem relógio (o "hoje" entra por parâmetro).

/** Dia de calendário (AAAA-MM-DD) de um instante no fuso America/Sao_Paulo — mesma regra da agenda. */
export function dataSP(instante: Date): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(instante);
}

/** Soma meses de calendário a um dia AAAA-MM-DD; se o dia não existir no mês de destino, usa o último dia. */
export function addMeses(dia: string, meses: number): string {
  const [a, m, d] = dia.split('-').map(Number) as [number, number, number];
  const total = a * 12 + (m - 1) + meses;
  const ano = Math.floor(total / 12);
  const mes = (total % 12) + 1;
  const ultimo = new Date(Date.UTC(ano, mes, 0)).getUTCDate();
  return `${String(ano).padStart(4, '0')}-${String(mes).padStart(2, '0')}-${String(Math.min(d, ultimo)).padStart(2, '0')}`;
}

export function addDiasStr(dia: string, dias: number): string {
  const d = new Date(`${dia}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}

const formatarDia = (dia: string) => dia.split('-').reverse().join('/');

export type DadosMensagemPreventiva = {
  nome: string;
  veiculo: string;
  servico: string;
  dataPrevista: string | null;
  kmPrevisto: number | null;
};

/** Substitui {nome} {veiculo} {servico} {data}; sem data prevista, {data} vira o km previsto. */
export function montarMensagemPreventiva(modelo: string, d: DadosMensagemPreventiva): string {
  const data = d.dataPrevista
    ? formatarDia(d.dataPrevista)
    : `${(d.kmPrevisto ?? 0).toLocaleString('pt-BR')} km`;
  return modelo
    .split('{nome}').join(d.nome)
    .split('{veiculo}').join(d.veiculo)
    .split('{servico}').join(d.servico)
    .split('{data}').join(data);
}

/** Vence quando a data prevista já passou ou o km do veículo já alcançou o previsto. */
export function venceu(p: { dataPrevista: string | null; kmPrevisto: number | null }, hoje: string, kmAtual: number): boolean {
  return (p.dataPrevista !== null && p.dataPrevista < hoje) || (p.kmPrevisto !== null && kmAtual >= p.kmPrevisto);
}

/** Hora de lembrar: data prevista − N dias ≤ hoje, ou km previsto − antecedência ≤ km do veículo. */
export function deveLembrar(
  p: { dataPrevista: string | null; kmPrevisto: number | null },
  hoje: string,
  kmAtual: number,
  diasAntecedencia: number,
  kmAntecedencia: number,
): boolean {
  return (
    (p.dataPrevista !== null && addDiasStr(p.dataPrevista, -diasAntecedencia) <= hoje) ||
    (p.kmPrevisto !== null && p.kmPrevisto - kmAntecedencia <= kmAtual)
  );
}
