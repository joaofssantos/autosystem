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

/** Mesma regra da OS para a venda de balcão: primeira instrução da transação que mexe na venda. */
export async function travarVenda(tx: DbClient, vendaId: string): Promise<void> {
  await tx.$queryRaw`SELECT id FROM vendas WHERE id = ${vendaId} FOR UPDATE`;
}

/** Trava o dono (OS ou venda) de um título — a ordem de travas do financeiro é dono → título. */
export async function travarDonoDoTitulo(
  tx: DbClient,
  dono: { ordemServicoId: string | null; vendaId: string | null },
): Promise<void> {
  if (dono.ordemServicoId) await travarOs(tx, dono.ordemServicoId);
  else if (dono.vendaId) await travarVenda(tx, dono.vendaId);
}

export async function travarTitulo(tx: DbClient, tituloId: string): Promise<void> {
  await tx.$queryRaw`SELECT id FROM titulos_receber WHERE id = ${tituloId} FOR UPDATE`;
}

export async function contarPagamentosAtivos(tx: DbClient, osId: string): Promise<number> {
  return tx.pagamentoOs.count({ where: { ordemServicoId: osId, status: 'ATIVO' } });
}
