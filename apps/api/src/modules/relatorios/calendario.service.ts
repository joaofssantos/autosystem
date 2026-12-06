import type { PrismaClient } from '@prisma/client';
import type { CalendarioUtilBody, CalendarioUtilDTO } from '@oficina/shared';

import { ValidationError } from '../../lib/errors.js';
import { hoje as hojeSP } from '../financeiro/financeiro.money.js';
import { diffMeses, ultimoDia } from './indicadores.service.js';

// Calendário de dias úteis por mês (W2-6, D-W26-1). Um registro por mês salvo; sem registro = "não informado"
// (nunca assumido em silêncio: a sugestão seg–sex só aparece no editor). Só o painel de desempenho depende dele.

/** Dias (1–31) de seg a sex do mês — a sugestão inicial do editor. */
export function sugestaoSegASex(mes: string): number[] {
  const [a, m] = mes.split('-').map(Number) as [number, number];
  const total = Number(ultimoDia(mes).slice(8, 10));
  const dias: number[] = [];
  for (let d = 1; d <= total; d++) {
    const semana = new Date(Date.UTC(a, m - 1, d)).getUTCDay();
    if (semana !== 0 && semana !== 6) dias.push(d);
  }
  return dias;
}

const paraDatas = (mes: string, dias: number[]) => dias.map((d) => `${mes}-${String(d).padStart(2, '0')}`);

/** Meses passados, o corrente e o próximo são editáveis. */
export function mesEditavel(mes: string, dataHoje: string): boolean {
  return diffMeses(dataHoje.slice(0, 7), mes) <= 1;
}

export class CalendarioService {
  constructor(private prisma: PrismaClient) {}

  async obter(mes: string, dataHoje = hojeSP()): Promise<CalendarioUtilDTO> {
    const salvo = await this.prisma.calendarioUtil.findUnique({ where: { mes } });
    return {
      mes,
      informado: !!salvo,
      dias: paraDatas(mes, salvo ? salvo.dias : sugestaoSegASex(mes)),
      editavel: mesEditavel(mes, dataHoje),
    };
  }

  async salvar(mes: string, body: CalendarioUtilBody, userId: string, dataHoje = hojeSP()): Promise<CalendarioUtilDTO> {
    if (!mesEditavel(mes, dataHoje)) {
      throw new ValidationError('Só é possível indicar os dias úteis até o próximo mês.');
    }
    const fora = body.dias.filter((d) => d.slice(0, 7) !== mes);
    if (fora.length) throw new ValidationError(`Toda data deve pertencer ao mês ${mes} (fora do mês: ${fora.join(', ')}).`);
    const dias = [...new Set(body.dias.map((d) => Number(d.slice(8, 10))))].sort((a, b) => a - b);
    // upsert: salvar duas vezes deixa o mesmo estado (e, em corrida, o índice único resolve para um registro só).
    await this.prisma.calendarioUtil.upsert({
      where: { mes },
      create: { mes, dias, updatedBy: userId },
      update: { dias, updatedBy: userId },
    });
    return this.obter(mes, dataHoje);
  }
}
