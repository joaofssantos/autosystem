import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { FastifyInstance } from 'fastify';

import { json, makeApi, sufixo } from './helpers/api.js';
import { migrar } from './helpers/tenants.js';

// W2-9 / D-W29-1 — custo e margem só para quem tem `custo:ver` (dono e gerente). A API REMOVE os campos
// (não é só a tela que esconde): este teste varre as rotas do inventário com o JWT de cada papel.

vi.mock('@clerk/backend', () => ({
  async verifyToken(token: string) {
    const [prefixo, role, schema, sub] = String(token).split(':');
    if (prefixo !== 'teste') throw new Error('token inválido (stub de teste)');
    return { sub: sub ?? `teste-${role}`, role, tenantSchema: schema, tenantId: schema };
  },
}));
process.env.CLERK_JWT_KEY = 'chave-falsa-de-teste';
process.env.JWT_PORTAL_SECRET = 'segredo-descartavel-de-teste';

const RUN = sufixo();
const T1 = `tenant_custo_${RUN}`;

let app: FastifyInstance;
const de = (role: string) => makeApi(() => app, { authorization: `Bearer teste:${role}:${T1}` });
const owner = de('owner');
const manager = de('manager');
const recep = de('receptionist');
const mecanico = de('mechanic');

// Valores incomuns: se aparecerem em qualquer resposta de quem não vê custo, vazou.
const CUSTO = 37.77;
const LUCRO = 41.31;
const CUSTO_TXT = '37.77';
const CAMPOS_DE_CUSTO = [
  'precoCompra', 'lucroPadrao', 'custo', 'custoMercadorias', 'lucroBruto', 'margemPercent', 'precoUltimo', 'markup', 'margem', 'cmv',
];

function varrer(valor: unknown, caminho = '$', achados: string[] = []): string[] {
  if (Array.isArray(valor)) valor.forEach((v, i) => varrer(v, `${caminho}[${i}]`, achados));
  else if (valor && typeof valor === 'object') {
    for (const [k, v] of Object.entries(valor)) {
      if (CAMPOS_DE_CUSTO.includes(k)) achados.push(`${caminho}.${k}`);
      varrer(v, `${caminho}.${k}`, achados);
    }
  }
  return achados;
}

let produtoId: string;
let pedidoId: string;
let osId: string;
let vendaId: string;
let fornecedorId: string;
let clienteId: string;
let veiculoId: string;

beforeAll(async () => {
  migrar(T1);
  app = (await import('../src/server.js')).app;
  await app.ready();

  fornecedorId = (await owner.call('/api/v1/fornecedores', { nome: `Forn ${RUN}` })).id;
  const p = await owner.call('/api/v1/estoque/produtos', {
    nome: `Peça custo ${RUN}`,
    categoria: 'PECA',
    precoCompra: CUSTO,
    precoVenda: 99.99,
    lucroPadrao: LUCRO,
  });
  produtoId = p.id;
  await owner.call('/api/v1/estoque/movimentacoes', { produtoId, tipo: 'ENTRADA', quantidade: 20, custo: CUSTO });
  pedidoId = (
    await owner.call('/api/v1/estoque/pedidos', { fornecedorId, itens: [{ produtoId, quantidade: 5, precoUnitario: CUSTO }] })
  ).id;
  await owner.call(`/api/v1/estoque/pedidos/${pedidoId}/enviar`, {});
  await owner.call(`/api/v1/estoque/pedidos/${pedidoId}/receber`, {});

  const r = await owner.criarOsVazia();
  osId = r.osId;
  clienteId = r.clienteId;
  veiculoId = r.veiculoId;
  await owner.call(`/api/v1/os/${osId}/itens`, { tipo: 'PECA', produtoId, descricao: 'Peça', quantidade: 2, precoUnitario: 99.99 });
  await owner.entregar(osId);

  const v = await owner.call('/api/v1/balcao/vendas', {});
  vendaId = v.id;
  await owner.call(`/api/v1/balcao/vendas/${vendaId}/itens`, { produtoId, quantidade: 1 });
  const pix = await owner.formaPix();
  await owner.call(`/api/v1/balcao/vendas/${vendaId}/finalizar`, { pagamentos: [{ formaPagamentoId: pix.id, valor: 99.99 }] });
}, 180000);

afterAll(async () => {
  await app?.close();
});

const hoje = new Date().toISOString().slice(0, 10);
const periodo = `de=2020-01-01&ate=${hoje}`;
const ROTAS = () => [
  '/api/v1/estoque/produtos',
  `/api/v1/estoque/produtos/${produtoId}`,
  '/api/v1/estoque/produtos/alertas',
  `/api/v1/estoque/movimentacoes?produtoId=${produtoId}`,
  '/api/v1/estoque/movimentacoes',
  '/api/v1/estoque/pedidos',
  `/api/v1/estoque/pedidos/${pedidoId}`,
  '/api/v1/fornecedores',
  `/api/v1/fornecedores/${fornecedorId}`,
  '/api/v1/os',
  `/api/v1/os/${osId}`,
  '/api/v1/balcao/vendas',
  `/api/v1/balcao/vendas/${vendaId}`,
  '/api/v1/dashboard/operacional',
  '/api/v1/dashboard/alertas',
  `/api/v1/relatorios/estoque?${periodo}`,
  `/api/v1/relatorios/produtividade?${periodo}`,
  `/api/v1/relatorios/clientes?${periodo}`,
  `/api/v1/relatorios/veiculo/${veiculoId}`,
  `/api/v1/relatorios/financeiro?${periodo}`,
  `/api/v1/relatorios/dre?${periodo}`,
  '/api/v1/dashboard/gerencial',
  `/api/v1/clientes/${clienteId}`,
  `/api/v1/veiculos/${veiculoId}`,
  '/api/v1/servicos',
  '/api/v1/pesquisa/historico',
];

describe('W2-9 custo:ver — a API remove custo/margem para quem não vê', () => {
  for (const [nome, api] of [['mecânico', mecanico], ['recepção', recep]] as const) {
    it(`${nome}: nenhuma rota do inventário devolve custo, margem ou lucro`, async () => {
      const vazamentos: string[] = [];
      let leituras200 = 0;
      for (const url of ROTAS()) {
        const res = await api.raw('GET', url);
        if (res.statusCode !== 200) continue;
        leituras200++;
        const corpo = json(res);
        for (const a of varrer(corpo)) vazamentos.push(`${url} → ${a}`);
        if (res.payload.includes(CUSTO_TXT)) vazamentos.push(`${url} → valor de custo ${CUSTO_TXT} no corpo`);
      }
      expect(leituras200).toBeGreaterThan(8); // a varredura precisa ter lido de fato
      expect(vazamentos).toEqual([]);
    });
  }

  it('preço de venda continua visível para mecânico e recepção', async () => {
    for (const api of [mecanico, recep]) {
      const prod = (await api.get(`/api/v1/estoque/produtos/${produtoId}`)).data.produto;
      expect(Number(prod.precoVenda)).toBe(99.99);
      expect(prod).not.toHaveProperty('precoCompra');
    }
  });

  it('pedidos de compra: sem custo (preço unitário e total) para quem não vê custo', async () => {
    for (const api of [mecanico, recep]) {
      const lista = await api.get('/api/v1/estoque/pedidos');
      expect(JSON.stringify(lista.data)).not.toContain('"total"');
      const um = await api.get(`/api/v1/estoque/pedidos/${pedidoId}`);
      expect(JSON.stringify(um)).not.toContain('precoUnitario');
      expect(JSON.stringify(um)).not.toContain('"total"');
    }
  });

  it('pedidos de compra: a paginação (meta.total/page/totalPages) sobrevive à remoção de custo', async () => {
    const ref = await owner.get('/api/v1/estoque/pedidos?pageSize=1');
    for (const api of [mecanico, recep]) {
      const lista = await api.get('/api/v1/estoque/pedidos?pageSize=1');
      expect(lista.meta.total).toBeGreaterThanOrEqual(1);
      expect(lista.meta.total).toBe(ref.meta.total);
      expect(lista.meta).toEqual(ref.meta);
      expect(lista.data[0]).not.toHaveProperty('total');
      const um = (await api.get(`/api/v1/estoque/pedidos/${pedidoId}`)).data;
      expect(um).not.toHaveProperty('total');
      for (const it of um.itens ?? []) expect(it).not.toHaveProperty('precoUnitario');
    }
  });

  for (const [nome, api] of [['dono', owner], ['gerente', manager]] as const) {
    it(`${nome} continua vendo custo, lucro padrão e custo da movimentação`, async () => {
      const prod = (await api.get(`/api/v1/estoque/produtos/${produtoId}`)).data.produto;
      expect(Number(prod.precoCompra)).toBe(CUSTO);
      expect(Number(prod.lucroPadrao)).toBe(LUCRO);
      const movs = (await api.get(`/api/v1/estoque/movimentacoes?produtoId=${produtoId}`)).data;
      expect(movs.some((m: { custo?: unknown }) => Number(m.custo) === CUSTO)).toBe(true);
      const ped = (await api.get(`/api/v1/estoque/pedidos/${pedidoId}`)).data;
      expect(JSON.stringify(ped)).toContain('precoUnitario');
      const dre = await api.get(`/api/v1/relatorios/dre?${periodo}`);
      expect(JSON.stringify(dre)).toContain('custoMercadorias');
    });
  }

  it('o inventário não está vazio: a varredura de dono lê as mesmas rotas e acha custo', async () => {
    const achados: string[] = [];
    for (const url of ROTAS()) {
      const res = await owner.raw('GET', url);
      if (res.statusCode === 200) achados.push(...varrer(json(res)));
    }
    expect(achados.length).toBeGreaterThan(3);
  });
});
