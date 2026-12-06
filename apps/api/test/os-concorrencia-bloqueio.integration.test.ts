import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';

import { hoje, json, makeApi } from './helpers/api.js';

// specs/financeiro-minimo/spec.md — CA6b / R6: trava da linha da OS (SELECT … FOR UPDATE) e bloqueio de
// mudança de desconto/itens em OS ENTREGUE ou com pagamento ativo.

let app: FastifyInstance;
const api = makeApi(() => app);

beforeAll(async () => {
  const serverMod = await import('../src/server.js');
  app = serverMod.app;
  await app.ready();
}, 30000);

afterAll(async () => {
  await app.close();
});

describe('CA6b — concorrência em recalcularTotais', () => {
  it('PUT desconto concorrente com POST item termina com o total correto (8 rodadas)', async () => {
    const tipo = await api.criarTipoServico();
    for (let rodada = 0; rodada < 8; rodada += 1) {
      const { osId } = await api.criarOsDe(500);
      const [put, post] = await Promise.all([
        api.raw('PUT', `/api/v1/os/${osId}`, { desconto: 0.2 }),
        api.raw('POST', `/api/v1/os/${osId}/itens`, {
          tipo: 'MAO_OBRA',
          tipoServicoId: tipo.id,
          descricao: 'Concorrente',
          quantidade: 1,
          precoUnitario: 100,
        }),
      ]);
      expect(put.statusCode, put.payload).toBe(200);
      expect(post.statusCode, post.payload).toBe(200);

      const os = await api.buscarOs(osId);
      expect(Number(os.totalMaoObra), `rodada ${rodada}`).toBeCloseTo(600, 2);
      expect(Number(os.total), `rodada ${rodada}`).toBeCloseTo(480, 2);
    }
  });
});

describe('M2 (rodada 2, W1-11) — corrida da última unidade na entrega da OS', () => {
  it('duas OS com 1 un. da mesma peça sobre estoque 1, entregues em paralelo → uma 200, outra 422, estoque 0 (5 rodadas)', async () => {
    for (let rodada = 0; rodada < 5; rodada += 1) {
      const p = await api.call('/api/v1/estoque/produtos', { nome: `Peça corrida ${rodada} ${Date.now()}`, categoria: 'PECA', precoVenda: 10 });
      await api.call('/api/v1/estoque/movimentacoes', { produtoId: p.id, tipo: 'ENTRADA', quantidade: 1 });
      const oss: string[] = [];
      for (let i = 0; i < 2; i += 1) {
        const { osId } = await api.criarOsVazia();
        await api.call(`/api/v1/os/${osId}/itens`, { tipo: 'PECA', produtoId: p.id, descricao: 'Peça', quantidade: 1, precoUnitario: 10 });
        await api.transitar(osId, 'EM_EXECUCAO');
        await api.transitar(osId, 'PRONTA');
        oss.push(osId);
      }
      const [r1, r2] = await Promise.all(
        oss.map((osId) => api.raw('POST', `/api/v1/os/${osId}/status`, { novoStatus: 'ENTREGUE', kmSaida: 1100 })),
      );
      expect([r1!.statusCode, r2!.statusCode].sort(), `rodada ${rodada}`).toEqual([200, 422]);
      const recusada = r1!.statusCode === 422 ? r1! : r2!;
      expect(json(recusada).error.message).toMatch(/Estoque insuficiente/);
      const prod = (await api.get(`/api/v1/estoque/produtos/${p.id}`)).data.produto;
      expect(Number(prod.estoque), `rodada ${rodada}`).toBe(0);
    }
  });
});

describe('R6 — OS ENTREGUE ou com pagamento não aceita mudança de desconto/itens', () => {
  it('OS ENTREGUE: PUT desconto, POST/PUT/DELETE item → 422; observação continua editável', async () => {
    const { osId } = await api.criarOsDe(500);
    const os = await api.buscarOs(osId);
    const itemId = os.itens[0].id as string;
    await api.entregar(osId);

    const desconto = await api.raw('PUT', `/api/v1/os/${osId}`, { desconto: 0.1 });
    expect(desconto.statusCode).toBe(422);
    expect(json(desconto).error.message).toMatch(/entregue/i);

    const tipo = await api.criarTipoServico();
    const add = await api.raw('POST', `/api/v1/os/${osId}/itens`, {
      tipo: 'MAO_OBRA',
      tipoServicoId: tipo.id,
      descricao: 'x',
      quantidade: 1,
      precoUnitario: 10,
    });
    expect(add.statusCode).toBe(422);
    expect((await api.raw('PUT', `/api/v1/os/${osId}/itens/${itemId}`, { quantidade: 2 })).statusCode).toBe(422);
    expect((await api.raw('DELETE', `/api/v1/os/${osId}/itens/${itemId}`)).statusCode).toBe(422);

    const obs = await api.call(`/api/v1/os/${osId}`, { observacoes: 'pós-entrega' }, 'PUT');
    expect(obs.observacoes).toBe('pós-entrega');
    expect(Number((await api.buscarOs(osId)).total)).toBeCloseTo(500, 2);
  });

  it('OS com pagamento ativo: PUT desconto e POST item → 422; após estorno volta a aceitar', async () => {
    const { osId } = await api.criarOsDe(500);
    const pix = await api.formaPix();
    const pagamento = await api.call(`/api/v1/os/${osId}/pagamentos`, {
      formaPagamentoId: pix.id,
      valor: 100,
      efetuadoEm: hoje(),
    });

    const desconto = await api.raw('PUT', `/api/v1/os/${osId}`, { desconto: 0.1 });
    expect(desconto.statusCode).toBe(422);
    expect(json(desconto).error.message).toMatch(/pagamento/i);

    const tipo = await api.criarTipoServico();
    const add = await api.raw('POST', `/api/v1/os/${osId}/itens`, {
      tipo: 'MAO_OBRA',
      tipoServicoId: tipo.id,
      descricao: 'x',
      quantidade: 1,
      precoUnitario: 10,
    });
    expect(add.statusCode).toBe(422);

    await api.call(`/api/v1/os/${osId}/pagamentos/${pagamento.id}/estornar`, {});
    const ok = await api.call(`/api/v1/os/${osId}`, { desconto: 0.1 }, 'PUT');
    expect(Number(ok.total)).toBeCloseTo(450, 2);
  });
});
