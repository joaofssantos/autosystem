import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';

const run = promisify(execFile);

// INFRA-007 — roda o seed de desenvolvimento duas vezes (prova de idempotência) e então
// confere, via a própria API (app.inject), que os dados de negócio esperados existem:
// 5 clientes, 3 veículos, 2 funcionários, 10 produtos (2 abaixo do mínimo), 3 OS em status
// distintos e 1 vaga ocupada + 2 livres.

let app: FastifyInstance;
const AUTH = { authorization: 'Bearer dev-token' };

function json<T = any>(res: { payload: string }): T {
  return JSON.parse(res.payload) as T;
}

async function runSeedTwice() {
  for (let i = 0; i < 2; i += 1) {
    // eslint-disable-next-line no-await-in-loop
    await run('npx', ['tsx', 'src/database/seed-dev.ts'], { cwd: process.cwd() });
  }
}

beforeAll(async () => {
  await runSeedTwice();
  const serverMod = await import('../src/server.js');
  app = serverMod.app;
  await app.ready();
}, 60000);

afterAll(async () => {
  await app.close();
});

describe('INFRA-007 — seed de desenvolvimento idempotente', () => {
  it('cria (e não duplica em execuções repetidas) pelo menos 5 clientes, 3 veículos e 2 funcionários', async () => {
    const clientes = await app.inject({ method: 'GET', url: '/api/v1/clientes?pageSize=100', headers: AUTH });
    const veiculos = await app.inject({ method: 'GET', url: '/api/v1/veiculos?pageSize=100', headers: AUTH });
    const funcionarios = await app.inject({ method: 'GET', url: '/api/v1/funcionarios?pageSize=100', headers: AUTH });

    expect(json(clientes).meta.total).toBeGreaterThanOrEqual(5);
    expect(json(veiculos).meta.total).toBeGreaterThanOrEqual(3);
    expect(json(funcionarios).meta.total).toBeGreaterThanOrEqual(2);
  });

  it('cria 10 produtos do seed, com exatamente 2 abaixo do estoqueMinimo', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/v1/estoque/produtos?search=DEV-P', headers: AUTH });
    const produtos = json(res).data as Array<{ codigo: string; estoque: string; estoqueMinimo: string }>;

    const doSeed = produtos.filter((p) => p.codigo?.startsWith('DEV-P'));
    expect(doSeed.length).toBe(10);

    const abaixoDoMinimo = doSeed.filter((p) => Number(p.estoque) <= Number(p.estoqueMinimo));
    expect(abaixoDoMinimo.length).toBe(2);
  });

  it('cria 3 OS do seed em status distintos: ABERTA, EM_EXECUCAO, ENTREGUE', async () => {
    const numeros = ['OS-DEV001', 'OS-DEV002', 'OS-DEV003'];
    const statuses: string[] = [];
    for (const numero of numeros) {
      // eslint-disable-next-line no-await-in-loop
      const res = await app.inject({ method: 'GET', url: `/api/v1/os/numero/${numero}`, headers: AUTH });
      expect(res.statusCode).toBe(200);
      statuses.push(json(res).data.status);
    }
    expect(statuses).toEqual(['ABERTA', 'EM_EXECUCAO', 'ENTREGUE']);
  });

  it('cria 1 vaga ocupada e 2 livres do seed', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/v1/patio/vagas', headers: AUTH });
    expect(res.statusCode).toBe(200);
    const vagas = json(res).data as Array<{ codigo: string; status: string }>;
    const doSeed = vagas.filter((v) => ['V01', 'V02', 'V03'].includes(v.codigo));

    expect(doSeed.length).toBe(3);
    expect(doSeed.find((v) => v.codigo === 'V01')?.status).toBe('OCUPADA');
    expect(doSeed.find((v) => v.codigo === 'V02')?.status).toBe('LIVRE');
    expect(doSeed.find((v) => v.codigo === 'V03')?.status).toBe('LIVRE');
  });

  it('cria (sem duplicar) as contas e formas de pagamento padrão do financeiro', async () => {
    const formas = await app.inject({ method: 'GET', url: '/api/v1/financeiro/formas-pagamento', headers: AUTH });
    const contas = await app.inject({ method: 'GET', url: '/api/v1/financeiro/contas', headers: AUTH });
    expect(formas.statusCode).toBe(200);
    expect(contas.statusCode).toBe(200);

    const nomes = (json(formas).data as Array<{ nome: string }>).map((f) => f.nome);
    for (const nome of ['Dinheiro', 'PIX', 'Cartão de Débito', 'Cartão de Crédito', 'Boleto', 'Transferência']) {
      expect(nomes.filter((n) => n === nome), nome).toHaveLength(1);
    }
    const pix = (json(formas).data as Array<{ nome: string; baixaAutomatica: boolean }>).find((f) => f.nome === 'PIX');
    expect(pix?.baixaAutomatica).toBe(true);

    const nomesContas = (json(contas).data as Array<{ nome: string }>).map((c) => c.nome);
    expect(nomesContas.filter((n) => n === 'Caixa')).toHaveLength(1);
    expect(nomesContas.filter((n) => n === 'Conta Corrente')).toHaveLength(1);
  });
});
