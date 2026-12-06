import { Prisma, type PrismaClient } from '@prisma/client';
import type { DesempenhoDTO, DesempenhoQuery } from '@oficina/shared';

import { ValidationError } from '../../lib/errors.js';
import { dec, fmt, hoje as hojeSP } from '../financeiro/financeiro.money.js';
import { diffMeses, IndicadoresService, somaMeses, ultimoDia } from './indicadores.service.js';

// Painel de desempenho do mês (W2-6, D-W26-2). Reaproveita o IndicadoresService (OB, PE, CF%, ticket, Qtd e o
// recebido de `recebidoNoPeriodo`): aqui só entram a régua dos dias úteis e as comparações. Decimal até a saída.
//   alvo = OB (com meta) ou PE · meta diária = alvo ÷ dias úteis · esperado = meta diária × decorridos
//   performance = recebido ÷ esperado · projeção = recebido ÷ decorridos × dias úteis do mês

type D = Prisma.Decimal;
const CEM = dec(100);

const sem = (mes: string, hoje: string, avisos: string[]): DesempenhoDTO => ({
  mes, hoje, calendarioInformado: false, diasUteis: null, alvo: null, metaDiaria: null, esperado: null, recebido: null,
  performancePct: null, projecao: null, custoFornecedor: null, quantidade: null, ticket: null, avisos,
});

export class DesempenhoService {
  constructor(private prisma: PrismaClient) {}

  async calcular(q: DesempenhoQuery, dataHoje = hojeSP()): Promise<DesempenhoDTO> {
    const mesCorrente = dataHoje.slice(0, 7);
    const mes = q.mes ?? mesCorrente;
    if (diffMeses(mesCorrente, mes) > 1) {
      throw new ValidationError('O painel só está disponível até o próximo mês.');
    }
    return this.prisma.$transaction(
      async (tx) => {
        const calendario = await tx.calendarioUtil.findUnique({ where: { mes } });
        if (!calendario) {
          return sem(mes, dataHoje, ['Indique os dias úteis do mês para ver o desempenho.']);
        }
        const avisos: string[] = [];
        const total = calendario.dias.length;
        // Dia de hoje conta (se útil); mês passado = todos; mês futuro = nenhum.
        const ateDia = mes < mesCorrente ? ultimoDia(mes) : mes === mesCorrente ? dataHoje : null;
        const decorridos = ateDia ? calendario.dias.filter((d) => `${mes}-${String(d).padStart(2, '0')}` <= ateDia).length : 0;

        const indicadores = new IndicadoresService(this.prisma);
        // Janela padrão da W2-5: até 12 meses completos antes do mês (cortada no início da apuração).
        const { dto: ind, pe, objetivo } = await indicadores.apurar(tx, { de: somaMeses(mes, -12), ate: somaMeses(mes, -1) }, dataHoje);
        const parcial = ateDia ? await indicadores.parcialDoMes(tx, mes, ateDia) : { recebido: dec(0), cf: dec(0), qtd: 0 };

        // ---------- Alvo ----------
        const alvo: D | null = objetivo ?? pe;
        const origem = objetivo ? ('OBJETIVO' as const) : pe ? ('PE' as const) : null;
        if (!alvo) {
          avisos.push('Sem alvo: configure a meta de lucro da equipe ou tenha meses completos com margem positiva para calcular o ponto de equilíbrio.');
        } else if (origem === 'PE') {
          avisos.push('Sem meta de lucro configurada: o alvo é o ponto de equilíbrio (PE).');
        }
        if (total === 0) avisos.push('O calendário do mês não tem nenhum dia útil.');

        const metaDiaria = alvo && total > 0 ? alvo.div(total) : null;
        const esperado = metaDiaria ? metaDiaria.mul(decorridos) : null;
        const { recebido, cf, qtd } = parcial;

        // ---------- Quantidade: média diária histórica só sobre meses completos COM calendário informado ----------
        const completos = ind.meses.filter((m) => m.completo).map((m) => m.mes);
        const calendarios = completos.length ? await tx.calendarioUtil.findMany({ where: { mes: { in: completos } } }) : [];
        const diasPorMes = new Map(calendarios.map((c) => [c.mes, c.dias.length]));
        const comCalendario = ind.meses.filter((m) => m.completo && (diasPorMes.get(m.mes) ?? 0) > 0);
        const somaDias = comCalendario.reduce((a, m) => a + diasPorMes.get(m.mes)!, 0);
        const somaQtd = comCalendario.reduce((a, m) => a + m.qtd, 0);
        const mediaHistorica = somaDias > 0 ? fmt(dec(somaQtd).div(somaDias)) : null;
        if (mediaHistorica === null) {
          avisos.push('Média diária histórica indisponível: nenhum mês completo tem os dias úteis informados.');
        }

        return {
          mes,
          hoje: dataHoje,
          calendarioInformado: true,
          diasUteis: { total, decorridos },
          alvo: { valor: alvo ? fmt(alvo) : null, origem },
          metaDiaria: metaDiaria ? fmt(metaDiaria) : null,
          esperado: esperado ? fmt(esperado) : null,
          recebido: fmt(recebido),
          performancePct: esperado && esperado.gt(0) ? fmt(recebido.div(esperado).mul(CEM)) : null,
          projecao: decorridos > 0 ? fmt(recebido.div(decorridos).mul(total)) : null,
          custoFornecedor: { pct: recebido.gt(0) ? fmt(cf.div(recebido).mul(CEM)) : null, medio: ind.medias.pctCf },
          quantidade: { qtd, mediaDiaria: decorridos > 0 ? fmt(dec(qtd).div(decorridos)) : null, mediaHistorica },
          ticket: { valor: qtd > 0 ? fmt(recebido.div(qtd)) : null, medio: ind.medias.ticket },
          avisos,
        } satisfies DesempenhoDTO;
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }
}
