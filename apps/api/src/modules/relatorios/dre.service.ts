import { Prisma, type PrismaClient } from '@prisma/client';
import {
  GRUPO_DRE_ROTULO,
  type DreAvisoDTO,
  type DreDTO,
  type DreLinhaDTO,
  type DreMensalQuery,
  type GrupoDre,
} from '@oficina/shared';

import { ValidationError } from '../../lib/errors.js';
import { brl, centavos, dec, deDate, fmt, FUSO_OFICINA, hoje as hojeSP } from '../financeiro/financeiro.money.js';
import { CHAVE_COMISSAO, CHAVE_FORNECEDOR_PECAS, CHAVE_IMPOSTOS } from '../financeiro/financeiro.seed.js';
import { recebidoNoPeriodo } from '../financeiro/visao.service.js';
import { comprasOsSemCustoSql, custoCompraOsSql } from './cmv-compra-os.js';

// DRE por categoria (W2-7, j-20261206-u2). Mês civil em America/Sao_Paulo; agregações no SQL e Decimal até a resposta.
// Cada linha é arredondada para centavos UMA vez e os totais somam as linhas já arredondadas: o fechamento
//   RB − deduções − CSMV − admin − financeiras − não operacionais + receitas não operacionais = resultado
// bate centavo a centavo e a soma das categorias é exatamente o total do grupo.

type Tx = Prisma.TransactionClient;
type D = Prisma.Decimal;
const ZERO = dec(0);
const CEM = dec(100);

const ultimoDia = (mes: string) => {
  const [a, m] = mes.split('-').map(Number) as [number, number];
  return deDate(new Date(Date.UTC(a, m, 0)));
};
const proximoMes = (mes: string) => {
  const [a, m] = mes.split('-').map(Number) as [number, number];
  const idx = a * 12 + m;
  return `${Math.floor(idx / 12)}-${String((idx % 12) + 1).padStart(2, '0')}`;
};

/** Instante gravado em `timestamp` sem fuso (UTC) → horário local de São Paulo. */
const local = (col: Prisma.Sql) => Prisma.sql`((${col} AT TIME ZONE 'UTC') AT TIME ZONE ${FUSO_OFICINA})`;
/** Data (local) dentro de [ini, fim). */
const noMes = (quando: Prisma.Sql, ini: string, fim: string) =>
  Prisma.sql`${local(quando)} >= ${ini}::timestamp AND ${local(quando)} < ${fim}::timestamp`;

/** Soma `a` e `b` em centavos exatos (cada parcela já arredondada). */
const soma = (xs: D[]) => xs.reduce((acc, x) => acc.add(x), ZERO);

type CategoriaValor = { id: string; titulo: string; grupo: GrupoDre | null; tipo: 'RECEITA' | 'DESPESA'; valor: D };

export class DreService {
  constructor(private prisma: PrismaClient) {}

  async calcular(q: DreMensalQuery, dataHoje = hojeSP()): Promise<DreDTO> {
    const mesCorrente = dataHoje.slice(0, 7);
    if (q.mes > mesCorrente) {
      throw new ValidationError(`O mês informado está no futuro (o mês corrente é ${mesCorrente}).`);
    }
    return this.prisma.$transaction(
      async (tx) => {
        const cfg = await tx.configuracao.findFirst({ select: { aliquotaServicos: true, aliquotaPecas: true } });
        const aliqServ = cfg?.aliquotaServicos ?? null;
        const aliqPecas = cfg?.aliquotaPecas ?? null;
        const imposto = (base: D, aliq: D | null) => (aliq === null ? ZERO : centavos(base.mul(aliq).div(CEM)));

        const avisos: DreAvisoDTO[] = [];
        if (aliqServ === null) {
          avisos.push({ codigo: 'ALIQUOTA_SERVICOS', mensagem: 'Alíquota não configurada para serviços: imposto estimado em R$ 0,00.', link: '/configuracoes?aba=operacional' });
        }
        if (aliqPecas === null) {
          avisos.push({ codigo: 'ALIQUOTA_PECAS', mensagem: 'Alíquota não configurada para peças: imposto estimado em R$ 0,00.', link: '/configuracoes?aba=operacional' });
        }

        const dia0 = `${q.mes}-01`;
        const dia1 = ultimoDia(q.mes);
        const ini = `${q.mes}-01 00:00:00`;
        const fim = `${proximoMes(q.mes)}-01 00:00:00`;

        const linhas: Linha[] = [];
        const add = (l: Linha) => linhas.push(l);

        // ---------- Receita bruta, deduções e custos de cada regime ----------
        let rbLinhas: Array<[string, string, D]>;
        let dedExtra: Array<[string, string, D]>;
        let rb: D;
        let baseServicos: D;
        let basePecas: D;
        let cs: D;
        let mv: D;

        if (q.regime === 'competencia') {
          const r = await this.receitaCompetencia(tx, ini, fim);
          const osPecas = centavos(r.osPecas);
          const osMo = centavos(r.osMaoObra);
          const vendas = centavos(r.vendasBruto);
          rbLinhas = [
            ['rb.os_pecas', 'Peças (ordens de serviço)', osPecas],
            ['rb.os_mao_obra', 'Mão de obra (ordens de serviço)', osMo],
            ['rb.vendas', 'Vendas de balcão', vendas],
          ];
          rb = soma(rbLinhas.map((l) => l[2]));
          // K2 (W2-6): o imposto sai da base JÁ arredondada de cada linha exibida (como no caixa), então
          // "linha × alíquota" bate com o imposto mostrado ao centavo.
          baseServicos = osMo;
          basePecas = osPecas.add(vendas);
          dedExtra = [['ded.descontos', 'Descontos concedidos', centavos(r.descontos)]];
          cs = centavos(await this.comissoesGeradas(tx, ini, fim));
          mv = centavos(await this.cmv(tx, ini, fim));
          // W3-A: peça comprada para a OS sem custo informado entra com 0 no CMV; avisa o dono/gerente.
          const semCusto = await this.comprasOsSemCusto(tx, ini, fim);
          if (semCusto > 0) {
            avisos.push({
              codigo: 'CUSTO_COMPRA_OS_PENDENTE',
              mensagem: `${semCusto} item(ns) de peça comprada para a OS sem custo informado: entram com custo R$ 0,00 no CMV. Informe o custo na OS.`,
              link: '/os',
            });
          }
          // K1 (W2-6): compra de peça (FORNECEDOR_PECAS) fica fora — o CMV já cobre. Imposto pago (IMPOSTOS) fica fora
          // quando há alíquota (o estimado cobre); sem alíquota entra nas deduções como imposto real.
          const compras = await this.somaCompetenciaPorChave(tx, CHAVE_FORNECEDOR_PECAS, dia0, dia1);
          if (compras.gt(0)) {
            avisos.push({
              codigo: 'FORNECEDOR_PECAS_FORA',
              mensagem: `${brl(compras)} em contas da categoria de compra de peças ficam fora do custo: o CMV já cobre as peças vendidas.`,
            });
          }
          const impostosPagos = await this.somaCompetenciaPorChave(tx, CHAVE_IMPOSTOS, dia0, dia1);
          // Conservador (nunca superestimar o lucro): o pago só sai quando AS DUAS alíquotas cobrem o imposto estimado.
          const umaSo = (aliqServ === null) !== (aliqPecas === null);
          if (umaSo) {
            avisos.push({
              codigo: 'ALIQUOTA_UMA_SO',
              mensagem: 'Configure as duas alíquotas: com apenas uma, o imposto pago entra junto com o estimado e pode estar contado em dobro.',
              link: '/configuracoes?aba=operacional',
            });
          }
          if (impostosPagos.gt(0)) {
            if (aliqServ !== null && aliqPecas !== null) {
              avisos.push({
                codigo: 'IMPOSTOS_FORA',
                mensagem: `${brl(impostosPagos)} em contas da categoria de impostos ficam fora das despesas: o imposto estimado pela alíquota já cobre.`,
              });
            } else {
              dedExtra.push(['ded.imposto_pago', 'Impostos pagos (contas a pagar)', centavos(impostosPagos)]);
            }
          }
          const fora = await this.contasComissaoCompetencia(tx, dia0, dia1);
          if (fora > 0) {
            avisos.push({
              codigo: 'COMISSAO_CATEGORIA_FORA',
              mensagem: `${fora} conta(s) a pagar da categoria de comissões ficam fora das despesas: a comissão já entra pelo valor gerado no mês.`,
            });
          }
        } else {
          const recebido = await recebidoNoPeriodo(tx, dia0, dia1);
          const servicos = centavos(await this.recebidoServicos(tx, dia0, dia1));
          const pecas = centavos(recebido).minus(servicos);
          rb = centavos(recebido);
          rbLinhas = [
            ['rb.servicos', 'Recebido de serviços (mão de obra)', servicos],
            ['rb.pecas', 'Recebido de peças (OS e balcão)', pecas],
          ];
          baseServicos = servicos;
          basePecas = pecas;
          dedExtra = [];
          cs = ZERO; // preenchido abaixo com as contas pagas da categoria de comissões
          mv = ZERO; // sem CMV de estoque no caixa: a compra da peça entra quando a conta é paga
        }

        const impServ = imposto(baseServicos, aliqServ);
        const impPecas = imposto(basePecas, aliqPecas);
        const deducoesLinhas: Array<[string, string, D]> = [
          ...dedExtra,
          ['ded.imposto_servicos', 'Impostos estimados sobre serviços', impServ],
          ['ded.imposto_pecas', 'Impostos estimados sobre peças', impPecas],
        ];
        const deducoes = soma(deducoesLinhas.map((l) => l[2]));
        const rl = rb.minus(deducoes);

        // ---------- Despesas por categoria e grupo ----------
        const cats = q.regime === 'competencia' ? await this.despesasCompetencia(tx, dia0, dia1) : await this.despesasCaixa(tx, dia0, dia1);
        if (q.regime === 'caixa') {
          cs = centavos(await this.comissoesPagas(tx, dia0, dia1));
        }
        const porGrupo = (g: GrupoDre | 'SEM', tipo: 'DESPESA' | 'RECEITA') =>
          cats.filter((c) => c.tipo === tipo && (c.grupo ?? 'SEM') === g).map((c) => ({ ...c, valor: centavos(c.valor) }));

        const operacional = porGrupo('OPERACIONAL', 'DESPESA');
        const totalOper = soma(operacional.map((c) => c.valor));
        const csmv = cs.add(mv).add(totalOper);
        const mc = rl.minus(csmv);

        const admin = porGrupo('ADMINISTRATIVA', 'DESPESA');
        const adminSem = soma(porGrupo('SEM', 'DESPESA').map((c) => c.valor));
        const totalAdmin = soma(admin.map((c) => c.valor)).add(adminSem);
        const fin = porGrupo('FINANCEIRA', 'DESPESA');
        const totalFin = soma(fin.map((c) => c.valor));
        const naoOp = porGrupo('NAO_OPERACIONAL', 'DESPESA');
        const totalNaoOp = soma(naoOp.map((c) => c.valor));
        // Receitas manuais ainda não têm modelo próprio (títulos a receber nascem de OS/venda): a linha fica zerada.
        const recNaoOp = soma([...porGrupo('NAO_OPERACIONAL', 'RECEITA'), ...porGrupo('FINANCEIRA', 'RECEITA'), ...porGrupo('SEM', 'RECEITA')].map((c) => c.valor));
        const resultado = mc.minus(totalAdmin).minus(totalFin).minus(totalNaoOp).add(recNaoOp);

        // ---------- Montagem das linhas ----------
        const pct = (v: D) => (rb.isZero() ? null : fmt(v.div(rb).mul(CEM)));
        const mk = (chave: string, rotulo: string, nivel: DreLinhaDTO['nivel'], v: D, profundidade: number, categoriaId?: string): Linha => ({
          chave, rotulo, nivel, profundidade, valor: fmt(v), pct: pct(v), ...(categoriaId ? { categoriaId } : {}),
        });
        const filhas = (ls: Array<[string, string, D]>) => ls.forEach(([c, r, v]) => add(mk(c, r, 'categoria', v, 1)));
        const categoriasDe = (cs2: Array<{ id: string; titulo: string; valor: D }>) =>
          cs2.forEach((c) => add(mk(`cat:${c.id}`, c.titulo, 'categoria', c.valor, 1, c.id)));

        add(mk('RB', 'Receita bruta', 'total', rb, 0));
        filhas(rbLinhas);
        add(mk('deducoes', 'Deduções', 'grupo', deducoes, 0));
        filhas(deducoesLinhas);
        add(mk('RL', 'Receita líquida', 'total', rl, 0));
        add(mk('CSMV', 'Custos dos serviços e das mercadorias vendidas', 'grupo', csmv, 0));
        add(mk('csmv.cs', q.regime === 'caixa' ? 'Comissões pagas' : 'Comissões geradas', 'categoria', cs, 1));
        add(mk('csmv.mv', 'Mercadorias vendidas (CMV)', 'categoria', mv, 1));
        add(mk('grupo:OPERACIONAL', GRUPO_DRE_ROTULO.OPERACIONAL, 'grupo', totalOper, 1));
        categoriasDe(operacional.map((c) => ({ ...c })));
        add(mk('MC', 'Lucro bruto (margem de contribuição)', 'total', mc, 0));
        add(mk('grupo:ADMINISTRATIVA', 'Despesas administrativas', 'grupo', totalAdmin, 0));
        categoriasDe(admin);
        if (!adminSem.isZero() || porGrupo('SEM', 'DESPESA').length > 0) add(mk('admin.sem_classificacao', 'Sem classificação', 'categoria', adminSem, 1));
        add(mk('grupo:FINANCEIRA', 'Despesas financeiras', 'grupo', totalFin, 0));
        categoriasDe(fin);
        add(mk('receitas_nao_operacionais', 'Receitas não operacionais e financeiras', 'grupo', recNaoOp, 0));
        add(mk('grupo:NAO_OPERACIONAL', 'Despesas não operacionais', 'grupo', totalNaoOp, 0));
        categoriasDe(naoOp);
        add(mk('resultado', 'Resultado do exercício', 'total', resultado, 0));

        // ---------- Avisos de categorias ----------
        const semGrupo = await this.categoriasSemGrupo(tx);
        if (semGrupo > 0) {
          avisos.unshift({
            codigo: 'CATEGORIAS_SEM_GRUPO',
            mensagem: `${semGrupo} categoria(s) sem grupo no DRE: as despesas delas entram em "Sem classificação" (administrativas).`,
            link: '/configuracoes?aba=financeiro',
          });
        }
        if (!(await this.haCategoriaComissao(tx))) {
          avisos.push({
            codigo: 'SEM_CATEGORIA_COMISSAO',
            mensagem: 'Nenhuma categoria de despesa marcada como "de comissões": o dono pode marcá-la em Financeiro › Categorias.',
          });
        }
        if (q.mes === mesCorrente) avisos.push({ codigo: 'MES_CORRENTE', mensagem: 'Mês corrente incompleto: os valores ainda podem mudar.' });

        return {
          mes: q.mes,
          regime: q.regime,
          linhas,
          totais: {
            RB: fmt(rb), deducoes: fmt(deducoes), RL: fmt(rl), CS: fmt(cs), MV: fmt(mv), CSMV: fmt(csmv), MC: fmt(mc),
            admin: fmt(totalAdmin), financeiras: fmt(totalFin), naoOperacionais: fmt(totalNaoOp),
            receitasNaoOperacionais: fmt(recNaoOp), resultado: fmt(resultado),
          },
          avisos,
        };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }

  // ---------- Competência ----------

  /** OS pela regra atual (faturada no mês ou, sem faturar, entregue no mês; cancelada e excluída saem) + vendas finalizadas. */
  private async receitaCompetencia(tx: Tx, ini: string, fim: string) {
    const quando = local(Prisma.sql`COALESCE(o.faturada_em, o.entregue_em)`);
    const [os] = await tx.$queryRaw<Array<{ pecas: D; mao_obra: D; descontos: D }>>(Prisma.sql`
      SELECT COALESCE(SUM(o.total_pecas), 0) AS pecas,
             COALESCE(SUM(o.total_mao_obra), 0) AS mao_obra,
             COALESCE(SUM(o.desconto * (o.total_pecas + o.total_mao_obra)), 0) AS descontos
        FROM ordens_servico o
       WHERE (o.status = 'ENTREGUE' OR o.faturada_em IS NOT NULL)
         AND o.status <> 'CANCELADA'
         AND o.deleted_at IS NULL
         AND ${quando} >= ${ini}::timestamp AND ${quando} < ${fim}::timestamp`);
    const [vd] = await tx.$queryRaw<Array<{ bruto: D; descontos: D }>>(Prisma.sql`
      SELECT COALESCE(SUM(v.total_bruto), 0) AS bruto, COALESCE(SUM(v.total_bruto - v.total), 0) AS descontos
        FROM vendas v
       WHERE v.situacao = 'FINALIZADA' AND v.deleted_at IS NULL
         AND ${local(Prisma.sql`v.finalizada_em`)} >= ${ini}::timestamp AND ${local(Prisma.sql`v.finalizada_em`)} < ${fim}::timestamp`);
    return {
      osPecas: dec(os!.pecas.toString()),
      osMaoObra: dec(os!.mao_obra.toString()),
      vendasBruto: dec(vd!.bruto.toString()),
      // Cada desconto é arredondado em centavos antes de somar (OS e venda): a soma das linhas é a do total.
      descontos: dec(os!.descontos.toString()).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP).add(dec(vd!.descontos.toString())),
    };
  }

  /** Comissões geradas no mês, sem as de OS removida/cancelada nem de venda cancelada (a estornada é apagada no estorno). */
  private async comissoesGeradas(tx: Tx, ini: string, fim: string): Promise<D> {
    const [r] = await tx.$queryRaw<Array<{ total: D }>>(Prisma.sql`
      SELECT COALESCE(SUM(c.valor_calculado), 0) AS total
        FROM comissoes c
        LEFT JOIN ordens_servico o ON o.id = c.ordem_servico_id
        LEFT JOIN vendas v ON v.id = c.venda_id
       WHERE ${local(Prisma.sql`c.created_at`)} >= ${ini}::timestamp
         AND ${local(Prisma.sql`c.created_at`)} < ${fim}::timestamp
         AND (c.ordem_servico_id IS NULL OR (o.deleted_at IS NULL AND o.status <> 'CANCELADA'))
         AND (c.venda_id IS NULL OR (v.deleted_at IS NULL AND v.situacao <> 'CANCELADA'))`);
    return dec(r!.total.toString());
  }

  /** CMV (J2): custo das saídas pela data de faturamento/entrega da OS e de finalização da venda, nunca a da baixa de estoque. Mais o custo das peças COMPRA_OS (W3-A, cmv-compra-os.ts). */
  private async cmv(tx: Tx, ini: string, fim: string): Promise<D> {
    const quando = local(Prisma.sql`COALESCE(o.faturada_em, o.entregue_em)`);
    const [os] = await tx.$queryRaw<Array<{ total: D }>>(Prisma.sql`
      SELECT COALESCE(SUM(m.custo * m.quantidade), 0) AS total
        FROM movimentacoes_estoque m
        JOIN ordens_servico o ON o.id = m.os_id
       WHERE m.tipo = 'SAIDA'
         AND (o.status = 'ENTREGUE' OR o.faturada_em IS NOT NULL) AND o.status <> 'CANCELADA' AND o.deleted_at IS NULL
         AND ${quando} >= ${ini}::timestamp AND ${quando} < ${fim}::timestamp`);
    const [vd] = await tx.$queryRaw<Array<{ total: D }>>(Prisma.sql`
      SELECT COALESCE(SUM(m.custo * m.quantidade), 0) AS total
        FROM movimentacoes_estoque m
        JOIN vendas v ON v.id = m.venda_id
       WHERE m.tipo = 'SAIDA' AND v.situacao = 'FINALIZADA' AND v.deleted_at IS NULL
         AND ${local(Prisma.sql`v.finalizada_em`)} >= ${ini}::timestamp AND ${local(Prisma.sql`v.finalizada_em`)} < ${fim}::timestamp`);
    const [co] = await tx.$queryRaw<Array<{ total: D }>>(
      Prisma.sql`SELECT (${custoCompraOsSql((q) => noMes(q, ini, fim))}) AS total`,
    );
    return dec(os!.total.toString()).add(dec(vd!.total.toString())).add(dec(co!.total.toString()));
  }

  /** Itens de peça comprada para a OS sem custo informado no mês (CMV conta 0 para eles). */
  private async comprasOsSemCusto(tx: Tx, ini: string, fim: string): Promise<number> {
    const [r] = await tx.$queryRaw<Array<{ n: bigint }>>(
      Prisma.sql`SELECT (${comprasOsSemCustoSql((q) => noMes(q, ini, fim))}) AS n`,
    );
    return Number(r?.n ?? 0);
  }

  /** Contas a pagar (não canceladas) com competência no mês, por categoria; as de sistema (comissões, compra de peças, impostos) ficam de fora. */
  private async despesasCompetencia(tx: Tx, dia0: string, dia1: string): Promise<CategoriaValor[]> {
    const rows = await tx.$queryRaw<Array<{ id: string; titulo: string; grupo: GrupoDre | null; total: D }>>(Prisma.sql`
      SELECT c.id, c.titulo, c.grupo_dre::text AS grupo, SUM(t.valor) AS total
        FROM titulos_pagar t
        JOIN categorias_financeiras c ON c.id = t.categoria_id
       WHERE t.situacao <> 'CANCELADO'
         AND (c.chave_sistema IS NULL OR c.chave_sistema NOT IN (${Prisma.join([CHAVE_COMISSAO, CHAVE_FORNECEDOR_PECAS, CHAVE_IMPOSTOS])}))
         AND t.data_competencia BETWEEN ${dia0}::date AND ${dia1}::date
       GROUP BY c.id, c.titulo, c.grupo_dre, c.chave_sistema
       ORDER BY c.titulo, c.id`);
    return rows.map((r) => ({ id: r.id, titulo: r.titulo, grupo: r.grupo, tipo: 'DESPESA', valor: dec(r.total.toString()) }));
  }

  /** Soma (competência no mês) das contas não canceladas da categoria marcada com a chave. */
  private async somaCompetenciaPorChave(tx: Tx, chave: string, dia0: string, dia1: string): Promise<D> {
    const [r] = await tx.$queryRaw<Array<{ total: D }>>(Prisma.sql`
      SELECT COALESCE(SUM(t.valor), 0) AS total
        FROM titulos_pagar t
        JOIN categorias_financeiras c ON c.id = t.categoria_id
       WHERE t.situacao <> 'CANCELADO' AND c.chave_sistema = ${chave}
         AND t.data_competencia BETWEEN ${dia0}::date AND ${dia1}::date`);
    return dec(r!.total.toString());
  }

  private async contasComissaoCompetencia(tx: Tx, dia0: string, dia1: string): Promise<number> {
    const [r] = await tx.$queryRaw<Array<{ n: bigint }>>(Prisma.sql`
      SELECT COUNT(*) AS n
        FROM titulos_pagar t
        JOIN categorias_financeiras c ON c.id = t.categoria_id
       WHERE t.situacao <> 'CANCELADO' AND c.chave_sistema = ${CHAVE_COMISSAO}
         AND t.data_competencia BETWEEN ${dia0}::date AND ${dia1}::date`);
    return Number(r?.n ?? 0);
  }

  // ---------- Caixa ----------

  /** Parte do recebido no mês que é mão de obra: cada baixa pela razão MO ÷ (peças + MO) da OS; balcão é só peça. */
  private async recebidoServicos(tx: Tx, dia0: string, dia1: string): Promise<D> {
    const [r] = await tx.$queryRaw<Array<{ total: D }>>(Prisma.sql`
      SELECT COALESCE(SUM(b.valor * o.total_mao_obra / NULLIF(o.total_pecas + o.total_mao_obra, 0)), 0) AS total
        FROM baixas_titulo b
        JOIN titulos_receber t ON t.id = b.titulo_id
        JOIN ordens_servico o ON o.id = t.ordem_servico_id
       WHERE b.estornada_em IS NULL
         AND b.data_pagamento BETWEEN ${dia0}::date AND ${dia1}::date`);
    return dec(r!.total.toString());
  }

  /** Contas pagas no mês (baixas não estornadas, valor + ajuste), por categoria; a de comissões vira CS. */
  private async despesasCaixa(tx: Tx, dia0: string, dia1: string): Promise<CategoriaValor[]> {
    const rows = await tx.$queryRaw<Array<{ id: string; titulo: string; grupo: GrupoDre | null; total: D }>>(Prisma.sql`
      SELECT c.id, c.titulo,
             COALESCE(c.grupo_dre::text, CASE WHEN c.chave_sistema IN (${CHAVE_FORNECEDOR_PECAS}, ${CHAVE_IMPOSTOS}) THEN 'OPERACIONAL' END) AS grupo,
             SUM(b.valor + b.ajuste) AS total
        FROM baixas_pagar b
        JOIN titulos_pagar t ON t.id = b.titulo_id
        JOIN categorias_financeiras c ON c.id = t.categoria_id
       WHERE b.estornada_em IS NULL
         AND c.chave_sistema IS DISTINCT FROM ${CHAVE_COMISSAO}
         AND b.data_pagamento BETWEEN ${dia0}::date AND ${dia1}::date
       GROUP BY c.id, c.titulo, c.grupo_dre, c.chave_sistema
       ORDER BY c.titulo, c.id`);
    return rows.map((r) => ({ id: r.id, titulo: r.titulo, grupo: r.grupo, tipo: 'DESPESA', valor: dec(r.total.toString()) }));
  }

  private async comissoesPagas(tx: Tx, dia0: string, dia1: string): Promise<D> {
    const [r] = await tx.$queryRaw<Array<{ total: D }>>(Prisma.sql`
      SELECT COALESCE(SUM(b.valor + b.ajuste), 0) AS total
        FROM baixas_pagar b
        JOIN titulos_pagar t ON t.id = b.titulo_id
        JOIN categorias_financeiras c ON c.id = t.categoria_id
       WHERE b.estornada_em IS NULL AND c.chave_sistema = ${CHAVE_COMISSAO}
         AND b.data_pagamento BETWEEN ${dia0}::date AND ${dia1}::date`);
    return dec(r!.total.toString());
  }

  // ---------- Cadastro ----------

  /** Categorias de despesa e receita (não excluídas, exceto a de comissões) sem grupo do DRE. */
  private async categoriasSemGrupo(tx: Tx): Promise<number> {
    // As marcadas de compra de peças e impostos não dependem de grupo (K1): em competência a marca decide e no caixa
    // valem como operacional. Fora da contagem nos dois regimes.
    const ignorar = [CHAVE_COMISSAO, CHAVE_FORNECEDOR_PECAS, CHAVE_IMPOSTOS];
    const [r] = await tx.$queryRaw<Array<{ n: bigint }>>(Prisma.sql`
      SELECT COUNT(*) AS n FROM categorias_financeiras
       WHERE deleted_at IS NULL AND grupo_dre IS NULL AND (chave_sistema IS NULL OR chave_sistema NOT IN (${Prisma.join(ignorar)}))`);
    return Number(r?.n ?? 0);
  }

  private async haCategoriaComissao(tx: Tx): Promise<boolean> {
    const [r] = await tx.$queryRaw<Array<{ n: bigint }>>(Prisma.sql`
      SELECT COUNT(*) AS n FROM categorias_financeiras WHERE chave_sistema = ${CHAVE_COMISSAO} AND deleted_at IS NULL`);
    return Number(r?.n ?? 0) > 0;
  }
}

type Linha = DreLinhaDTO;
