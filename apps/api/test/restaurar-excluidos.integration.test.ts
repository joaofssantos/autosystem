import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { FastifyInstance } from 'fastify';

import { json, makeApi, placaUnica, sufixo } from './helpers/api.js';
import { migrar } from './helpers/tenants.js';

// W2-9 / D-W29-4 — restaurar cadastros com exclusão lógica (só o dono).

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
const T1 = `tenant_rest_a_${RUN}`;
const T2 = `tenant_rest_b_${RUN}`;
let app: FastifyInstance;
const de = (role: string, schema = T1) => makeApi(() => app, { authorization: `Bearer teste:${role}:${schema}` });
const owner = de('owner');
const ownerT2 = de('owner', T2);
const demais = [['gerente', de('manager')], ['recepção', de('receptionist')], ['mecânico', de('mechanic')]] as const;

beforeAll(async () => {
  migrar(T1);
  migrar(T2);
  app = (await import('../src/server.js')).app;
  await app.ready();
}, 120000);
afterAll(async () => {
  await app?.close();
});

const cpf = () => String(Math.floor(Math.random() * 1e11)).padStart(11, '0');

type Recurso = {
  nome: string;
  base: string; // rota da coleção
  criar: (extra?: Record<string, unknown>) => Promise<{ id: string } & Record<string, any>>;
};

const RECURSOS: Recurso[] = [
  { nome: 'clientes', base: '/api/v1/clientes', criar: (e) => owner.call('/api/v1/clientes', { tipo: 'PF', nome: `Cli ${sufixo()}`, ...e }) },
  {
    nome: 'veiculos',
    base: '/api/v1/veiculos',
    criar: async (e) => {
      const c = await owner.criarCliente();
      return owner.call('/api/v1/veiculos', { clienteId: c.id, placa: placaUnica(), marca: 'Fiat', modelo: 'Uno', ano: 2020, ...e });
    },
  },
  {
    nome: 'produtos',
    base: '/api/v1/estoque/produtos',
    criar: (e) => owner.call('/api/v1/estoque/produtos', { nome: `Prod ${sufixo()}`, categoria: 'PECA', precoCompra: 10, precoVenda: 20, ...e }),
  },
  {
    nome: 'servicos',
    base: '/api/v1/servicos',
    criar: (e) => owner.call('/api/v1/servicos', { nome: `Serv ${sufixo()}`, categoria: 'OUTROS', ...e }),
  },
  { nome: 'funcionarios', base: '/api/v1/funcionarios', criar: (e) => owner.call('/api/v1/funcionarios', { nome: `Func ${sufixo()}`, ...e }) },
];

const excluir = async (r: Recurso, id: string) => {
  const res = await owner.raw('DELETE', `${r.base}/${id}`);
  expect(res.statusCode, `DELETE ${r.base}/${id}: ${res.payload}`).toBe(200);
};
const idsDe = (corpo: { data: Array<{ id: string }> }) => corpo.data.map((x) => x.id);

describe.each(RECURSOS)('restaurar excluídos — $nome', (r) => {
  it('dono lista os excluídos (paginado) e restaura; o registro volta à listagem normal', async () => {
    const a = await r.criar();
    const b = await r.criar();
    await excluir(r, a.id);
    await excluir(r, b.id);

    const lista = json(await owner.raw('GET', `${r.base}/excluidos?pageSize=1`));
    expect(lista.data).toHaveLength(1);
    expect(lista.meta.total).toBeGreaterThanOrEqual(2);
    const todos = json(await owner.raw('GET', `${r.base}/excluidos?pageSize=100`));
    expect(idsDe(todos)).toEqual(expect.arrayContaining([a.id, b.id]));

    const res = await owner.raw('POST', `${r.base}/${a.id}/restaurar`);
    expect(res.statusCode, res.payload).toBe(200);
    expect(json(res).data.deletedAt).toBeNull();

    const aposExcluidos = json(await owner.raw('GET', `${r.base}/excluidos?pageSize=100`));
    expect(idsDe(aposExcluidos)).not.toContain(a.id);
    expect(idsDe(aposExcluidos)).toContain(b.id);
    expect((await owner.raw('GET', `${r.base}/${a.id}`)).statusCode).toBe(200);
  });

  it('restaurar registra updatedBy quando o modelo tem o campo', async () => {
    const a = await r.criar();
    await excluir(r, a.id);
    const res = json(await owner.raw('POST', `${r.base}/${a.id}/restaurar`));
    if (r.nome !== 'servicos') expect(res.data.updatedBy).toBe('teste-owner');
  });

  it('gerente, recepção e mecânico: 403 na listagem e ao restaurar', async () => {
    const a = await r.criar();
    await excluir(r, a.id);
    for (const [, api] of demais) {
      expect((await api.raw('GET', `${r.base}/excluidos`)).statusCode).toBe(403);
      expect((await api.raw('POST', `${r.base}/${a.id}/restaurar`)).statusCode).toBe(403);
    }
    expect(idsDe(json(await owner.raw('GET', `${r.base}/excluidos?pageSize=100`)))).toContain(a.id);
  });

  it('registro ativo (não excluído) ou inexistente → 404', async () => {
    const a = await r.criar();
    expect((await owner.raw('POST', `${r.base}/${a.id}/restaurar`)).statusCode).toBe(404);
    expect((await owner.raw('POST', `${r.base}/00000000-0000-4000-8000-000000000000/restaurar`)).statusCode).toBe(404);
  });

  it('isolamento entre oficinas: outro tenant não lista nem restaura', async () => {
    const a = await r.criar();
    await excluir(r, a.id);
    expect(idsDe(json(await ownerT2.raw('GET', `${r.base}/excluidos?pageSize=100`)))).not.toContain(a.id);
    expect((await ownerT2.raw('POST', `${r.base}/${a.id}/restaurar`)).statusCode).toBe(404);
    expect((await owner.raw('POST', `${r.base}/${a.id}/restaurar`)).statusCode).toBe(200);
  });
});

describe('restaurar excluídos — regras específicas', () => {
  it.each([
    ['dígitos × formatado', '23818233446', '238.182.334-46'],
    ['formatado × dígitos', '238.182.334-47', '23818233447'],
  ])('cliente: CPF compara só os dígitos (%s) → 409 e continua um só ativo', async (_n, docExcluido, docAtivo) => {
    const velho = await owner.call('/api/v1/clientes', { tipo: 'PF', nome: 'Velho fmt', documento: docExcluido });
    await excluir(RECURSOS[0], velho.id);
    await owner.call('/api/v1/clientes', { tipo: 'PF', nome: 'Novo fmt', documento: docAtivo });
    const res = await owner.raw('POST', `/api/v1/clientes/${velho.id}/restaurar`);
    expect(res.statusCode, res.payload).toBe(409);
    expect(idsDe(json(await owner.raw('GET', '/api/v1/clientes/excluidos?pageSize=100')))).toContain(velho.id);
  });

  it('cliente: conflito de CPF/CNPJ com um cadastro ativo → 409 e nada muda', async () => {
    const doc = cpf();
    const velho = await owner.call('/api/v1/clientes', { tipo: 'PF', nome: 'Velho', documento: doc });
    await excluir(RECURSOS[0], velho.id);
    await owner.call('/api/v1/clientes', { tipo: 'PF', nome: 'Novo', documento: doc });
    const res = await owner.raw('POST', `/api/v1/clientes/${velho.id}/restaurar`);
    expect(res.statusCode).toBe(409);
    expect(json(res).error.message).toMatch(/documento|CPF/i);
    expect(idsDe(json(await owner.raw('GET', '/api/v1/clientes/excluidos?pageSize=100')))).toContain(velho.id);
  });

  it('funcionário: conflito de documento com um cadastro ativo → 409', async () => {
    const doc = cpf();
    const velho = await owner.call('/api/v1/funcionarios', { nome: 'Func velho', documento: doc });
    await excluir(RECURSOS[4], velho.id);
    await owner.call('/api/v1/funcionarios', { nome: 'Func novo', documento: doc });
    expect((await owner.raw('POST', `/api/v1/funcionarios/${velho.id}/restaurar`)).statusCode).toBe(409);
  });

  it('veículo de cliente excluído → 422; restaurando o cliente antes, o veículo volta (200)', async () => {
    const cliente = await owner.criarCliente();
    const veiculo = await owner.criarVeiculo(cliente.id);
    await excluir(RECURSOS[1], veiculo.id);
    await excluir(RECURSOS[0], cliente.id);

    const recusa = await owner.raw('POST', `/api/v1/veiculos/${veiculo.id}/restaurar`);
    expect(recusa.statusCode).toBe(422);
    expect(idsDe(json(await owner.raw('GET', '/api/v1/veiculos/excluidos?pageSize=100')))).toContain(veiculo.id);

    expect((await owner.raw('POST', `/api/v1/clientes/${cliente.id}/restaurar`)).statusCode).toBe(200);
    expect((await owner.raw('POST', `/api/v1/veiculos/${veiculo.id}/restaurar`)).statusCode).toBe(200);
  });

  it('produto e serviço restaurados voltam ativos (a exclusão os havia inativado)', async () => {
    const p = await RECURSOS[2].criar();
    await excluir(RECURSOS[2], p.id);
    const r = json(await owner.raw('POST', `/api/v1/estoque/produtos/${p.id}/restaurar`));
    expect(r.data.ativo).toBe(true);
    const s = await RECURSOS[3].criar();
    await excluir(RECURSOS[3], s.id);
    expect(json(await owner.raw('POST', `/api/v1/servicos/${s.id}/restaurar`)).data.ativo).toBe(true);
  });
});
