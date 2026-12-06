import { Prisma, type PrismaClient } from '@prisma/client';
import { NotFoundError } from '../../lib/errors.js';
import { custoCompraOsSql, QUANDO_OS } from './cmv-compra-os.js';
import { dec, fmt, hoje } from '../financeiro/financeiro.money.js';
import type { FaturamentoPorTipoDTO } from '@oficina/shared';
import type { ClientesQuery, DreQuery, EstoqueQuery, FinanceiroQuery, ProdutividadeQuery } from './relatorios.schema.js';

function dataCalendarioSP(valor: string, sufixoSoData: string): string {
  if (/^\d{4}-\d{2}-\d{2}/.test(valor) && valor.endsWith(sufixoSoData) && valor.length === 10 + sufixoSoData.length) {
    return valor.slice(0, 10);
  }
  return hoje(new Date(valor));
}

export class RelatoriosService {
  constructor(private prisma: PrismaClient) {}

  private toNumber(value: Prisma.Decimal | null | undefined): number {
    if (!value) return 0;
    return value.toNumber();
  }

  async produtividade(params: ProdutividadeQuery) {
    const de = new Date(params.de);
    const ate = new Date(params.ate);
    const funcionarioId = params.funcionarioId ?? null;

    const rows = await this.prisma.$queryRaw<
      Array<{
        id: string;
        nome: string;
        total_os: bigint;
        receita_total: Prisma.Decimal;
        receita_mao_obra: Prisma.Decimal;
        total_comissoes: Prisma.Decimal;
      }>
    >`
      WITH itens AS (
        -- Só itens de OS entregue/faturada no período (INNER JOIN: OS fora do filtro não soma).
        SELECT
          i.funcionario_id,
          COUNT(DISTINCT os.id) AS total_os,
          SUM(i.total) AS receita_total,
          SUM(CASE WHEN i.tipo = 'MAO_OBRA' THEN i.total ELSE 0 END) AS receita_mao_obra
        FROM os_itens i
        JOIN ordens_servico os ON os.id = i.ordem_servico_id
        WHERE (os.status = 'ENTREGUE' OR os.faturada_em IS NOT NULL)
          AND os.status <> 'CANCELADA'
          AND COALESCE(os.faturada_em, os.entregue_em) BETWEEN ${de} AND ${ate}
          AND os.deleted_at IS NULL
          AND i.aprovado
        GROUP BY i.funcionario_id
      ),
      comissoes_periodo AS (
        -- Agregadas à parte: juntar linha a linha com os itens multiplicaria os dois lados.
        SELECT funcionario_id, SUM(valor_calculado) AS total_comissoes
        FROM comissoes
        WHERE created_at BETWEEN ${de} AND ${ate}
          -- Produtividade de mão de obra: só comissões de OS (a de venda de balcão fica fora — D-W111-8).
          AND ordem_servico_id IS NOT NULL
        GROUP BY funcionario_id
      )
      SELECT
        f.id,
        f.nome,
        COALESCE(itens.total_os, 0) AS total_os,
        COALESCE(itens.receita_total, 0) AS receita_total,
        COALESCE(itens.receita_mao_obra, 0) AS receita_mao_obra,
        COALESCE(c.total_comissoes, 0) AS total_comissoes
      FROM funcionarios f
      LEFT JOIN itens ON itens.funcionario_id = f.id
      LEFT JOIN comissoes_periodo c ON c.funcionario_id = f.id
      WHERE f.deleted_at IS NULL
        AND (${funcionarioId}::text IS NULL OR f.id = ${funcionarioId}::text)
      ORDER BY receita_total DESC;
    `;

    return {
      data: rows.map((r) => ({
        id: r.id,
        nome: r.nome,
        totalOs: Number(r.total_os),
        receitaTotal: r.receita_total.toNumber(),
        receitaMaoObra: r.receita_mao_obra.toNumber(),
        totalComissoes: r.total_comissoes.toNumber(),
      })),
    };
  }

  async financeiro(params: FinanceiroQuery) {
    const de = new Date(params.de);
    const ate = new Date(params.ate);
    // "Recebido no período" compara datas de calendário no fuso da oficina (A6): `de`/`ate` só com data
    // (que o schema expande para 00:00Z / 23:59:59.999Z) valem como o dia informado; instantes com hora
    // viram o dia correspondente em America/Sao_Paulo.
    const deData = dataCalendarioSP(params.de, 'T00:00:00.000Z');
    const ateData = dataCalendarioSP(params.ate, 'T23:59:59.999Z');

    const row = await this.prisma.$queryRaw<
      Array<{
        total: Prisma.Decimal;
        pecas: Prisma.Decimal;
        mao_obra: Prisma.Decimal;
        descontos: Prisma.Decimal;
        os_count: bigint;
        custo_mercadorias: Prisma.Decimal;
        recebido: Prisma.Decimal;
      }>
    >`
      WITH receita AS (
        SELECT
          COALESCE(SUM(total), 0) AS total,
          COALESCE(SUM(total_pecas), 0) AS pecas,
          COALESCE(SUM(total_mao_obra), 0) AS mao_obra,
          -- desconto é fração 0–1 aplicada sobre (peças + mão de obra) — ver OsService.recalcularTotais
          COALESCE(SUM(desconto * (total_pecas + total_mao_obra)), 0) AS descontos,
          COUNT(*) AS os_count
        FROM ordens_servico
        -- Receita reconhecida no faturamento; sem faturar, na entrega (uma vez só por OS).
        WHERE (status = 'ENTREGUE' OR faturada_em IS NOT NULL)
          AND status <> 'CANCELADA'
          AND COALESCE(faturada_em, entregue_em) BETWEEN ${de} AND ${ate}
          AND deleted_at IS NULL
      ),
      custo_pecas AS (
        -- CMV pela data de faturamento/entrega da OS (J2), nunca pela da baixa de estoque; cancelada/excluída saem.
        SELECT COALESCE(SUM(m.custo * m.quantidade), 0)
               -- W3-A: + custo das peças COMPRA_OS (mesma consulta do DRE: cmv-compra-os.ts)
               + (${custoCompraOsSql((q) => Prisma.sql`${q} BETWEEN ${de} AND ${ate}`)}) AS custo_mercadorias
        FROM movimentacoes_estoque m
        JOIN ordens_servico o ON o.id = m.os_id
        WHERE m.tipo = 'SAIDA'
          AND (o.status = 'ENTREGUE' OR o.faturada_em IS NOT NULL)
          AND o.status <> 'CANCELADA'
          AND o.deleted_at IS NULL
          AND COALESCE(o.faturada_em, o.entregue_em) BETWEEN ${de} AND ${ate}
      ),
      -- Regime de caixa: baixas de títulos (não estornadas) com data de pagamento no período.
      -- data_pagamento é data de calendário; o período é comparado pelas datas (UTC) de de/ate.
      recebido AS (
        SELECT COALESCE(SUM(b.valor), 0) AS recebido
        FROM baixas_titulo b
        WHERE b.estornada_em IS NULL
          AND b.data_pagamento BETWEEN ${deData}::date AND ${ateData}::date
      )
      SELECT r.*, cp.custo_mercadorias, rc.recebido FROM receita r, custo_pecas cp, recebido rc;
    `;

    const r = row[0]!;
    const total = r.total.toNumber();
    const osCount = Number(r.os_count);
    const ticketMedio = osCount ? total / osCount : 0;

    return {
      data: {
        faturamentoTotal: total,
        pecas: r.pecas.toNumber(),
        maoObra: r.mao_obra.toNumber(),
        descontos: r.descontos.toNumber(),
        custoMercadorias: r.custo_mercadorias.toNumber(),
        osConcluidas: osCount,
        ticketMedio,
        // Novo (financeiro mínimo): regime de caixa. Os campos acima seguem por competência (faturamento, ou entrega se não faturada).
        recebidoNoPeriodo: r.recebido.toNumber(),
      },
    };
  }

  /**
   * W3-B / D-W3B-5 — faturamento por tipo de OS. UMA consulta, a mesma regra de data do J2 (receita reconhecida no
   * faturamento; sem faturar, na entrega — `QUANDO_OS`), com cancelada e excluída fora. O `total` da OS já exclui os
   * itens reprovados (W1-7). Sem custo nem margem. "Sem tipo" é a linha com `tipoId` nulo; tipo inativo continua aparecendo.
   */
  async faturamentoPorTipo(params: FinanceiroQuery): Promise<{ data: FaturamentoPorTipoDTO }> {
    const de = new Date(params.de);
    const ate = new Date(params.ate);
    const rows = await this.prisma.$queryRaw<
      Array<{ tipo_id: string | null; nome: string | null; ativo: boolean | null; quantidade: bigint; total: Prisma.Decimal }>
    >`
      SELECT o.tipo_os_id AS tipo_id, t.nome, t.ativo, COUNT(*)::bigint AS quantidade, COALESCE(SUM(o.total), 0) AS total
        FROM ordens_servico o
        LEFT JOIN tipos_os t ON t.id = o.tipo_os_id
       WHERE (o.status = 'ENTREGUE' OR o.faturada_em IS NOT NULL)
         AND o.status <> 'CANCELADA'
         AND o.deleted_at IS NULL
         AND ${QUANDO_OS} BETWEEN ${de} AND ${ate}
       GROUP BY o.tipo_os_id, t.nome, t.ativo
       ORDER BY COALESCE(SUM(o.total), 0) DESC, t.nome ASC NULLS LAST
    `;
    const linhas = rows.map((r) => ({
      tipoId: r.tipo_id,
      nome: r.tipo_id ? (r.nome ?? '—') : 'Sem tipo',
      ativo: r.tipo_id ? r.ativo : null,
      quantidade: Number(r.quantidade),
      total: fmt(dec(r.total)),
    }));
    const total = rows.reduce((a, r) => a.plus(dec(r.total)), dec(0));
    return { data: { linhas, totais: { quantidade: linhas.reduce((a, l) => a + l.quantidade, 0), total: fmt(total) } } };
  }

  async dre(params: DreQuery) {
    const de = new Date(params.de);
    const ate = new Date(params.ate);

    const rows = await this.prisma.$queryRaw<
      Array<{
        bruto_pecas: Prisma.Decimal;
        bruto_mao_obra: Prisma.Decimal;
        bruto_vendas: Prisma.Decimal;
        receita_liquida: Prisma.Decimal;
        descontos_concedidos: Prisma.Decimal;
        custo_mercadorias: Prisma.Decimal | null;
        lucro_bruto: Prisma.Decimal | null;
        margem_percent: Prisma.Decimal | null;
      }>
    >`
      WITH receita AS (
        SELECT
          COALESCE(SUM(total_pecas), 0)    AS bruto_pecas,
          COALESCE(SUM(total_mao_obra), 0) AS bruto_mao_obra,
          COALESCE(SUM(total), 0)          AS receita_liquida,
          -- desconto é fração 0–1 aplicada sobre (peças + mão de obra) — ver OsService.recalcularTotais
          COALESCE(SUM(desconto * (total_pecas + total_mao_obra)), 0) AS descontos_concedidos
        FROM ordens_servico
        -- Receita reconhecida no faturamento; sem faturar, na entrega (uma vez só por OS).
        WHERE (status = 'ENTREGUE' OR faturada_em IS NOT NULL)
          AND status <> 'CANCELADA'
          AND COALESCE(faturada_em, entregue_em) BETWEEN ${de} AND ${ate}
          AND deleted_at IS NULL
      ),
      -- Venda de balcão (W1-11): receita "Vendas" pela data de finalização; cancelada sai.
      receita_vendas AS (
        SELECT
          COALESCE(SUM(total_bruto), 0) AS bruto_vendas,
          COALESCE(SUM(total), 0) AS liquido_vendas,
          COALESCE(SUM(total_bruto - total), 0) AS descontos
        FROM vendas
        WHERE situacao = 'FINALIZADA'
          AND finalizada_em BETWEEN ${de} AND ${ate}
          AND deleted_at IS NULL
      ),
      custo_pecas AS (
        -- J2: CMV pela data de faturamento/entrega da OS; cancelada e excluída saem.
        SELECT COALESCE(SUM(m.custo * m.quantidade), 0)
               -- W3-A: + custo das peças COMPRA_OS (mesma consulta do DRE: cmv-compra-os.ts)
               + (${custoCompraOsSql((q) => Prisma.sql`${q} BETWEEN ${de} AND ${ate}`)}) AS custo_total
        FROM movimentacoes_estoque m
        JOIN ordens_servico o ON o.id = m.os_id
        WHERE m.tipo = 'SAIDA'
          AND (o.status = 'ENTREGUE' OR o.faturada_em IS NOT NULL)
          AND o.status <> 'CANCELADA'
          AND o.deleted_at IS NULL
          AND COALESCE(o.faturada_em, o.entregue_em) BETWEEN ${de} AND ${ate}
      ),
      -- CMV da venda: saídas ligadas a venda FINALIZADA (a cancelada devolve o estoque e sai do CMV).
      custo_vendas AS (
        SELECT COALESCE(SUM(m.custo * m.quantidade), 0) AS custo_total
        FROM movimentacoes_estoque m
        JOIN vendas v ON v.id = m.venda_id
        WHERE m.tipo = 'SAIDA'
          AND v.situacao = 'FINALIZADA'
          AND v.deleted_at IS NULL
          AND v.finalizada_em BETWEEN ${de} AND ${ate}
      )
      SELECT
        r.bruto_pecas,
        r.bruto_mao_obra,
        vd.bruto_vendas,
        (r.receita_liquida + vd.liquido_vendas) AS receita_liquida,
        (r.descontos_concedidos + vd.descontos) AS descontos_concedidos,
        (cp.custo_total + cv.custo_total) AS custo_mercadorias,
        (r.receita_liquida + vd.liquido_vendas - cp.custo_total - cv.custo_total) AS lucro_bruto,
        ROUND(((r.receita_liquida + vd.liquido_vendas - cp.custo_total - cv.custo_total)
          / NULLIF(r.receita_liquida + vd.liquido_vendas, 0)) * 100, 2) AS margem_percent
      FROM receita r, receita_vendas vd, custo_pecas cp, custo_vendas cv;
    `;

    const d = rows[0]!;
    return {
      data: {
        brutoPecas: d.bruto_pecas.toNumber(),
        brutoMaoObra: d.bruto_mao_obra.toNumber(),
        /** Venda de balcão finalizada no período, antes do desconto geral (que entra em descontosConcedidos). */
        brutoVendas: d.bruto_vendas.toNumber(),
        receitaLiquida: d.receita_liquida.toNumber(),
        descontosConcedidos: d.descontos_concedidos.toNumber(),
        custoMercadorias: this.toNumber(d.custo_mercadorias),
        lucroBruto: this.toNumber(d.lucro_bruto),
        margemPercent: this.toNumber(d.margem_percent),
      },
    };
  }

  async estoque(params: EstoqueQuery) {
    const de = new Date(params.de);
    const ate = new Date(params.ate);
    const categoria = params.categoria ?? null;

    const rows = await this.prisma.$queryRaw<
      Array<{
        id: string;
        nome: string;
        categoria: string;
        saldo_atual: Prisma.Decimal;
        quantidade_movimentada: Prisma.Decimal;
        num_movimentacoes: bigint;
        indice_giro: Prisma.Decimal | null;
      }>
    >`
      WITH giro AS (
        SELECT
          p.id,
          p.nome,
          p.categoria,
          p.estoque                              AS saldo_atual,
          COALESCE(SUM(m.quantidade), 0)         AS quantidade_movimentada,
          COUNT(m.id)                            AS num_movimentacoes,
          ROUND(COALESCE(SUM(m.quantidade), 0) /
            NULLIF(p.estoque, 0), 2)             AS indice_giro
        FROM produtos p
        LEFT JOIN movimentacoes_estoque m ON m.produto_id = p.id
          AND m.tipo = 'SAIDA'
          AND m.created_at BETWEEN ${de} AND ${ate}
        WHERE p.deleted_at IS NULL AND p.ativo = true
          AND (${categoria}::text IS NULL OR p.categoria::text = ${categoria}::text)
        GROUP BY p.id, p.nome, p.categoria, p.estoque
      )
      SELECT * FROM giro
      ORDER BY quantidade_movimentada DESC
      LIMIT 200;
    `;

    const criticos = (await this.prisma.produto.findMany({
      where: { deletedAt: null, ativo: true },
      select: { id: true, nome: true, estoque: true, estoqueMinimo: true, categoria: true },
    })).filter((p) => p.estoque.lte(p.estoqueMinimo));

    return {
      data: {
        giro: rows.map((r) => ({
          id: r.id,
          nome: r.nome,
          categoria: r.categoria,
          saldoAtual: r.saldo_atual.toNumber(),
          quantidadeMovimentada: r.quantidade_movimentada.toNumber(),
          numMovimentacoes: Number(r.num_movimentacoes),
          indiceGiro: r.indice_giro ? r.indice_giro.toNumber() : null,
        })),
        alertas: criticos.map((p) => ({
          id: p.id,
          nome: p.nome,
          categoria: p.categoria,
          estoque: p.estoque.toNumber(),
          estoqueMinimo: p.estoqueMinimo.toNumber(),
        })),
      },
    };
  }

  async clientes(params: ClientesQuery) {
    const de = new Date(params.de);
    const ate = new Date(params.ate);
    const inativosDias = params.inativosDias;
    const limiteInativo = new Date(Date.now() - inativosDias * 24 * 60 * 60 * 1000);

    const rows = await this.prisma.$queryRaw<
      Array<{
        id: string;
        nome: string;
        total_os: bigint;
        receita_total: Prisma.Decimal;
        ultima_visita: Date | null;
      }>
    >`
      WITH base AS (
        SELECT
          c.id,
          c.nome,
          os.id as os_id,
          COALESCE(os.entregue_em, os.faturada_em) as entregue_em,
          os.total as total
        FROM clientes c
        LEFT JOIN ordens_servico os ON os.cliente_id = c.id
          AND (os.status = 'ENTREGUE' OR os.faturada_em IS NOT NULL)
          AND os.status <> 'CANCELADA'
          AND COALESCE(os.faturada_em, os.entregue_em) BETWEEN ${de} AND ${ate}
          AND os.deleted_at IS NULL
        WHERE c.deleted_at IS NULL
      )
      SELECT
        id,
        nome,
        COUNT(DISTINCT os_id) AS total_os,
        COALESCE(SUM(total), 0) AS receita_total,
        MAX(entregue_em) AS ultima_visita
      FROM base
      GROUP BY id, nome
      ORDER BY receita_total DESC
      LIMIT 200;
    `;

    const inativos = rows.filter((r) => !r.ultima_visita || r.ultima_visita.getTime() < limiteInativo.getTime());

    return {
      data: {
        ranking: rows.map((r) => ({
          id: r.id,
          nome: r.nome,
          totalOs: Number(r.total_os),
          receitaTotal: r.receita_total.toNumber(),
          ultimaVisita: r.ultima_visita ? r.ultima_visita.toISOString() : null,
        })),
        inativos: inativos.map((r) => ({
          id: r.id,
          nome: r.nome,
          ultimaVisita: r.ultima_visita ? r.ultima_visita.toISOString() : null,
        })),
      },
    };
  }

  async historicoVeiculo(veiculoId: string) {
    const veiculo = await this.prisma.veiculo.findFirst({
      where: { id: veiculoId, deletedAt: null },
      include: { cliente: true },
    });
    if (!veiculo) throw new NotFoundError('Veículo não encontrado');

    const os = await this.prisma.ordemServico.findMany({
      where: { veiculoId, deletedAt: null },
      orderBy: { createdAt: 'desc' },
      include: {
        itens: true,
        grupos: true,
      },
    });

    return { data: { veiculo, os } };
  }
}
