import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';

// specs/os-total-desconto/spec.md — PUT /os/:id com `desconto` deve recalcular `total`
// com a mesma fórmula de OsService.recalcularTotais: (peças + mão de obra) × (1 − desconto).
// O banco de teste é compartilhado: a receita é medida por DELTA (antes × depois da entrega).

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

async function call(url: string, payload: unknown, method: 'POST' | 'PUT' = 'POST') {
  const res = await app.inject({ method, url, headers: AUTH, payload: payload as any });
  expect(res.statusCode, `${method} ${url} falhou: ${res.payload}`).toBe(200);
  return json(res).data;
}

async function criarPeca(precoCompra: number, precoVenda: number, estoque: number) {
  const produto = await call('/api/v1/estoque/produtos', {
    nome: `Peça desconto ${randomUUID().slice(0, 8)}`,
    categoria: 'PECA',
    precoCompra,
    precoVenda,
  });
  await call('/api/v1/estoque/movimentacoes', {
    produtoId: produto.id,
    tipo: 'ENTRADA',
    quantidade: estoque,
    custo: precoCompra,
    motivo: 'Entrada inicial (teste desconto)',
  });
  return produto.id as string;
}

// OS com 2 peças de R$ 250 somando R$ 500.
async function criarOsDe500() {
  const cliente = await call('/api/v1/clientes', { tipo: 'PF', nome: 'Cliente desconto total' });
  const veiculo = await call('/api/v1/veiculos', {
    clienteId: cliente.id,
    placa: placaUnica(),
    marca: 'Fiat',
    modelo: 'Uno',
    ano: 2020,
  });
  const os = await call('/api/v1/os', { clienteId: cliente.id, veiculoId: veiculo.id, kmEntrada: 1000 });
  const produtoId = await criarPeca(100, 250, 10);
  await call(`/api/v1/os/${os.id}/itens`, {
    tipo: 'PECA',
    produtoId,
    descricao: 'Peça',
    quantidade: 2,
    precoUnitario: 0, // ignorado: o service faz snapshot de produto.precoVenda
  });
  return os.id as string;
}

async function buscarOs(osId: string) {
  const res = await app.inject({ method: 'GET', url: `/api/v1/os/${osId}`, headers: AUTH });
  expect(res.statusCode, res.payload).toBe(200);
  return json(res).data;
}

async function entregarOs(osId: string) {
  for (const novoStatus of ['EM_EXECUCAO', 'PRONTA']) {
    await call(`/api/v1/os/${osId}/status`, { novoStatus });
  }
  return call(`/api/v1/os/${osId}/status`, { novoStatus: 'ENTREGUE', kmSaida: 1100 });
}

const DIA = 86_400_000;
const inicio = new Date(Date.now() - DIA).toISOString();
let bump = 0;
async function faturamento() {
  bump += 1;
  const ate = new Date(Date.now() + DIA + bump).toISOString(); // `ate` distinto fura o cache Redis
  const qs = `de=${encodeURIComponent(inicio)}&ate=${encodeURIComponent(ate)}`;
  const res = await app.inject({ method: 'GET', url: `/api/v1/relatorios/financeiro?${qs}`, headers: AUTH });
  expect(res.statusCode, res.payload).toBe(200);
  return json(res).data.faturamentoTotal as number;
}

beforeAll(async () => {
  const serverMod = await import('../src/server.js');
  app = serverMod.app;
  await app.ready();
}, 30000);

afterAll(async () => {
  await app.close();
});

describe('OsService.atualizar — desconto recalcula total', () => {
  it('OS de R$ 500 com desconto 0.2 passa a ter total 400 e a receita do relatório mostra 400', async () => {
    const osId = await criarOsDe500();
    expect(Number((await buscarOs(osId)).total)).toBe(500);

    const atualizada = await call(`/api/v1/os/${osId}`, { desconto: 0.2 }, 'PUT');
    expect(Number(atualizada.total)).toBeCloseTo(400, 2);
    expect(Number((await buscarOs(osId)).total)).toBeCloseTo(400, 2);

    const antes = await faturamento();
    await entregarOs(osId);
    const depois = await faturamento();
    expect(depois - antes).toBeCloseTo(400, 2);
  });

  it('PUT sem desconto não altera o total (inclusive com desconto já aplicado)', async () => {
    const osId = await criarOsDe500();
    await call(`/api/v1/os/${osId}`, { desconto: 0.1 }, 'PUT');
    expect(Number((await buscarOs(osId)).total)).toBeCloseTo(450, 2);

    const atualizada = await call(`/api/v1/os/${osId}`, { observacoes: 'só uma observação' }, 'PUT');
    expect(Number(atualizada.total)).toBeCloseTo(450, 2);
    expect(Number((await buscarOs(osId)).total)).toBeCloseTo(450, 2);
  });

  it('trocar o desconto de novo recalcula a partir de peças + mão de obra (não acumula)', async () => {
    const osId = await criarOsDe500();
    await call(`/api/v1/os/${osId}`, { desconto: 0.2 }, 'PUT');
    const atualizada = await call(`/api/v1/os/${osId}`, { desconto: 0 }, 'PUT');
    expect(Number(atualizada.total)).toBeCloseTo(500, 2);
  });
});
