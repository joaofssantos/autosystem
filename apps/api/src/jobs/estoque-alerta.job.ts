import type { PrismaClient } from '@prisma/client';
import { Queue, Worker } from 'bullmq';

import { redis } from '../lib/redis.js';
import { falharSeAlgumTenantFalhou, getPrismaClient, paraCadaTenant } from '../lib/prisma-tenant.js';

// `tenantSchema` ausente = rodada agendada para todos os tenants.
type EstoqueAlertaJobData = {
  tenantSchema?: string;
};

export const estoqueAlertaQueue = new Queue<EstoqueAlertaJobData>('estoque-alerta', {
  connection: redis,
});

/** Alertas de estoque mínimo de UM tenant. */
export async function verificarAlertasEstoque(prisma: PrismaClient, tenantSchema: string) {
  const produtos = await prisma.produto.findMany({
    where: { deletedAt: null, ativo: true },
    select: { id: true, nome: true, unidade: true, estoque: true, estoqueMinimo: true },
  });

  const alertas = produtos.filter((p) => p.estoque.lte(p.estoqueMinimo));
  for (const a of alertas) {
    // eslint-disable-next-line no-console
    console.log(
      `[estoque-alerta] tenant=${tenantSchema} produto=${a.nome} estoque=${a.estoque.toString()} min=${a.estoqueMinimo.toString()} ${a.unidade}`,
    );
  }
  return alertas.length;
}

export async function registerEstoqueAlertaJob() {
  // Agenda diário às 08:00 (cron), para todos os tenants.
  await estoqueAlertaQueue.add('verificar-alertas', {}, { repeat: { pattern: '0 8 * * *' } });

  // Worker local para processar o job e logar alertas.
  // (Notificações WhatsApp serão implementadas no MOD-11.)
  new Worker<EstoqueAlertaJobData>(
    'estoque-alerta',
    async (job) => {
      if (job.data.tenantSchema) {
        return verificarAlertasEstoque(getPrismaClient(job.data.tenantSchema), job.data.tenantSchema);
      }
      const res = await paraCadaTenant((prisma, schema) => verificarAlertasEstoque(prisma, schema), { nome: 'estoque-alerta' });
      falharSeAlgumTenantFalhou('estoque-alerta', res);
    },
    { connection: redis },
  );
}
