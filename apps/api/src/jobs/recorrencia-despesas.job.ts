import { Queue, Worker } from 'bullmq';

import { redis } from '../lib/redis.js';
import { falharSeAlgumTenantFalhou, getPrismaClient, paraCadaTenant } from '../lib/prisma-tenant.js';
import { gerarRecorrencias } from '../modules/financeiro/pagar.service.js';

// `tenantSchema` ausente = rodada agendada para todos os tenants.
type RecorrenciaDespesasJobData = { tenantSchema?: string };

export const recorrenciaDespesasQueue = new Queue<RecorrenciaDespesasJobData>('recorrencia-despesas', {
  connection: redis,
});

/** Gera as próximas ocorrências em cada tenant (todos, por padrão). Falha de um tenant não para os outros. */
export function processarRecorrencias(opts: { schemas?: string[]; dataHoje?: string } = {}) {
  return paraCadaTenant((prisma) => gerarRecorrencias(prisma, opts.dataHoje), {
    schemas: opts.schemas,
    nome: 'recorrencia-despesas',
  });
}

// Diário: mantém as próximas ocorrências das despesas recorrentes sem fim (idempotente).
export async function registerRecorrenciaDespesasJob() {
  await recorrenciaDespesasQueue.add('gerar', {}, { repeat: { pattern: '0 3 * * *' } });

  new Worker<RecorrenciaDespesasJobData>(
    'recorrencia-despesas',
    async (job) => {
      if (job.data.tenantSchema) return gerarRecorrencias(getPrismaClient(job.data.tenantSchema));
      const res = await processarRecorrencias();
      falharSeAlgumTenantFalhou('recorrencia-despesas', res);
      return res.ok.map((o) => ({ schema: o.schema, geradas: o.resultado }));
    },
    { connection: redis },
  );
}
