import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';

// Testes de integração (Sprint 1 — "Estabilizar o que existe"): cada `describe` cobre o
// critério de aceite de um item de specs/tasks/01-bugs-api.md, exercitando o Fastify app real
// (via app.inject, sem subir servidor HTTP) contra o Postgres local, autenticado com o
// `dev-token` (bypass de Clerk habilitado só em NODE_ENV=development — ver tenant.middleware.ts).
//
// process.env.NODE_ENV=development e NO_LISTEN=1 são definidos em vitest.config.ts (test.env),
// antes deste módulo (e portanto antes de `src/server.ts`) ser importado.

let app: FastifyInstance;
let PrismaKnownRequestError: new (
  message: string,
  opts: { code: string; clientVersion: string; meta?: Record<string, unknown> },
) => Error;

const AUTH = { authorization: 'Bearer dev-token' };

function json<T = any>(res: { payload: string }): T {
  return JSON.parse(res.payload) as T;
}

async function criarCliente(nome: string) {
  const res = await app.inject({
    method: 'POST',
    url: '/api/v1/clientes',
    headers: AUTH,
    payload: { tipo: 'PF', nome },
  });
  expect(res.statusCode, `criarCliente falhou: ${res.payload}`).toBe(200);
  return json(res).data.id as string;
}

async function criarVeiculo(clienteId: string, placa: string) {
  const res = await app.inject({
    method: 'POST',
    url: '/api/v1/veiculos',
    headers: AUTH,
    payload: { clienteId, placa, marca: 'Fiat', modelo: 'Uno', ano: 2020 },
  });
  return res;
}

async function criarOs(clienteId: string, veiculoId: string) {
  const res = await app.inject({
    method: 'POST',
    url: '/api/v1/os',
    headers: AUTH,
    payload: { clienteId, veiculoId, kmEntrada: 1000 },
  });
  expect(res.statusCode, `criarOs falhou: ${res.payload}`).toBe(200);
  return json(res).data.id as string;
}

function placaUnica() {
  // Formato Mercosul válido: 3 letras + 1 dígito + 1 alfanumérico + 2 dígitos.
  // Gerada a partir de um UUID aleatório para não colidir entre execuções repetidas do
  // vitest contra o mesmo banco Postgres local (os dados de teste não são limpos ao final —
  // este é o Postgres de desenvolvimento, não um banco de teste efêmero).
  const hex = randomUUID().replace(/-/g, '');
  const letter = (i: number) => String.fromCharCode(65 + (parseInt(hex[i], 16) % 26));
  const digit = (i: number) => String(parseInt(hex[i], 16) % 10);
  return `${letter(0)}${letter(1)}${letter(2)}${digit(3)}${letter(4)}${digit(5)}${digit(6)}`;
}

beforeAll(async () => {
  const serverMod = await import('../src/server.js');
  app = serverMod.app;

  const prismaMod = await import('@prisma/client');
  PrismaKnownRequestError = prismaMod.Prisma.PrismaClientKnownRequestError;

  // Rota de teste sintética: prova que o error handler global (server.ts) trata QUALQUER
  // erro Prisma P2002 como 409 CONFLICT, não apenas o de veículos.service.ts (que já tinha
  // um catch local antes desta correção). Precisa ser registrada antes de `app.ready()`.
  app.get('/__test/force-p2002', async () => {
    throw new PrismaKnownRequestError('Unique constraint failed on the fields: (`email`)', {
      code: 'P2002',
      clientVersion: '5.22.0',
      meta: { target: ['email'] },
    });
  });

  await app.ready();
}, 30000);

afterAll(async () => {
  await app.close();
});

describe('BUG-001 — violação de unicidade retorna 409 CONFLICT (não 500)', () => {
  it('rota sintética: qualquer PrismaClientKnownRequestError P2002 vira 409 CONFLICT sem vazar stack trace', async () => {
    const res = await app.inject({ method: 'GET', url: '/__test/force-p2002', headers: AUTH });

    expect(res.statusCode).toBe(409);
    const body = json(res);
    expect(body.error.code).toBe('CONFLICT');
    expect(typeof body.error.message).toBe('string');

    const raw = res.payload.toLowerCase();
    expect(raw).not.toContain('prismaclientknownrequesterror');
    expect(raw).not.toContain('at object.');
    expect(raw).not.toContain('.ts:');
    expect(body).not.toHaveProperty('stack');
  });

  it('placa de veículo duplicada retorna 409 CONFLICT (regressão do bug original)', async () => {
    const clienteId = await criarCliente('Cliente BUG-001');
    const placa = placaUnica();

    const first = await criarVeiculo(clienteId, placa);
    expect(first.statusCode, `primeira criação falhou: ${first.payload}`).toBe(200);

    const second = await criarVeiculo(clienteId, placa);
    expect(second.statusCode, `segunda criação deveria ser 409, veio: ${second.payload}`).toBe(409);
    expect(json(second).error.code).toBe('CONFLICT');
  });
});

describe('BUG-002 — transição de status inválida retorna 422 BUSINESS_RULE (não 400)', () => {
  it('aceita qualquer StatusOs no schema, mas rejeita a transição em OsService.transitarStatus()', async () => {
    const clienteId = await criarCliente('Cliente BUG-002');
    const veiculoRes = await criarVeiculo(clienteId, placaUnica());
    expect(veiculoRes.statusCode).toBe(200);
    const veiculoId = json(veiculoRes).data.id as string;

    const osId = await criarOs(clienteId, veiculoId);

    // ABERTA -> PRONTA não é uma transição permitida (ver mapa de transições em os.service.ts).
    const res = await app.inject({
      method: 'POST',
      url: `/api/v1/os/${osId}/status`,
      headers: AUTH,
      payload: { novoStatus: 'PRONTA' },
    });

    expect(res.statusCode).toBe(422);
    const body = json(res);
    expect(body.error.code).toBe('BUSINESS_RULE');
    expect(body.error.message).toBe('Transição inválida: ABERTA → PRONTA');
  });

  it('permite uma transição válida (ABERTA -> EM_EXECUCAO)', async () => {
    const clienteId = await criarCliente('Cliente BUG-002b');
    const veiculoRes = await criarVeiculo(clienteId, placaUnica());
    const veiculoId = json(veiculoRes).data.id as string;
    const osId = await criarOs(clienteId, veiculoId);

    const res = await app.inject({
      method: 'POST',
      url: `/api/v1/os/${osId}/status`,
      headers: AUTH,
      payload: { novoStatus: 'EM_EXECUCAO' },
    });

    expect(res.statusCode).toBe(200);
    expect(json(res).data.status).toBe('EM_EXECUCAO');
  });
});

describe('BUG-003 — item MAO_OBRA sem tipoServicoId tem mensagem de erro acionável', () => {
  it('retorna 422 BUSINESS_RULE com mensagem descritiva apontando o caminho de correção', async () => {
    const clienteId = await criarCliente('Cliente BUG-003');
    const veiculoRes = await criarVeiculo(clienteId, placaUnica());
    const veiculoId = json(veiculoRes).data.id as string;
    const osId = await criarOs(clienteId, veiculoId);

    const res = await app.inject({
      method: 'POST',
      url: `/api/v1/os/${osId}/itens`,
      headers: AUTH,
      payload: {
        tipo: 'MAO_OBRA',
        descricao: 'Troca de pastilhas de freio',
        quantidade: 1,
        precoUnitario: 120,
      },
    });

    expect(res.statusCode).toBe(422);
    const body = json(res);
    expect(body.error.code).toBe('BUSINESS_RULE');
    expect(body.error.message).toContain('tipoServicoId');
    expect(body.error.message).toContain('/api/v1/servicos');
  });
});

describe('BUG-004 — relatórios aceitam YYYY-MM-DD sem quebrar ISO completo', () => {
  it('aceita de/ate no formato YYYY-MM-DD', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/relatorios/financeiro?de=2026-01-01&ate=2026-01-31',
      headers: AUTH,
    });
    expect(res.statusCode, `esperado 200, veio: ${res.payload}`).toBe(200);
  });

  it('continua aceitando de/ate em ISO 8601 completo (não quebra o que já funcionava)', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/relatorios/financeiro?de=2026-01-01T00:00:00.000Z&ate=2026-01-31T23:59:59.999Z',
      headers: AUTH,
    });
    expect(res.statusCode, `esperado 200, veio: ${res.payload}`).toBe(200);
  });

  it('rejeita formato de data claramente inválido', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/relatorios/financeiro?de=not-a-date&ate=2026-01-31',
      headers: AUTH,
    });
    expect(res.statusCode).toBe(400);
  });
});

describe('BUG-005 — campo `estoque` é ignorado na criação de Produto', () => {
  it('produto nasce sempre com estoque=0, mesmo enviando `estoque` no payload', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/estoque/produtos',
      headers: AUTH,
      payload: {
        nome: `Produto BUG-005 ${Date.now()}`,
        categoria: 'PECA',
        precoVenda: 90,
        estoque: 10,
      },
    });

    expect(res.statusCode, `esperado 200, veio: ${res.payload}`).toBe(200);
    const produto = json(res).data;
    expect(String(produto.estoque)).toBe('0');
  });
});
