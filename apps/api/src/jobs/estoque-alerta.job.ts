import { Queue, Worker } from 'bullmq';
import { redis } from '../lib/redis.js';
import { getPrismaClient } from '../lib/prisma-tenant.js';

type EstoqueAlertaJobData = {
  tenantSchema: string;
};

export const estoqueAlertaQueue = new Queue<EstoqueAlertaJobData>('estoque-alerta', {
  connection: redis,
});

export async function registerEstoqueAlertaJob() {
  const tenantSchema = process.env.DEV_TENANT_SCHEMA ?? process.env.DATABASE_SCHEMA ?? 'oficina_dev';

  // Agenda diário às 08:00 (cron). Em produção, a iteração por todos tenants virá do schema platform.
  await estoqueAlertaQueue.add(
    'verificar-alertas',
    { tenantSchema },
    { repeat: { pattern: '0 8 * * *' } },
  );

  // Worker local para processar o job e logar alertas.
  // (Notificações WhatsApp serão implementadas no MOD-11.)
  new Worker<EstoqueAlertaJobData>(
    'estoque-alerta',
    async (job) => {
      const prisma = getPrismaClient(job.data.tenantSchema);
      const produtos = await prisma.produto.findMany({
        where: { deletedAt: null, ativo: true },
        select: { id: true, nome: true, unidade: true, estoque: true, estoqueMinimo: true },
      });

      const alertas = produtos.filter((p) => p.estoque.lte(p.estoqueMinimo));
      for (const a of alertas) {
        // eslint-disable-next-line no-console
        console.log(
          `[estoque-alerta] tenant=${job.data.tenantSchema} produto=${a.nome} estoque=${a.estoque.toString()} min=${a.estoqueMinimo.toString()} ${a.unidade}`,
        );
      }
    },
    { connection: redis },
  );
}

