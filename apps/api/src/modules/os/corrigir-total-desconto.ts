import type { PrismaClient } from '@prisma/client';

/**
 * specs/os-total-desconto — correção de dados do bug em que `PUT /os/:id` gravava `desconto` sem
 * recalcular `total`. Alinha `total` à fórmula de OsService.recalcularTotais:
 * `(total_pecas + total_mao_obra) × (1 − desconto)`.
 *
 * Idempotente: só toca OS (não removidas) cujo `total` difere da fórmula; depois do UPDATE nenhuma casa
 * o filtro, então a 2ª execução altera 0 linhas. Retorna o número de OS corrigidas.
 */
export async function corrigirTotalDesconto(prisma: PrismaClient): Promise<number> {
  return prisma.$executeRaw`
    UPDATE ordens_servico
    SET total = (total_pecas + total_mao_obra) * (1 - desconto)
    WHERE deleted_at IS NULL
      AND total IS DISTINCT FROM (total_pecas + total_mao_obra) * (1 - desconto)
  `;
}
