import { Queue, Worker } from 'bullmq';

import { redis } from '../lib/redis.js';
import { getPrismaClient } from '../lib/prisma-tenant.js';
import { gerarRecorrencias } from '../modules/financeiro/pagar.service.js';

type RecorrenciaDespesasJobData = { tenantSchema: string };

export const recorrenciaDespesasQueue = new Queue<RecorrenciaDespesasJobData>('recorrencia-despesas', {
  connection: redis,
});

// Diário: mantém as próximas ocorrências das despesas recorrentes sem fim (idempotente).
export async function registerRecorrenciaDespesasJob() {
  const tenantSchema = process.env.DEV_TENANT_SCHEMA ?? process.env.DATABASE_SCHEMA ?? 'oficina_dev';

  await recorrenciaDespesasQueue.add('gerar', { tenantSchema }, { repeat: { pattern: '0 3 * * *' } });

  new Worker<RecorrenciaDespesasJobData>(
    'recorrencia-despesas',
    async (job) => {
      await gerarRecorrencias(getPrismaClient(job.data.tenantSchema));
    },
    { connection: redis },
  );
}
