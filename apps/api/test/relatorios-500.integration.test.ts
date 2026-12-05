import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';

import { json, makeApi, sufixo, hoje, addDias } from './helpers/api.js';

// GET /relatorios/produtividade e /relatorios/estoque davam 500 (text = uuid; enum = text).

let app: FastifyInstance;
const api = makeApi(() => app);
const periodo = () => `de=${addDias(hoje(), -30)}&ate=${addDias(hoje(), 2)}`;
// Período diferente a cada execução: o relatório é cacheado por 5 min.
const unico = () => `de=2000-01-01T00:00:00.${String(Date.now() % 1000).padStart(3, '0')}Z&ate=${addDias(hoje(), 2)}`;

beforeAll(async () => {
  app = (await import('../src/server.js')).app;
  await app.ready();
});
afterAll(async () => {
  await app?.close();
});

describe('relatórios', () => {
  it('produtividade responde 200, com e sem filtro de funcionário', async () => {
    const f = await api.call('/api/v1/funcionarios', { nome: `Mec ${sufixo()}`, cargo: 'Mecânico' });
    const todos = await api.raw('GET', `/api/v1/relatorios/produtividade?${unico()}`);
    expect(todos.statusCode, todos.payload).toBe(200);
    expect(json(todos).data.map((r: { id: string }) => r.id)).toContain(f.id);

    const um = await api.raw('GET', `/api/v1/relatorios/produtividade?${periodo()}&funcionarioId=${f.id}`);
    expect(um.statusCode, um.payload).toBe(200);
    expect(json(um).data.map((r: { id: string }) => r.id)).toEqual([f.id]);
  });

  it('estoque responde 200, com e sem filtro de categoria', async () => {
    const todos = await api.raw('GET', `/api/v1/relatorios/estoque?${unico()}`);
    expect(todos.statusCode, todos.payload).toBe(200);

    const filtro = await api.raw('GET', `/api/v1/relatorios/estoque?${periodo()}&categoria=FILTRO`);
    expect(filtro.statusCode, filtro.payload).toBe(200);
    for (const r of json(filtro).data.giro) expect(r.categoria).toBe('FILTRO');
  });
});
