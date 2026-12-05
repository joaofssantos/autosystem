import type { PrismaClient } from '@prisma/client';
import { Queue, Worker } from 'bullmq';

import { redis } from '../lib/redis.js';
import { falharSeAlgumTenantFalhou, paraCadaTenant } from '../lib/prisma-tenant.js';

// Rodadas agendadas (cron) que passam por TODOS os tenants.
//
// Por que existe (j-20261205-bv, rodada 2): o código antigo agendava com `queue.add(nome, data,
// { repeat })`. O BullMQ guarda esse repetível no Redis e copia `data` em toda repetição; a chave do
// repeat não inclui `data`, então um `add` novo com `data: {}` NÃO substitui o antigo — os dois
// convivem e o antigo segue mandando `{ tenantSchema: <antigo> }` para sempre. Por isso:
//   1) o boot remove qualquer repetível/agendador da fila que não seja o oficial e faz upsert do
//      oficial (`upsertJobScheduler`, idempotente entre boots); e
//   2) o processador IGNORA `job.data` — uma rodada agendada sempre itera todos os tenants.

/** Uma rodada agendada não carrega dados: o tenant nunca vem de `data`. */
export type RodadaGlobalJobData = Record<string, never>;

export type ResultadoRodada<T> = Array<{ schema: string; resultado: T }>;

/** Agenda a rodada (idempotente) e remove repetíveis antigos/estranhos da fila. */
export async function agendarRodadaGlobal(
  queue: Queue,
  opts: { schedulerId: string; nomeJob: string; pattern: string },
) {
  for (const s of await queue.getJobSchedulers()) {
    if (s.key !== opts.schedulerId) await queue.removeJobScheduler(s.key);
  }
  await queue.upsertJobScheduler(opts.schedulerId, { pattern: opts.pattern }, { name: opts.nomeJob, data: {} });
}

/** Executa a rodada em todos os tenants. `job.data` é ignorado de propósito (ver topo do arquivo). */
export async function executarRodadaGlobal<T>(
  nome: string,
  fn: (prisma: PrismaClient, schema: string) => Promise<T>,
): Promise<ResultadoRodada<T>> {
  const res = await paraCadaTenant(fn, { nome });
  falharSeAlgumTenantFalhou(nome, res);
  return res.ok.map((o) => ({ schema: o.schema, resultado: o.resultado }));
}

/** Agenda a rodada e sobe o worker que a processa. Devolve o worker (para fechar em testes). */
export async function registrarRodadaGlobal<T>(opts: {
  queue: Queue;
  schedulerId: string;
  nomeJob: string;
  pattern: string;
  fn: (prisma: PrismaClient, schema: string) => Promise<T>;
}) {
  await agendarRodadaGlobal(opts.queue, opts);
  return new Worker(opts.queue.name, () => executarRodadaGlobal(opts.queue.name, opts.fn), { connection: redis });
}
