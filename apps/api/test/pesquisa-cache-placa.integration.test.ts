import { QueueEvents } from 'bullmq';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';

import { sufixo, placaUnica } from './helpers/api.js';

// O cache de placa no Redis é global de propósito: só pode conter o dado externo da placa/FIPE,
// nunca algo da oficina que consultou. Este teste trava essa garantia.

const PERMITIDOS = ['chassi', 'motor', 'combustivel', 'fonte', 'consultadoEm', 'fipe'];

let app: FastifyInstance;

beforeAll(async () => {
  app = (await import('../src/server.js')).app;
  await app.ready();
});
afterAll(async () => {
  await app?.close();
});

describe('cache global de placa', () => {
  it('guarda só dados públicos da placa, nada da oficina', async () => {
    const { redis, cacheGet, CACHE_KEYS } = await import('../src/lib/redis.js');
    const { pesquisaVeiculoQueue } = await import('../src/jobs/pesquisa-veiculo.job.js');
    const placa = placaUnica();
    const eventos = new QueueEvents('pesquisa-veiculo', { connection: redis.duplicate() });
    await eventos.waitUntilReady();
    const marca = `oficina-${sufixo()}`;
    const job = await pesquisaVeiculoQueue.add('consultar-placa', { placa, tenantSchema: 'public', veiculoId: null, userId: marca });
    await job.waitUntilFinished(eventos, 15000);
    await eventos.close();

    const guardado = await cacheGet<Record<string, unknown>>(CACHE_KEYS.veiculoByPlaca(placa));
    expect(guardado).not.toBeNull();
    expect(Object.keys(guardado!).filter((k) => !PERMITIDOS.includes(k))).toEqual([]);
    expect(JSON.stringify(guardado)).not.toContain(marca);
  }, 30000);
});
