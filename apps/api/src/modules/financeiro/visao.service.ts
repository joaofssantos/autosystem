import { Prisma, type PrismaClient } from '@prisma/client';
import type { VisaoFinanceiraDTO, VisaoLadoDTO } from '@oficina/shared';

import { dec, deDate, fmt, hoje, paraDate } from './financeiro.money.js';

// Visão financeira do mês (j-20261205-az): só agrega o que já existe. Regime de caixa para o realizado
// (data da baixa); vencimento do título para o que está em aberto.

type Tx = Prisma.TransactionClient;
const ZERO = dec(0);
const LIMITE_LISTA = 5;

/** Primeiro e último dia do mês "AAAA-MM". */
function limitesDoMes(mes: string) {
  const [ano, m] = mes.split('-').map(Number) as [number, number];
  return { de: `${mes}-01`, ate: deDate(new Date(Date.UTC(ano, m, 0))) };
}

const aberto = (s: { valor: Prisma.Decimal | null; valorPago: Prisma.Decimal | null }) =>
  (s.valor ?? ZERO).minus(s.valorPago ?? ZERO);

function lado(parts: {
  atrasadas: Prisma.Decimal;
  anteriores: Prisma.Decimal;
  proximas: Prisma.Decimal;
  realizado: Prisma.Decimal;
  qtdAtrasadas: number;
  lista: Array<{ id: string; descricao: string; vencimento: Date; valor: Prisma.Decimal; valorPago: Prisma.Decimal }>;
}): VisaoLadoDTO {
  return {
    atrasadas: fmt(parts.atrasadas),
    atrasadasNoMes: fmt(parts.atrasadas.minus(parts.anteriores)),
    atrasadasAnteriores: fmt(parts.anteriores),
    proximas: fmt(parts.proximas),
    emAberto: fmt(parts.atrasadas.add(parts.proximas)),
    realizado: fmt(parts.realizado),
    qtdAtrasadas: parts.qtdAtrasadas,
    listaAtrasadas: parts.lista.map((t) => ({
      id: t.id,
      descricao: t.descricao,
      vencimento: deDate(t.vencimento),
      valorAberto: fmt(t.valor.minus(t.valorPago)),
    })),
  };
}

/**
 * Condições de vencimento: atrasadas (< hoje) e próximas (>= hoje) do mês. No mês corrente, atrasadas
 * pega TODO o atraso em aberto, e `anteriores` separa a parte vencida antes do mês.
 */
function janelas(de: string, ate: string, dataHoje: string) {
  const noMes = { gte: paraDate(de), lte: paraDate(ate) };
  const h = paraDate(dataHoje);
  const corrente = de.slice(0, 7) === dataHoje.slice(0, 7);
  return {
    atrasadas: { situacao: 'ABERTO' as const, AND: [{ vencimento: corrente ? {} : noMes }, { vencimento: { lt: h } }] },
    // Fora do mês corrente não há "anteriores": o filtro vazio garante soma zero.
    anteriores: { situacao: 'ABERTO' as const, vencimento: corrente ? { lt: paraDate(de) } : { in: [] as Date[] } },
    proximas: { situacao: 'ABERTO' as const, AND: [{ vencimento: noMes }, { vencimento: { gte: h } }] },
    noMes,
  };
}

const ORDEM = [{ vencimento: 'asc' as const }, { id: 'asc' as const }];
const SOMA = { valor: true, valorPago: true } as const;

/**
 * Recebido no período (regime de caixa): baixas de título a receber não estornadas pela data do pagamento.
 * Fonte única — a visão financeira e os indicadores (W2-5) leem o "recebido" daqui.
 */
export async function recebidoNoPeriodo(tx: Tx, de: string, ate: string): Promise<Prisma.Decimal> {
  const baixas = await tx.baixaTitulo.aggregate({
    where: { estornadaEm: null, dataPagamento: { gte: paraDate(de), lte: paraDate(ate) } },
    _sum: { valor: true },
  });
  return baixas._sum.valor ?? ZERO;
}

async function ladoReceber(tx: Tx, de: string, ate: string, dataHoje: string) {
  const j = janelas(de, ate, dataHoje);
  const atrasadas = await tx.tituloReceber.aggregate({ where: j.atrasadas, _sum: SOMA, _count: { _all: true } });
  const anteriores = await tx.tituloReceber.aggregate({ where: j.anteriores, _sum: SOMA });
  const proximas = await tx.tituloReceber.aggregate({ where: j.proximas, _sum: SOMA });
  const lista = await tx.tituloReceber.findMany({
    where: j.atrasadas,
    orderBy: ORDEM,
    take: LIMITE_LISTA,
    include: {
      cliente: { select: { nome: true } },
      ordemServico: { select: { numero: true } },
      venda: { select: { numero: true } },
    },
  });
  return {
    atrasadas: aberto(atrasadas._sum),
    anteriores: aberto(anteriores._sum),
    proximas: aberto(proximas._sum),
    realizado: await recebidoNoPeriodo(tx, de, ate),
    qtdAtrasadas: atrasadas._count._all,
    lista: lista.map((t) => ({
      ...t,
      descricao: `${t.cliente?.nome ?? 'Consumidor'} · ${t.ordemServico?.numero ?? t.venda?.numero ?? ''}`,
    })),
  };
}

async function ladoPagar(tx: Tx, de: string, ate: string, dataHoje: string) {
  const j = janelas(de, ate, dataHoje);
  const atrasadas = await tx.tituloPagar.aggregate({ where: j.atrasadas, _sum: SOMA, _count: { _all: true } });
  const anteriores = await tx.tituloPagar.aggregate({ where: j.anteriores, _sum: SOMA });
  const proximas = await tx.tituloPagar.aggregate({ where: j.proximas, _sum: SOMA });
  const baixas = await tx.baixaPagar.aggregate({
    where: { estornadaEm: null, dataPagamento: j.noMes },
    _sum: { valor: true, ajuste: true },
  });
  const lista = await tx.tituloPagar.findMany({ where: j.atrasadas, orderBy: ORDEM, take: LIMITE_LISTA });
  return {
    atrasadas: aberto(atrasadas._sum),
    anteriores: aberto(anteriores._sum),
    proximas: aberto(proximas._sum),
    // O que saiu da conta: abatimento + juros/taxa (ou − desconto).
    realizado: (baixas._sum.valor ?? ZERO).add(baixas._sum.ajuste ?? ZERO),
    qtdAtrasadas: atrasadas._count._all,
    lista,
  };
}

async function saldos(tx: Tx) {
  const contas = await tx.contaFinanceira.findMany({ orderBy: [{ nome: 'asc' }, { id: 'asc' }] });
  const recebidas = await tx.baixaTitulo.groupBy({ by: ['contaId'], where: { estornadaEm: null }, _sum: { valor: true } });
  const pagas = await tx.baixaPagar.groupBy({
    by: ['contaId'],
    where: { estornadaEm: null },
    _sum: { valor: true, ajuste: true },
  });
  const entradas = new Map(recebidas.map((g) => [g.contaId, g._sum.valor ?? ZERO]));
  const saidas = new Map(pagas.map((g) => [g.contaId, (g._sum.valor ?? ZERO).add(g._sum.ajuste ?? ZERO)]));

  let total = ZERO;
  const data: VisaoFinanceiraDTO['contas'] = [];
  for (const c of contas) {
    const entrou = entradas.get(c.id) ?? ZERO;
    const saiu = saidas.get(c.id) ?? ZERO;
    const saldo = c.saldoInicial.add(entrou).minus(saiu);
    const removida = c.deletedAt !== null;
    // Conta removida só aparece se ainda tem dinheiro (ou dívida): senão o total geral deixaria de bater.
    if (removida && saldo.isZero()) continue;
    total = total.add(saldo);
    data.push({
      id: c.id,
      nome: c.nome,
      tipo: c.tipo,
      removida,
      saldoInicial: fmt(c.saldoInicial),
      entradas: fmt(entrou),
      saidas: fmt(saiu),
      saldo: fmt(saldo),
    });
  }
  return {
    contas: data,
    semConta: { entradas: fmt(entradas.get(null) ?? ZERO), saidas: fmt(saidas.get(null) ?? ZERO) },
    saldoTotal: fmt(total),
  };
}

export async function visaoDoMes(prisma: PrismaClient, mes?: string, dataHoje = hoje()): Promise<VisaoFinanceiraDTO> {
  const alvo = mes ?? dataHoje.slice(0, 7);
  const { de, ate } = limitesDoMes(alvo);
  // Um único retrato do banco: uma baixa concorrente não pode entrar num cartão e ficar fora do outro.
  return prisma.$transaction(
    async (tx) => {
      const receber = await ladoReceber(tx, de, ate, dataHoje);
      const pagar = await ladoPagar(tx, de, ate, dataHoje);
      // Só o mês: o atraso de meses anteriores não entra no resultado previsto.
      const doMes = (l: typeof receber | typeof pagar) =>
        l.realizado.add(l.atrasadas.minus(l.anteriores)).add(l.proximas);
      const resultado = doMes(receber).minus(doMes(pagar));
      return {
        mes: alvo,
        de,
        ate,
        hoje: dataHoje,
        receber: lado(receber),
        pagar: lado(pagar),
        ...(await saldos(tx)),
        resultadoPrevisto: fmt(resultado),
      };
    },
    { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
  );
}
