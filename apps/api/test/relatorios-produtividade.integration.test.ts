import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';

import { json, makeApi, sufixo, hoje, addDias } from './helpers/api.js';

// Produtividade não soma OS aberta nem multiplica itens pelas comissões.

let app: FastifyInstance;
const api = makeApi(() => app);

beforeAll(async () => {
  app = (await import('../src/server.js')).app;
  await app.ready();
});
afterAll(async () => {
  await app?.close();
});

describe('produtividade', () => {
  it('só OS entregue/faturada conta, e comissões não inflam', async () => {
    const f = await api.call('/api/v1/funcionarios', {
      nome: `Mec ${sufixo()}`,
      tipoComissao: 'PERCENTUAL',
      percentualComissao: 0.1,
    });
    const entregue = await api.criarOsVazia();
    await api.adicionarMaoObra(entregue.osId, 100, f.id);
    await api.adicionarMaoObra(entregue.osId, 200, f.id);
    await api.entregar(entregue.osId);
    const aberta = await api.criarOsVazia();
    await api.adicionarMaoObra(aberta.osId, 50, f.id);

    const res = await api.raw(
      'GET',
      `/api/v1/relatorios/produtividade?de=${addDias(hoje(), -30)}&ate=${addDias(hoje(), 2)}&funcionarioId=${f.id}`,
    );
    expect(res.statusCode, res.payload).toBe(200);
    expect(json(res).data).toEqual([
      expect.objectContaining({ id: f.id, totalOs: 1, receitaTotal: 300, receitaMaoObra: 300, totalComissoes: 30 }),
    ]);
  });
});
