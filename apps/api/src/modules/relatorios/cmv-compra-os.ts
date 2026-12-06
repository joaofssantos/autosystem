import { Prisma } from '@prisma/client';

// W3-A / D-W3A-5 — custo das peças COMPRADAS PARA A OS (origem COMPRA_OS) no CMV. É a ÚNICA definição:
// DRE por competência (dre.service), relatório financeiro e DRE legado (relatorios.service) usam estas consultas.
//
// Regras (as mesmas do CMV de estoque, J2):
//  - só OS entregue ou faturada, nunca cancelada nem excluída;
//  - o período vale pela data de FATURAMENTO (ou, sem faturar, a de ENTREGA) da OS — nunca a da compra;
//  - item reprovado (W1-7) fica fora; custo nulo (pendente) entra com 0 no valor e é contado à parte (aviso no DRE).
// Indicadores (W2-5) e desempenho (W2-6) são regime de caixa (contas pagas): não calculam CMV; a compra entra quando
// a conta do fornecedor é paga (K1), então não há o que somar ali.

/** Data que reconhece a OS (J2). */
export const QUANDO_OS = Prisma.sql`COALESCE(o.faturada_em, o.entregue_em)`;

const FILTRO_OS = Prisma.sql`i.origem = 'COMPRA_OS' AND i.aprovado
         AND (o.status = 'ENTREGUE' OR o.faturada_em IS NOT NULL) AND o.status <> 'CANCELADA' AND o.deleted_at IS NULL`;

/** Subconsulta escalar: Σ custo_unitario × quantidade dos itens COMPRA_OS cuja OS cai no período (`noPeriodo` recebe a data da OS). */
export function custoCompraOsSql(noPeriodo: (quando: Prisma.Sql) => Prisma.Sql): Prisma.Sql {
  return Prisma.sql`SELECT COALESCE(SUM(i.custo_unitario * i.quantidade), 0)
        FROM os_itens i
        JOIN ordens_servico o ON o.id = i.ordem_servico_id
       WHERE ${FILTRO_OS} AND i.custo_unitario IS NOT NULL
         AND ${noPeriodo(QUANDO_OS)}`;
}

/** Quantos itens COMPRA_OS do período estão sem custo informado (entram com 0 no CMV). */
export function comprasOsSemCustoSql(noPeriodo: (quando: Prisma.Sql) => Prisma.Sql): Prisma.Sql {
  return Prisma.sql`SELECT COUNT(*)
        FROM os_itens i
        JOIN ordens_servico o ON o.id = i.ordem_servico_id
       WHERE ${FILTRO_OS} AND i.custo_unitario IS NULL
         AND ${noPeriodo(QUANDO_OS)}`;
}
