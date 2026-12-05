import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { FastifyInstance } from 'fastify';

import { json, makeApi, sufixo } from './helpers/api.js';
import { migrar } from './helpers/tenants.js';

// W1-8 rodada 2 (j-20261205-py): linha do usuário no 1º acesso, desconto efetivo combinado,
// versão exibida no portal e limites do cliente restritos a dono/gerente.

vi.mock('@clerk/backend', () => ({
  async verifyToken(token: string) {
    const [prefixo, role, schema, sub, email, name] = String(token).split(':');
    if (prefixo !== 'teste') throw new Error('token inválido (stub de teste)');
    return {
      sub,
      role,
      tenantSchema: schema,
      tenantId: schema,
      ...(email ? { email } : {}),
      ...(name ? { name } : {}),
    };
  },
}));
process.env.CLERK_JWT_KEY = 'chave-falsa-de-teste';
process.env.JWT_PORTAL_SECRET = 'segredo-descartavel-de-teste';

const RUN = sufixo();
const T = `tenant_desc_r2_${RUN}`;

let app: FastifyInstance;
const de = (role: string, sub = `r2-${role}-${RUN}`, claims = '') =>
  makeApi(() => app, { authorization: `Bearer teste:${role}:${T}:${sub}${claims}` });
const owner = de('owner');
const recep = de('receptionist');
const manager = de('manager');

const prisma = async () => (await import('../src/lib/prisma-tenant.js')).getPrismaClient(T);
const linhas = async (clerkId: string) => (await prisma()).usuario.findMany({ where: { clerkId } });

const status = (res: { statusCode: number; payload: string }, esperado: number) =>
  expect(res.statusCode, res.payload).toBe(esperado);
const msg = (res: { payload: string }) => json(res).error.message as string;

type Limites = { limiteDescontoPecas?: number | null; limiteDescontoServicos?: number | null };
const naOficina = (l: Limites) => owner.call('/api/v1/configuracoes', l, 'PUT');

beforeAll(async () => {
  migrar(T);
  app = (await import('../src/server.js')).app;
  await app.ready();
}, 120000);
afterAll(async () => {
  await app?.close();
});
beforeEach(async () => {
  await naOficina({ limiteDescontoPecas: null, limiteDescontoServicos: null });
});

async function servico(desconto: number, valor = 100) {
  const tipo = await owner.criarTipoServico();
  return { tipo: 'MAO_OBRA', tipoServicoId: tipo.id, descricao: 'Serviço', quantidade: 1, precoUnitario: valor, desconto };
}
const postItem = async (osId: string, desconto: number, quem = recep, valor = 100) =>
  quem.raw('POST', `/api/v1/os/${osId}/itens`, await servico(desconto, valor));
const putOs = (osId: string, data: unknown, quem = recep) => quem.raw('PUT', `/api/v1/os/${osId}`, data);

describe('M1 — a linha do usuário nasce no primeiro acesso', () => {
  it('recepção sem linha prévia: linha criada, aparece para o dono, 10% vale e 50% é 422', async () => {
    const sub = `novo-recep-${sufixo()}`;
    const api = de('receptionist', sub, `:${sub}@oficina.local:Maria Souza`);
    expect(await linhas(sub)).toHaveLength(0);
    await api.get('/api/v1/os');

    const [linha] = await linhas(sub);
    expect(linha).toMatchObject({ role: 'RECEPTIONIST', nome: 'Maria Souza', email: `${sub}@oficina.local` });
    const lista = (await owner.get('/api/v1/usuarios')).data;
    expect(lista.find((u: any) => u.id === linha!.id)).toMatchObject({ nome: 'Maria Souza' });

    status(await owner.raw('PUT', `/api/v1/usuarios/${linha!.id}/limites-desconto`, { limiteDescontoServicos: 10 }), 200);
    const { osId } = await owner.criarOsVazia();
    const res = await postItem(osId, 0.5, api);
    status(res, 422);
    expect(msg(res)).toContain('limite do usuário');
    status(await postItem(osId, 0.1, api), 200);
  });

  it('sem claims de nome/e-mail e com e-mail já usado por outra linha: não falha e não colide', async () => {
    const email = `repetido-${sufixo()}@oficina.local`;
    const a = `colide-a-${sufixo()}`;
    const b = `colide-b-${sufixo()}`;
    const c = `colide-c-${sufixo()}`;
    await de('mechanic', a, `:${email}`).get('/api/v1/os');
    await de('mechanic', b, `:${email}`).get('/api/v1/os');
    await de('mechanic', c).get('/api/v1/os');

    expect((await linhas(a))[0]).toMatchObject({ email, role: 'MECHANIC' });
    expect((await linhas(b))[0]!.email).not.toBe(email);
    expect((await linhas(c))[0]!.nome).toBeTruthy();
    expect((await linhas(c))[0]!.email).toContain('@sem-email.invalid');
  });

  it('requisições paralelas de um usuário novo: nenhuma 500 e uma linha só', async () => {
    const sub = `paralelo-${sufixo()}`;
    const api = de('manager', sub, `:${sub}@oficina.local`);
    const res = await Promise.all(Array.from({ length: 8 }, () => api.raw('GET', '/api/v1/os')));
    expect(res.map((r) => r.statusCode)).toEqual(Array(8).fill(200));
    expect(await linhas(sub)).toHaveLength(1);
  });

  it('papel novo no token atualiza a linha sem apagar o limite gravado', async () => {
    const sub = `promovido-${sufixo()}`;
    await de('mechanic', sub).get('/api/v1/os');
    const [antes] = await linhas(sub);
    await owner.call(`/api/v1/usuarios/${antes!.id}/limites-desconto`, { limiteDescontoPecas: 3 }, 'PUT');
    await de('receptionist', sub, ':novo@oficina.local:Nome Novo').get('/api/v1/os');
    const [depois] = await linhas(sub);
    expect(depois).toMatchObject({ role: 'RECEPTIONIST', nome: 'Nome Novo', email: 'novo@oficina.local' });
    expect(Number(depois!.limiteDescontoPecas)).toBe(3);
  });

  it('token de cliente e token recusado não criam linha', async () => {
    const sub = `cliente-${sufixo()}`;
    await de('customer', sub).raw('GET', '/api/v1/notificacoes');
    expect(await linhas(sub)).toHaveLength(0);
    status(await app.inject({ method: 'GET', url: '/api/v1/os', headers: { authorization: 'Bearer lixo' } }), 401);
  });
});

describe('m1 — desconto do item + desconto geral não passam do teto', () => {
  it('10% no item já gravado: 10% geral dá 19% efetivo → 422; o dono grava', async () => {
    await naOficina({ limiteDescontoServicos: 10, limiteDescontoPecas: 10 });
    const { osId } = await owner.criarOsVazia();
    status(await postItem(osId, 0.1, recep, 200), 200);

    const res = await putOs(osId, { desconto: 0.1 });
    status(res, 422);
    expect(msg(res)).toContain('19%');
    expect(msg(res)).toContain('em serviços');
    expect(Number((await owner.buscarOs(osId)).total)).toBe(180);
    status(await putOs(osId, { desconto: 0.1 }, owner), 200);
  });

  it('geral 10% primeiro: item com 10% → 422; item sem desconto passa', async () => {
    await naOficina({ limiteDescontoServicos: 10 });
    const { osId } = await owner.criarOsVazia();
    status(await postItem(osId, 0), 200);
    status(await putOs(osId, { desconto: 0.1 }), 200);
    const res = await postItem(osId, 0.1);
    status(res, 422);
    expect(msg(res)).toContain('efetivo');
    expect((await owner.buscarOs(osId)).itens).toHaveLength(1);
    status(await postItem(osId, 0), 200);
  });

  it('editar o desconto do item e reaprovar também olham o efetivo', async () => {
    await naOficina({ limiteDescontoServicos: 10 });
    const { osId } = await owner.criarOsVazia();
    const item = json(await postItem(osId, 0)).data;
    status(await putOs(osId, { desconto: 0.1 }), 200);
    status(await recep.raw('PUT', `/api/v1/os/${osId}/itens/${item.id}`, { desconto: 0.05 }), 422);

    await owner.call(`/api/v1/os/${osId}/itens/${item.id}`, { desconto: 0.1 }, 'PUT');
    const url = `/api/v1/os/${osId}/itens/${item.id}/aprovacao`;
    const patch = (aprovado: boolean) =>
      app.inject({
        method: 'PATCH',
        url,
        headers: { authorization: `Bearer teste:receptionist:${T}:r2-receptionist-${RUN}` },
        payload: { aprovado },
      });
    status(await patch(false), 200);
    status(await patch(true), 422);
  });

  it('remover o item sem desconto não pode concentrar o efetivo acima do teto', async () => {
    await naOficina({ limiteDescontoServicos: 10 });
    const { osId } = await owner.criarOsVazia();
    const semDesconto = json(await postItem(osId, 0, recep, 900)).data;
    status(await putOs(osId, { desconto: 0.1 }), 200);
    status(await postItem(osId, 0, recep), 200);
    await owner.call(`/api/v1/os/${osId}/itens`, await servico(0.1, 100));
    status(await postItem(osId, 0, recep), 200); // efetivo cai (10,8% → 10,75%): não aumenta, passa
    status(await recep.raw('DELETE', `/api/v1/os/${osId}/itens/${semDesconto.id}`), 422);
    status(await owner.raw('DELETE', `/api/v1/os/${osId}/itens/${semDesconto.id}`), 200);
  });

  it('não é retroativo: efetivo antigo acima do teto não trava o que não aumenta o desconto', async () => {
    const { osId } = await owner.criarOsVazia();
    status(await postItem(osId, 0.1, owner), 200);
    status(await putOs(osId, { desconto: 0.3 }, owner), 200);
    await naOficina({ limiteDescontoServicos: 10, limiteDescontoPecas: 10 });
    status(await putOs(osId, { desconto: 0.3, observacoes: 'ok' }), 200);
    status(await postItem(osId, 0), 200);
    status(await postItem(osId, 0.1), 422);
  });
});

describe('m2 — portal: mudança só de preço', () => {
  async function orcamento() {
    const { osId, clienteId } = await owner.criarOsVazia();
    const item = await owner.call(`/api/v1/os/${osId}/itens`, await servico(0, 200));
    await owner.transitar(osId, 'AGUARDANDO_APROVACAO');
    const { signJwt } = await import('../src/modules/portal/portal.jwt.js');
    const token = signJwt({ tenantSchema: T, clienteId, telefone: '11999999999' }, 'segredo-descartavel-de-teste', 600);
    const headers = { authorization: `Bearer ${token}` };
    const ver = async () => json(await app.inject({ method: 'GET', url: `/api/v1/portal/os/${osId}`, headers })).data;
    const aprovar = (payload: object) =>
      app.inject({ method: 'POST', url: `/api/v1/portal/os/${osId}/aprovar`, headers, payload });
    return { osId, itemId: item.id as string, ver, aprovar };
  }

  it('preço mudou depois de exibido → 409 e nada gravado; com a versão nova, aprova', async () => {
    const o = await orcamento();
    const visto = await o.ver();
    await owner.call(`/api/v1/os/${o.osId}/itens/${o.itemId}`, { tipo: 'MAO_OBRA', precoUnitario: 900 }, 'PUT');

    const res = await o.aprovar({ itensExibidos: [o.itemId], versaoExibida: visto.updatedAt });
    status(res, 409);
    expect(msg(res)).toContain('O orçamento mudou');
    expect((await owner.buscarOs(o.osId)).status).toBe('AGUARDANDO_APROVACAO');
    status(await o.aprovar({ itensExibidos: [o.itemId], versaoExibida: (await o.ver()).updatedAt }), 200);
  });

  it('sem versão, segue como antes', async () => {
    const o = await orcamento();
    await owner.call(`/api/v1/os/${o.osId}/itens/${o.itemId}`, { tipo: 'MAO_OBRA', precoUnitario: 900 }, 'PUT');
    status(await o.aprovar({ itensExibidos: [o.itemId] }), 200);
  });
});

describe('m3 — limite do cliente só por dono/gerente', () => {
  it('recepção edita o cliente, mas não o limite (403 se vier diferente do atual)', async () => {
    const cliente = await owner.criarCliente({ limiteDescontoPecas: 5 });
    const url = `/api/v1/clientes/${cliente.id}`;
    for (const body of [{ limiteDescontoPecas: 50 }, { limiteDescontoPecas: null }, { limiteDescontoServicos: 0 }]) {
      status(await recep.raw('PUT', url, body), 403);
    }
    status(await recep.raw('PUT', url, { observacoes: 'x', limiteDescontoPecas: 5, limiteDescontoServicos: null }), 200);
    expect(Number((await owner.get(url)).data.limiteDescontoPecas)).toBe(5);
    status(await manager.raw('PUT', url, { limiteDescontoPecas: 8 }), 200);
    status(await owner.raw('PUT', url, { limiteDescontoPecas: 9 }), 200);
  });

  it('na criação, recepção não define limite (vazio é aceito)', async () => {
    const base = { tipo: 'PF', nome: `Cliente ${sufixo()}` };
    status(await recep.raw('POST', '/api/v1/clientes', { ...base, limiteDescontoPecas: 90 }), 403);
    status(
      await recep.raw('POST', '/api/v1/clientes', { ...base, limiteDescontoPecas: null, limiteDescontoServicos: null }),
      200,
    );
    status(await manager.raw('POST', '/api/v1/clientes', { ...base, limiteDescontoPecas: 4 }), 200);
  });
});
