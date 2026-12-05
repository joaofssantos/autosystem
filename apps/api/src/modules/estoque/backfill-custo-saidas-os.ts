import type { PrismaClient } from '@prisma/client';

/**
 * Onda 0 (specs/onda0-relatorios/spec.md, R4) — backfill de `movimentacoes_estoque.custo`.
 *
 * Até esta correção, a baixa de estoque feita na entrega da OS era gravada sem `custo`, o que zerava o
 * CMV da DRE/relatório financeiro. Este backfill preenche o custo das saídas geradas por OS
 * (`tipo = 'SAIDA' AND os_id IS NOT NULL AND custo IS NULL`) com o `preco_compra` ATUAL do produto.
 *
 * - É uma APROXIMAÇÃO: usa o custo vigente hoje, não o custo da data da baixa (que não foi registrado).
 * - É idempotente por construção: só toca linhas com `custo IS NULL`; depois de preenchidas, não
 *   casam mais o filtro. Linhas que já tinham custo e saídas manuais (sem `os_id`) nunca são tocadas.
 *
 * Retorna o número de movimentações atualizadas.
 */
export async function backfillCustoSaidasOs(prisma: PrismaClient): Promise<number> {
  return prisma.$executeRaw`
    UPDATE movimentacoes_estoque AS m
    SET custo = p.preco_compra
    FROM produtos AS p
    WHERE m.produto_id = p.id
      AND m.tipo = 'SAIDA'
      AND m.os_id IS NOT NULL
      AND m.custo IS NULL
  `;
}
