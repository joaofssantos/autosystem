import type { Prisma, PrismaClient } from '@prisma/client';

type DbClient = Prisma.TransactionClient | PrismaClient;

/**
 * Trava a linha da OS até o fim da transação (`SELECT … FOR UPDATE`).
 *
 * Deve ser a PRIMEIRA instrução de toda transação que mexe no total da OS ou nos pagamentos dela:
 * se outra escrita viesse antes (ex.: INSERT em os_itens, que pega FOR KEY SHARE na OS pela FK), duas
 * transações concorrentes poderiam se travar mutuamente (deadlock). Travar de novo na mesma transação
 * é inócuo. Fora de uma transação não protege nada.
 */
export async function travarOs(tx: DbClient, osId: string): Promise<void> {
  await tx.$queryRaw`SELECT id FROM ordens_servico WHERE id = ${osId} FOR UPDATE`;
}

export async function travarTitulo(tx: DbClient, tituloId: string): Promise<void> {
  await tx.$queryRaw`SELECT id FROM titulos_receber WHERE id = ${tituloId} FOR UPDATE`;
}

export async function contarPagamentosAtivos(tx: DbClient, osId: string): Promise<number> {
  return tx.pagamentoOs.count({ where: { ordemServicoId: osId, status: 'ATIVO' } });
}
