import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';

// Onda 0 — relatórios financeiros (specs/onda0-relatorios/spec.md):
//   CA1: CMV do financeiro e da DRE reflete Σ custo × quantidade das peças baixadas na entrega da OS.
//   CA2: total de descontos é somado em R$ (fração × (total_pecas + total_mao_obra)), não como fração.
//
// O banco de teste é compartilhado e não é limpo entre execuções, então cada teste mede o DELTA do
// relatório (antes × depois da entrega) numa janela que contém "agora". Os testes rodam em série
// (vitest.config.ts → fileParallelism: false), então nenhuma outra OS é entregue entre as leituras.
// Cada leitura usa um `ate` diferente para não reaproveitar o cache Redis do relatório (TTL 5 min).

let app: FastifyInstance;
const AUTH = { authorization: 'Bearer dev-token' };

function json<T = any>(res: { payload: string }): T {
  return JSON.parse(res.payload) as T;
}

function placaUnica() {
  const hex = randomUUID().replace(/-/g, '');
  const letter = (i: number) => String.fromCharCode(65 + (parseInt(hex[i], 16) % 26));
  const digit = (i: number) => String(parseInt(hex[i], 16) % 10);
  return `${letter(0)}${letter(1)}${letter(2)}${digit(3)}${letter(4)}${digit(5)}${digit(6)}`;
}

async function post(url: string, payload: unknown, method: 'POST' | 'PUT' = 'POST') {
  const res = await app.inject({ method, url, headers: AUTH, payload: payload as any });
  expect(res.statusCode, `${method} ${url} falhou: ${res.payload}`).toBe(200);
  return json(res).data;
}

async function criarProdutoComEstoque(precoCompra: number, precoVenda: number, estoque: number) {
  const produto = await post('/api/v1/estoque/produtos', {
    nome: `Peça Onda0 ${randomUUID().slice(0, 8)}`,
    categoria: 'PECA',
    precoCompra,
    precoVenda,
  });
  await post('/api/v1/estoque/movimentacoes', {
    produtoId: produto.id,
    tipo: 'ENTRADA',
    quantidade: estoque,
    custo: precoCompra,
    motivo: 'Entrada inicial (teste Onda 0)',
  });
  return produto.id as string;
}

async function criarOsComPecas(pecas: Array<{ produtoId: string; quantidade: number }>) {
  const cliente = await post('/api/v1/clientes', { tipo: 'PF', nome: 'Cliente Onda 0 relatórios' });
  const veiculo = await post('/api/v1/veiculos', {
    clienteId: cliente.id,
    placa: placaUnica(),
    marca: 'Fiat',
    modelo: 'Uno',
    ano: 2020,
  });
  const os = await post('/api/v1/os', { clienteId: cliente.id, veiculoId: veiculo.id, kmEntrada: 1000 });
  for (const p of pecas) {
    await post(`/api/v1/os/${os.id}/itens`, {
      tipo: 'PECA',
      produtoId: p.produtoId,
      descricao: 'Peça',
      quantidade: p.quantidade,
      precoUnitario: 0, // ignorado: o service faz snapshot de produto.precoVenda
    });
  }
  return os.id as string;
}

async function entregarOs(osId: string) {
  for (const novoStatus of ['EM_EXECUCAO', 'PRONTA']) {
    await post(`/api/v1/os/${osId}/status`, { novoStatus });
  }
  return post(`/api/v1/os/${osId}/status`, { novoStatus: 'ENTREGUE', kmSaida: 1100 });
}

// Janela [agora − 1 dia, agora + 1 dia] (folga para fuso do servidor Postgres: as colunas são
// `timestamp` sem fuso); `bump` muda o `ate` em ms para furar o cache.
const DIA = 86_400_000;
const inicio = new Date(Date.now() - DIA).toISOString();
let bump = 0;
async function relatorios() {
  bump += 1;
  const ate = new Date(Date.now() + DIA + bump).toISOString();
  const qs = `de=${encodeURIComponent(inicio)}&ate=${encodeURIComponent(ate)}`;
  const fin = await app.inject({ method: 'GET', url: `/api/v1/relatorios/financeiro?${qs}`, headers: AUTH });
  expect(fin.statusCode, fin.payload).toBe(200);
  const dre = await app.inject({ method: 'GET', url: `/api/v1/relatorios/dre?${qs}`, headers: AUTH });
  expect(dre.statusCode, dre.payload).toBe(200);
  return { financeiro: json(fin).data, dre: json(dre).data };
}

beforeAll(async () => {
  const serverMod = await import('../src/server.js');
  app = serverMod.app;
  await app.ready();
}, 30000);

afterAll(async () => {
  await app.close();
});

describe('Onda 0 — CMV no relatório financeiro e na DRE (CA1)', () => {
  it('entregar OS com 2 peças de custo conhecido soma Σ custo × quantidade no CMV (não 0)', async () => {
    const pecaA = await criarProdutoComEstoque(40, 90, 10); // custo 40 × 2 = 80
    const pecaB = await criarProdutoComEstoque(25.5, 60, 10); // custo 25,50 × 3 = 76,50
    const osId = await criarOsComPecas([
      { produtoId: pecaA, quantidade: 2 },
      { produtoId: pecaB, quantidade: 3 },
    ]);

    const antes = await relatorios();
    await entregarOs(osId);
    const depois = await relatorios();

    const esperado = 40 * 2 + 25.5 * 3; // 156.5
    expect(depois.dre.custoMercadorias - antes.dre.custoMercadorias).toBeCloseTo(esperado, 2);
    expect(typeof depois.financeiro.custoMercadorias).toBe('number');
    expect(depois.financeiro.custoMercadorias - (antes.financeiro.custoMercadorias ?? 0)).toBeCloseTo(esperado, 2);
  });
});

describe('Onda 0 — descontos somados em R$ (CA2)', () => {
  it('OS de R$ 1.000 com 10% de desconto soma R$ 100 nos descontos (não 0,1)', async () => {
    const peca = await criarProdutoComEstoque(200, 500, 10);
    const osId = await criarOsComPecas([{ produtoId: peca, quantidade: 2 }]); // 2 × 500 = 1000
    await post(`/api/v1/os/${osId}`, { desconto: 0.1 }, 'PUT');

    const antes = await relatorios();
    await entregarOs(osId);
    const depois = await relatorios();

    expect(depois.financeiro.descontos - antes.financeiro.descontos).toBeCloseTo(100, 2);
    expect(depois.dre.descontosConcedidos - antes.dre.descontosConcedidos).toBeCloseTo(100, 2);
  });
});
