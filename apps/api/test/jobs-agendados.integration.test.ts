import { Queue, QueueEvents, type Worker } from 'bullmq';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { migrar } from './helpers/tenants.js';

// B1 (rodada 2 de j-20261205-bv): um repetível criado pelo código antigo (`data: {tenantSchema}`)
// fica no Redis para sempre — o BullMQ copia `data` em cada repetição e a chave do repeat não inclui
// `data`. O boot precisa trocar esse repetível pelo agendador novo e o processador agendado precisa
// IGNORAR `tenantSchema` vindo de `data`: toda rodada agendada passa por todos os tenants.

const T1 = 'tenant_iso_a';
const T2 = 'tenant_iso_b';

const FILAS = [
  { fila: 'recorrencia-despesas', modulo: '../src/jobs/recorrencia-despesas.job.js', registrar: 'registerRecorrenciaDespesasJob', nome: 'gerar' },
  { fila: 'crm-lembretes', modulo: '../src/jobs/crm-lembretes.job.js', registrar: 'registerCrmLembretesJob', nome: 'verificar' },
  { fila: 'estoque-alerta', modulo: '../src/jobs/estoque-alerta.job.js', registrar: 'registerEstoqueAlertaJob', nome: 'verificar-alertas' },
] as const;

function conexao() {
  const url = new URL(process.env.REDIS_URL ?? 'redis://127.0.0.1:6379');
  return { host: url.hostname, port: Number(url.port || 6379), maxRetriesPerRequest: null };
}

const filas: Queue[] = [];
const eventos: QueueEvents[] = [];
const workers: Worker[] = [];

beforeAll(async () => {
  migrar(T1);
  migrar(T2);

  // Estado deixado pelo código antigo: repetível com o tenant gravado em `data`.
  for (const f of FILAS) {
    const q = new Queue(f.fila, { connection: conexao() });
    filas.push(q);
    for (const s of await q.getJobSchedulers()) await q.removeJobScheduler(s.key);
    await q.add(f.nome, { tenantSchema: T1 }, { repeat: { pattern: '0 3 * * *' } });
    const antes = await q.getJobSchedulers();
    expect(antes).toHaveLength(1);
  }

  // Boot do código novo.
  for (const f of FILAS) {
    const mod = await import(f.modulo);
    const w = await mod[f.registrar]();
    if (w) workers.push(w);
  }
}, 120000);

afterAll(async () => {
  await Promise.all(workers.map((w) => w.close()));
  await Promise.all(eventos.map((e) => e.close()));
  await Promise.all(filas.map((q) => q.close()));
  const { redis } = await import('../src/lib/redis.js');
  redis.disconnect();
});

describe('agendamento das rodadas diárias', () => {
  for (const f of FILAS) {
    it(`${f.fila}: o boot troca o repetível antigo por um agendador sem tenant em data`, async () => {
      const q = filas[FILAS.indexOf(f)]!;
      const schedulers = await q.getJobSchedulers();
      expect(schedulers).toHaveLength(1);
      expect(schedulers[0]!.template?.data ?? {}).not.toHaveProperty('tenantSchema');
      const atrasados = await q.getDelayed();
      expect(atrasados.length).toBeGreaterThan(0);
      for (const j of atrasados) expect(j.data).not.toHaveProperty('tenantSchema');
    });

    it(`${f.fila}: boot repetido é idempotente (um agendador só)`, async () => {
      const q = filas[FILAS.indexOf(f)]!;
      const mod = await import(f.modulo);
      const w = await mod[f.registrar]();
      if (w) workers.push(w);
      expect(await q.getJobSchedulers()).toHaveLength(1);
    });

    it(`${f.fila}: job com tenantSchema em data (repetível antigo que escapou) roda em TODOS os tenants`, async () => {
      const q = filas[FILAS.indexOf(f)]!;
      const ev = new QueueEvents(f.fila, { connection: conexao() });
      eventos.push(ev);
      await ev.waitUntilReady();
      const job = await q.add(f.nome, { tenantSchema: T1 });
      const resultado = (await job.waitUntilFinished(ev, 60000)) as Array<{ schema: string }>;
      const schemas = resultado.map((r) => r.schema);
      expect(schemas).toEqual(expect.arrayContaining([T1, T2]));
    }, 90000);
  }
});
