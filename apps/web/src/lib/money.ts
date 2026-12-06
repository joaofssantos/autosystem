// Dinheiro chega da API como string decimal ("300.00"). Aqui só formatamos para exibição:
// nenhuma conta com float — totais exibidos vêm sempre do servidor.

const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });

export function formatBRL(value: string | number | null | undefined): string {
  if (value === null || value === undefined || value === '') return '—';
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) ? brl.format(n) : '—';
}

const brlCusto = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', minimumFractionDigits: 2, maximumFractionDigits: 4 });

/** Custo unitário: até 4 casas quando houver (33,3333), mínimo 2 (12,00). */
export function formatBRLCusto(value: string | number | null | undefined): string {
  if (value === null || value === undefined || value === '') return '—';
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) ? brlCusto.format(n) : '—';
}

/** "2026-12-05" ou ISO → "05/12/2026" sem passar por Date (evita deslocamento de fuso). */
export function formatDataCalendario(value: string | null | undefined): string {
  if (!value) return '—';
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : value;
}

/** Entrada do usuário ("300,00" / "300.00") → number com no máximo 2 casas, ou null se inválido. */
export function parseValorEntrada(texto: string): number | null {
  const t = texto.trim().replace(/\s/g, '').replace(',', '.');
  if (!/^\d+(\.\d{1,2})?$/.test(t)) return null;
  return Number(t);
}

/** Decimal do servidor ("300.00") → texto de campo ("300,00"). */
export function valorParaCampo(value: string | number | null | undefined): string {
  if (value === null || value === undefined || value === '') return '';
  return String(value).replace('.', ',');
}

/** Instante ISO → "dd/mm" no fuso da oficina. */
export function formatDiaMes(iso: string): string {
  return new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit', timeZone: 'America/Sao_Paulo' }).format(new Date(iso));
}
