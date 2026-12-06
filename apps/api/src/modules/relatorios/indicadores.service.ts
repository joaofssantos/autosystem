import { Prisma, type PrismaClient } from '@prisma/client';
import {
  INDICADORES_MESES_MAX,
  type CorLlc,
  type IndicadoresDTO,
  type IndicadoresQuery,
  type IndicadoresTotaisDTO,
  type IndicadorMesDTO,
} from '@oficina/shared';

import { ValidationError } from '../../lib/errors.js';
import { addDias, dec, deDate, fmt, FUSO_OFICINA, hoje as hojeSP } from '../financeiro/financeiro.money.js';
import { CHAVE_COMISSAO } from '../financeiro/financeiro.seed.js';
import { recebidoNoPeriodo } from '../financeiro/visao.service.js';

// Indicadores econômicos (W2-5, j-20261206-de). Regime de caixa por mês civil em America/Sao_Paulo.
// Agregações no SQL; contas em Decimal até a resposta (centavos arredondados só na saída).
//   R   = recebido (mesma fonte da visão financeira, W1-5)
//   CF  = contas a pagar pagas de categoria VARIAVEL + comissões geradas no mês (a categoria de sistema
//         "Comissão funcionário" fica fora: a comissão já entra pela data em que foi gerada — I5)
//   CO  = contas a pagar pagas de categoria FIXA ou sem natureza (conservador)
//   MC = R − CF · LLC = R − (CF + CO) · IMC = ΣMC ÷ ΣR · PE = CO médio ÷ IMC · OB = MDP ÷ (1 − meta/100)

type Tx = Prisma.TransactionClient;
type D = Prisma.Decimal;
const ZERO = dec(0);
const CEM = dec(100);

const mesDe = (data: string) => data.slice(0, 7);

export function somaMeses(mes: string, n: number): string {
  const [a, m] = mes.split('-').map(Number) as [number, number];
  const idx = a * 12 + (m - 1) + n;
  return `${Math.floor(idx / 12)}-${String((idx % 12) + 1).padStart(2, '0')}`;
}
export const diffMeses = (de: string, ate: string) => {
  const [a1, m1] = de.split('-').map(Number) as [number, number];
  const [a2, m2] = ate.split('-').map(Number) as [number, number];
  return (a2 - a1) * 12 + (m2 - m1);
};
export const ultimoDia = (mes: string) => {
  const [a, m] = mes.split('-').map(Number) as [number, number];
  return deDate(new Date(Date.UTC(a, m, 0)));
};
const listaMeses = (de: string, ate: string) => Array.from({ length: Math.max(0, diffMeses(de, ate) + 1) }, (_, i) => somaMeses(de, i));

/** Percentual `parte ÷ total × 100` com 2 casas; total 0 → null. */
const pct = (parte: D, total: D): string | null => (total.isZero() ? null : fmt(parte.div(total).mul(CEM)));

type Serie = Map<string, D>;
const doMes = (s: Serie, mes: string) => s.get(mes) ?? ZERO;

/** Instante gravado em `timestamp` sem fuso (UTC) → horário local de São Paulo. */
const local = (col: Prisma.Sql) => Prisma.sql`((${col} AT TIME ZONE 'UTC') AT TIME ZONE ${FUSO_OFICINA})`;

async function serieSql(tx: Tx, consulta: Prisma.Sql): Promise<Serie> {
  // COUNT(*) volta como bigint; SUM como Decimal: passa por string para o Decimal aceitar os dois.
  const rows = await tx.$queryRaw<Array<{ mes: string; total: D | bigint }>>(consulta);
  return new Map(rows.map((r) => [r.mes, dec(r.total.toString())]));
}

type SeriesCfQtd = { cfPago: Serie; comissoes: Serie; osEntregues: Serie; vendas: Serie };
/** CF do mês: contas variáveis pagas + comissões geradas. */
const cfDoMes = (d: SeriesCfQtd, mes: string) => doMes(d.cfPago, mes).add(doMes(d.comissoes, mes));
/** Qtd do mês: OS entregues + vendas de balcão finalizadas. */
const qtdDoMes = (d: SeriesCfQtd, mes: string) => doMes(d.osEntregues, mes).add(doMes(d.vendas, mes)).toNumber();

export class IndicadoresService {
  constructor(private prisma: PrismaClient) {}

  async calcular(q: IndicadoresQuery, dataHoje = hojeSP()): Promise<IndicadoresDTO> {
    // Um único retrato do banco para todas as séries.
    return this.prisma.$transaction((tx) => this.calcularEm(tx, q, dataHoje), {
      isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead,
    });
  }

  /** Mesmo cálculo, dentro de uma transação do chamador (o painel de desempenho lê tudo do mesmo retrato). */
  async calcularEm(tx: Tx, q: IndicadoresQuery, dataHoje = hojeSP()): Promise<IndicadoresDTO> {
    return (await this.apurar(tx, q, dataHoje)).dto;
  }

  /** Como `calcularEm`, mas devolve também PE e Objetivo sem arredondar (o painel faz contas em cima deles). */
  async apurar(tx: Tx, q: IndicadoresQuery, dataHoje = hojeSP()): Promise<{ dto: IndicadoresDTO; pe: D | null; objetivo: D | null }> {
    const mesCorrente = mesDe(dataHoje);
    const ateSolic = q.ate ?? mesCorrente;
    const deSolic = q.de ?? somaMeses(ateSolic, -11);
    if (diffMeses(deSolic, ateSolic) < 0) throw new ValidationError('O mês final não pode ser anterior ao mês inicial');
    // I4 (W2-9): período inteiro no futuro não tem o que apurar (e o mês final ajustado ficaria antes do inicial).
    if (diffMeses(mesCorrente, deSolic) > 0) {
      throw new ValidationError(`O período informado está inteiramente no futuro (o mês corrente é ${mesCorrente}).`);
    }
    if (diffMeses(deSolic, ateSolic) + 1 > INDICADORES_MESES_MAX) {
      throw new ValidationError(`Período máximo de ${INDICADORES_MESES_MAX} meses por consulta`);
    }

    const avisos: string[] = [];
    const cfg = await tx.configuracao.findFirst({ select: { inicioApuracao: true, metaLucroEquipe: true } });
    const inicio = cfg?.inicioApuracao ? deDate(cfg.inicioApuracao) : null;
    const meta = cfg?.metaLucroEquipe ?? null;

    let ate = ateSolic;
    if (diffMeses(mesCorrente, ate) > 0) {
      ate = mesCorrente;
      avisos.push(`Mês final ajustado para o mês corrente (${mesCorrente}).`);
    }
    let de = deSolic;
    let cortado = false;
    if (inicio && diffMeses(de, mesDe(inicio)) > 0) {
      de = mesDe(inicio);
      cortado = true;
      avisos.push(`Período cortado no início da apuração (${mesDe(inicio)}): meses anteriores não são considerados.`);
    }
    if (!inicio) avisos.push('Configure o início da apuração em Configurações para limitar o período analisado.');
    if (meta === null) avisos.push('Configure a meta de lucro da equipe em Configurações para ver o Objetivo.');

    const meses = listaMeses(de, ate);

    // I3 (W2-9): só as categorias sem natureza que tiveram baixa no período — as que de fato entram no CO.
    const semNatureza = meses.length ? await this.contarSemNatureza(tx, `${de}-01`, ultimoDia(ate)) : 0;
    if (semNatureza > 0) {
      avisos.push(`${semNatureza} categoria(s) de despesa sem natureza (fixa/variável): contam como custo de operação.`);
    }
    // I5 (W2-9): a comissão já entra pela data em que foi gerada; contas pagas na categoria de sistema ficam fora do CF.
    const comissaoPaga = meses.length ? await this.contarPagasComissao(tx, `${de}-01`, ultimoDia(ate)) : { n: 0, titulo: '' };
    if (comissaoPaga.n > 0) {
      avisos.push(
        `${comissaoPaga.n} conta(s) paga(s) na categoria "${comissaoPaga.titulo}" ficam fora do CF: a comissão já entra pela data em que foi gerada.`,
      );
    }

    // Minor 2: sem categoria marcada como "de comissões", a comissão paga cai no CF/CO como despesa comum.
    if (meses.length && !(await this.haCategoriaComissao(tx))) {
      avisos.push('Nenhuma categoria de despesa marcada como "de comissões": o dono pode marcá-la em Financeiro › Categorias.');
    }

    const dados = meses.length ? await this.series(tx, de, ate, meses) : null;
    const calc = this.montar(meses, dados, mesCorrente, meta);

    if (meses.includes(mesCorrente)) avisos.push('Mês corrente incompleto: fora das médias e somas.');
    if (!meses.length) avisos.push('O início da apuração é posterior ao período consultado.');

    const dto = {
      periodo: {
        de,
        ate,
        deSolicitado: deSolic,
        ateSolicitado: ateSolic,
        hoje: dataHoje,
        mesCorrente,
        inicioApuracao: inicio,
        cortadoNoInicioApuracao: cortado,
        metaLucroEquipe: meta === null ? null : fmt(meta),
        mesesCompletos: calc.completos,
      },
      meses: calc.meses,
      medias: calc.medias,
      somas: calc.somas,
      cards: calc.cards,
      categoriasSemNatureza: semNatureza,
      avisos,
    } satisfies IndicadoresDTO;
    return { dto, pe: calc.pe, objetivo: calc.objetivo };
  }

  /** Recebido, CF e Qtd do mês de `mes-01` até `ateDia` (inclusive), pelas mesmas regras e consultas dos Indicadores. */
  async parcialDoMes(tx: Tx, mes: string, ateDia: string): Promise<{ recebido: D; cf: D; qtd: number }> {
    const dados = await this.series(tx, mes, mes, [mes], ateDia);
    return { recebido: doMes(dados.recebido, mes), cf: cfDoMes(dados, mes), qtd: qtdDoMes(dados, mes) };
  }

  private async contarSemNatureza(tx: Tx, dia0: string, dia1: string): Promise<number> {
    const [r] = await tx.$queryRaw<Array<{ n: bigint }>>(Prisma.sql`
      SELECT COUNT(DISTINCT c.id) AS n
        FROM baixas_pagar b
        JOIN titulos_pagar t ON t.id = b.titulo_id
        JOIN categorias_financeiras c ON c.id = t.categoria_id
       WHERE b.estornada_em IS NULL
         AND c.natureza IS NULL
         AND c.chave_sistema IS DISTINCT FROM ${CHAVE_COMISSAO}
         AND b.data_pagamento BETWEEN ${dia0}::date AND ${dia1}::date`);
    return Number(r?.n ?? 0);
  }

  private async haCategoriaComissao(tx: Tx): Promise<boolean> {
    const [r] = await tx.$queryRaw<Array<{ n: bigint }>>(Prisma.sql`
      SELECT COUNT(*) AS n FROM categorias_financeiras WHERE chave_sistema = ${CHAVE_COMISSAO} AND deleted_at IS NULL`);
    return Number(r?.n ?? 0) > 0;
  }

  private async contarPagasComissao(tx: Tx, dia0: string, dia1: string): Promise<{ n: number; titulo: string }> {
    const [r] = await tx.$queryRaw<Array<{ n: bigint; titulo: string | null }>>(Prisma.sql`
      SELECT COUNT(DISTINCT t.id) AS n, MAX(c.titulo) AS titulo
        FROM baixas_pagar b
        JOIN titulos_pagar t ON t.id = b.titulo_id
        JOIN categorias_financeiras c ON c.id = t.categoria_id
       WHERE b.estornada_em IS NULL
         AND c.chave_sistema = ${CHAVE_COMISSAO}
         AND b.data_pagamento BETWEEN ${dia0}::date AND ${dia1}::date`);
    return { n: Number(r?.n ?? 0), titulo: r?.titulo ?? '' };
  }

  /** `ateDia` (opcional) corta o último mês nesse dia, inclusive (mês corrente até hoje). */
  private async series(tx: Tx, de: string, ate: string, meses: string[], ateDia?: string) {
    const dia0 = `${de}-01`;
    const dia1 = ateDia ?? ultimoDia(ate);
    // Datas locais (São Paulo): [início do 1º mês, início do mês seguinte ao último).
    const ini = `${de}-01 00:00:00`;
    const fim = ateDia ? `${addDias(ateDia, 1)} 00:00:00` : `${somaMeses(ate, 1)}-01 00:00:00`;

    // Recebido: a MESMA fonte da visão financeira, por mês.
    const recebido: Serie = new Map();
    for (const m of meses) recebido.set(m, await recebidoNoPeriodo(tx, `${m}-01`, ateDia && m === ate ? ateDia : ultimoDia(m)));

    // Contas a pagar PAGAS (baixas não estornadas; abatimento + juros/taxa), por natureza da categoria.
    const pagas = await tx.$queryRaw<Array<{ mes: string; variavel: boolean; total: D }>>(Prisma.sql`
      SELECT to_char(b.data_pagamento, 'YYYY-MM') AS mes,
             (c.natureza = 'VARIAVEL') AS variavel,
             SUM(b.valor + b.ajuste) AS total
        FROM baixas_pagar b
        JOIN titulos_pagar t ON t.id = b.titulo_id
        LEFT JOIN categorias_financeiras c ON c.id = t.categoria_id
       WHERE b.estornada_em IS NULL
         AND c.chave_sistema IS DISTINCT FROM ${CHAVE_COMISSAO}
         AND b.data_pagamento BETWEEN ${dia0}::date AND ${dia1}::date
       GROUP BY 1, 2`);
    const cfPago: Serie = new Map();
    const co: Serie = new Map();
    for (const r of pagas) {
      const alvo = r.variavel ? cfPago : co;
      alvo.set(r.mes, doMes(alvo, r.mes).add(dec(r.total)));
    }

    // Comissões geradas no mês (data da comissão, horário de SP). Comissão estornada é apagada no estorno;
    // as de OS removida/venda cancelada também ficam fora.
    const comissoes = await serieSql(
      tx,
      Prisma.sql`
      SELECT to_char(${local(Prisma.sql`c.created_at`)}, 'YYYY-MM') AS mes, SUM(c.valor_calculado) AS total
        FROM comissoes c
        LEFT JOIN ordens_servico o ON o.id = c.ordem_servico_id
        LEFT JOIN vendas v ON v.id = c.venda_id
       WHERE ${local(Prisma.sql`c.created_at`)} >= ${ini}::timestamp
         AND ${local(Prisma.sql`c.created_at`)} < ${fim}::timestamp
         AND (c.ordem_servico_id IS NULL OR (o.deleted_at IS NULL AND o.status <> 'CANCELADA'))
         AND (c.venda_id IS NULL OR (v.deleted_at IS NULL AND v.situacao <> 'CANCELADA'))
       GROUP BY 1`,
    );

    // Qtd: OS entregues + vendas de balcão finalizadas (não canceladas) no mês.
    const osEntregues = await serieSql(
      tx,
      Prisma.sql`
      SELECT to_char(${local(Prisma.sql`o.entregue_em`)}, 'YYYY-MM') AS mes, COUNT(*) AS total
        FROM ordens_servico o
       WHERE o.status = 'ENTREGUE' AND o.deleted_at IS NULL
         AND ${local(Prisma.sql`o.entregue_em`)} >= ${ini}::timestamp
         AND ${local(Prisma.sql`o.entregue_em`)} < ${fim}::timestamp
       GROUP BY 1`,
    );
    const vendas = await serieSql(
      tx,
      Prisma.sql`
      SELECT to_char(${local(Prisma.sql`v.finalizada_em`)}, 'YYYY-MM') AS mes, COUNT(*) AS total
        FROM vendas v
       WHERE v.situacao = 'FINALIZADA' AND v.deleted_at IS NULL
         AND ${local(Prisma.sql`v.finalizada_em`)} >= ${ini}::timestamp
         AND ${local(Prisma.sql`v.finalizada_em`)} < ${fim}::timestamp
       GROUP BY 1`,
    );
    return { recebido, cfPago, co, comissoes, osEntregues, vendas };
  }

  private montar(
    meses: string[],
    dados: Awaited<ReturnType<IndicadoresService['series']>> | null,
    mesCorrente: string,
    meta: D | null,
  ) {
    type Linha = { mes: string; completo: boolean; r: D; qtd: number; cf: D; co: D; dt: D; mc: D; llc: D };
    const linhas: Linha[] = meses.map((mes) => {
      const r = doMes(dados!.recebido, mes);
      const cf = cfDoMes(dados!, mes);
      const co = doMes(dados!.co, mes);
      const dt = cf.add(co);
      const qtd = qtdDoMes(dados!, mes);
      return { mes, completo: mes < mesCorrente, r, qtd, cf, co, dt, mc: r.minus(cf), llc: r.minus(dt) };
    });
    const completas = linhas.filter((l) => l.completo);
    const n = completas.length;
    const soma = (f: (l: Linha) => D) => completas.reduce((acc, l) => acc.add(f(l)), ZERO);
    const sR = soma((l) => l.r);
    const sCf = soma((l) => l.cf);
    const sCo = soma((l) => l.co);
    const sDt = soma((l) => l.dt);
    const sMc = soma((l) => l.mc);
    const sLlc = soma((l) => l.llc);
    const sQtd = completas.reduce((acc, l) => acc + l.qtd, 0);
    const media = (x: D): D | null => (n ? x.div(n) : null);
    const llcMedia = media(sLlc);

    const cor = (llc: D): CorLlc | null => {
      if (llc.isNegative()) return 'PREJUIZO';
      if (!llcMedia) return null;
      return llc.gte(llcMedia) ? 'ACIMA_MEDIA' : 'ABAIXO_MEDIA';
    };

    const mesesDto: IndicadorMesDTO[] = linhas.map((l) => ({
      mes: l.mes,
      completo: l.completo,
      recebido: fmt(l.r),
      qtd: l.qtd,
      ticket: l.qtd > 0 ? fmt(l.r.div(l.qtd)) : null,
      cf: fmt(l.cf),
      co: fmt(l.co),
      despesa: fmt(l.dt),
      mc: fmt(l.mc),
      llc: fmt(l.llc),
      pctCf: pct(l.cf, l.r),
      pctCo: pct(l.co, l.r),
      pctDespesa: pct(l.dt, l.r),
      pctLlc: pct(l.llc, l.r),
      cor: cor(l.llc),
    }));

    const f = (x: D | null) => (x === null ? null : fmt(x));
    const totais = (dividir: boolean): IndicadoresTotaisDTO => {
      const v = (x: D) => (!n ? null : fmt(dividir ? x.div(n) : x));
      return {
        recebido: v(sR),
        qtd: !n ? null : (dividir ? sQtd / n : sQtd).toFixed(2),
        ticket: n && sQtd > 0 ? fmt(sR.div(sQtd)) : null,
        cf: v(sCf),
        co: v(sCo),
        despesa: v(sDt),
        mc: v(sMc),
        llc: v(sLlc),
        pctCf: n ? pct(sCf, sR) : null,
        pctCo: n ? pct(sCo, sR) : null,
        pctDespesa: n ? pct(sDt, sR) : null,
        pctLlc: n ? pct(sLlc, sR) : null,
      };
    };

    // PE = (ΣCO ÷ n) ÷ (ΣMC ÷ ΣR) — uma só divisão, sem arredondar o IMC antes. IMC ≤ 0 ou nulo → indefinido.
    const imcValido = n > 0 && sR.gt(0) && sMc.gt(0);
    const pe = imcValido ? sCo.mul(sR).div(sMc.mul(n)) : null;
    const mdp = media(sDt);
    const objetivo = meta !== null && mdp ? mdp.div(CEM.minus(meta).div(CEM)) : null;

    return {
      pe,
      objetivo,
      completos: n,
      meses: mesesDto,
      medias: totais(true),
      somas: totais(false),
      cards: {
        mc: { media: f(media(sMc)), soma: n ? fmt(sMc) : null },
        imc: n && !sR.isZero() ? fmt(sMc.div(sR).mul(CEM)) : null,
        pe: { valor: f(pe), indefinido: pe === null },
        objetivo: f(objetivo),
        mdp: f(mdp),
        pctCf: n ? pct(sCf, sR) : null,
        pctCo: n ? pct(sCo, sR) : null,
        llcMedio: f(llcMedia),
      },
    };
  }
}
