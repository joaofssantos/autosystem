import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { FastifyInstance } from 'fastify';

import { json, makeApi, sufixo } from './helpers/api.js';
import { migrar } from './helpers/tenants.js';

// W1-12 — precificação na API (j-20261205-id). Dois schemas próprios.

vi.mock('@clerk/backend', () => ({
  async verifyToken(token: string) {
    const [prefixo, role, schema] = String(token).split(':');
    if (prefixo !== 'teste') throw new Error('token inválido (stub de teste)');
    return { sub: `preco-${role}-${schema}`, role, tenantSchema: schema, tenantId: schema };
  },
}));
process.env.CLERK_JWT_KEY = 'chave-falsa-de-teste';

const RUN = sufixo();
const T1 = `tenant_preco_a_${RUN}`;
const T2 = `tenant_preco_b_${RUN}`;

let app: FastifyInstance;
const de = (role: string, schema = T1) => makeApi(() => app, { authorization: `Bearer teste:${role}:${schema}` });
const owner = de('owner');
const manager = de('manager');
const recep = de('receptionist');
const outro = de('owner', T2);

beforeAll(async () => {
  migrar(T1);
  migrar(T2);
  app = (await import('../src/server.js')).app;
  await app.ready();
}, 120000);
afterAll(async () => {
  await app?.close();
});

const status = (res: { statusCode: number; payload: string }, esperado: number) =>
  expect(res.statusCode, res.payload).toBe(esperado);

const novo = (extra: Record<string, unknown> = {}) => ({
  nome: `Peça preço ${sufixo()}`,
  categoria: 'PECA',
  precoCompra: 60,
  ...extra,
});
const criar = (extra: Record<string, unknown> = {}, api = owner) => api.call('/api/v1/estoque/produtos', novo(extra));
const editar = (id: string, body: unknown, api = owner) => api.raw('PUT', `/api/v1/estoque/produtos/${id}`, body);
const ler = async (id: string, api = owner) => (await api.get(`/api/v1/estoque/produtos/${id}`)).data.produto;
const metodo = (metodoPreco: string, api = owner) => api.raw('PUT', '/api/v1/configuracoes', { metodoPreco });
const pv = (p: { precoVenda: string }) => Number(p.precoVenda);

describe('cálculo ao criar e editar produto', () => {
  it('oficina nova nasce no método MARGEM', async () => {
    expect((await owner.get('/api/v1/configuracoes')).data.metodoPreco).toBe('MARGEM');
  });

  it('com lucro e sem preço no corpo, calcula; com preço no corpo, o manual prevalece', async () => {
    const calculado = await criar({ lucroPadrao: 40 });
    expect(pv(calculado)).toBe(100);
    expect(Number(calculado.lucroPadrao)).toBe(40);
    const manual = await criar({ lucroPadrao: 40, precoVenda: 90 });
    expect(pv(manual)).toBe(90);
    expect(Number(manual.lucroPadrao)).toBe(40);
  });

  it('sem lucro padrão nada é calculado', async () => {
    const p = await criar();
    expect(pv(p)).toBe(0);
    expect(p.lucroPadrao).toBeNull();
    status(await editar(p.id, { precoCompra: 80 }), 200);
    expect(pv(await ler(p.id))).toBe(0);
  });

  it('alterar só o custo recalcula; com preço junto, o preço enviado vale', async () => {
    const p = await criar({ lucroPadrao: 40 });
    status(await editar(p.id, { precoCompra: 120 }), 200);
    expect(pv(await ler(p.id))).toBe(200);
    status(await editar(p.id, { precoCompra: 150, precoVenda: 199.9 }), 200);
    expect(pv(await ler(p.id))).toBe(199.9);
  });

  it('informar o lucro numa edição calcula; editar outro campo não', async () => {
    const p = await criar({ precoVenda: 70 });
    status(await editar(p.id, { lucroPadrao: 25 }), 200);
    expect(pv(await ler(p.id))).toBe(80);
    status(await editar(p.id, { precoVenda: 99 }), 200);
    status(await editar(p.id, { nome: 'Renomeada', precoCompra: 60 }), 200);
    expect(pv(await ler(p.id))).toBe(99);
  });

  it('lucro null remove o lucro padrão e mantém o preço', async () => {
    const p = await criar({ lucroPadrao: 40 });
    status(await editar(p.id, { lucroPadrao: null, precoCompra: 10 }), 200);
    const lido = await ler(p.id);
    expect(lido.lucroPadrao).toBeNull();
    expect(pv(lido)).toBe(100);
  });

  it('custo e lucro alterados ao mesmo tempo não deixam preço incoerente', async () => {
    for (let i = 0; i < 5; i++) {
      const p = await criar({ lucroPadrao: 40 });
      const res = await Promise.all([editar(p.id, { precoCompra: 80 }), editar(p.id, { lucroPadrao: 20 })]);
      res.forEach((r) => status(r, 200));
      expect(pv(await ler(p.id))).toBe(100); // 80 / (1 - 0,20)
    }
  });

  it('valida o lucro: negativo, 3 casas, acima de 1000 e 100% em MARGEM são 400', async () => {
    for (const lucroPadrao of [-1, 10.123, 1000.01, 100, 250]) {
      status(await owner.raw('POST', '/api/v1/estoque/produtos', novo({ lucroPadrao })), 400);
    }
    const res = await owner.raw('POST', '/api/v1/estoque/produtos', novo({ lucroPadrao: 100, precoVenda: 80 }));
    status(res, 400);
    expect(json(res).error.message).toMatch(/menor que 100/);
    const p = await criar();
    status(await editar(p.id, { lucroPadrao: 100 }), 400);
  });
});

describe('troca de método', () => {
  it('não reprecifica; vale nos próximos cálculos; não afeta outra oficina', async () => {
    const antigo = await criar({ lucroPadrao: 40 });
    status(await metodo('MARKUP'), 200);
    expect(pv(await ler(antigo.id))).toBe(100);
    expect(pv(await criar({ lucroPadrao: 40 }))).toBe(84);
    expect((await outro.get('/api/v1/configuracoes')).data.metodoPreco).toBe('MARGEM');
    expect(pv(await criar({ lucroPadrao: 40 }, outro))).toBe(100);

    // MARKUP aceita até 1000; de volta a MARGEM, renomear segue possível e recalcular é 400.
    const alto = await criar({ lucroPadrao: 1000 });
    expect(pv(alto)).toBe(660);
    status(await metodo('MARGEM'), 200);
    status(await editar(alto.id, { nome: 'Alto renomeado', lucroPadrao: 1000, precoVenda: 660 }), 200);
    status(await editar(alto.id, { precoCompra: 70 }), 400);
    expect(Number((await ler(alto.id)).precoCompra)).toBe(60);
  });

  it('método inválido é 400', async () => {
    status(await metodo('OUTRO'), 400);
  });
});

describe('OS e permissões', () => {
  it('item lançado antes não muda quando o preço do produto muda', async () => {
    const p = await criar({ lucroPadrao: 40 });
    const { osId } = await owner.criarOsVazia();
    await owner.call(`/api/v1/os/${osId}/itens`, {
      tipo: 'PECA',
      produtoId: p.id,
      descricao: 'Peça',
      quantidade: 1,
      precoUnitario: 0,
    });
    status(await editar(p.id, { precoCompra: 300 }), 200);
    expect(pv(await ler(p.id))).toBe(500);
    const os = await owner.buscarOs(osId);
    expect(Number(os.itens[0].precoUnitario)).toBe(100);
    expect(Number(os.total)).toBe(100);
  });

  it('gerente edita lucro mas não o método; recepção não edita nenhum', async () => {
    const p = await criar({ lucroPadrao: 40 }, manager);
    status(await metodo('MARKUP', manager), 403);
    status(await metodo('MARKUP', recep), 403);
    status(await editar(p.id, { lucroPadrao: 10 }, recep), 403);
  });
});
