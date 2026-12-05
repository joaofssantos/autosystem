import { Queue } from 'bullmq';

import { redis } from '../lib/redis.js';
import { paraCadaTenant } from '../lib/prisma-tenant.js';
import { gerarRecorrencias } from '../modules/financeiro/pagar.service.js';
import { registrarRodadaGlobal, type RodadaGlobalJobData } from './agendamento.js';

export const recorrenciaDespesasQueue = new Queue<RodadaGlobalJobData>('recorrencia-despesas', {
  connection: redis,
});

/** Gera as próximas ocorrências em cada tenant (todos, por padrão). Falha de um tenant não para os outros. */
export function processarRecorrencias(opts: { schemas?: string[]; dataHoje?: string } = {}) {
  return paraCadaTenant((prisma) => gerarRecorrencias(prisma, opts.dataHoje), {
    schemas: opts.schemas,
    nome: 'recorrencia-despesas',
  });
}

// Diário: mantém as próximas ocorrências das despesas recorrentes sem fim (idempotente), em todos os tenants.
export function registerRecorrenciaDespesasJob() {
  return registrarRodadaGlobal({
    queue: recorrenciaDespesasQueue,
    schedulerId: 'recorrencia-despesas-diaria',
    nomeJob: 'gerar',
    pattern: '0 3 * * *',
    fn: (prisma) => gerarRecorrencias(prisma),
  });
}
