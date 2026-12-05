import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { FastifyInstance } from 'fastify';

import { json, makeApi, sufixo } from './helpers/api.js';
import { migrar } from './helpers/tenants.js';

// W1-8 — limites de desconto (j-20261205-py) .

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
const T1 = `tenant_anexo_${RUN}`;

let app: FastifyInstance;
const de = (role: string, sub?: string) =>
  makeApi(() => app, { authorization: `Bearer teste:${role}:${T1}${sub ? `:${sub}` : ''}` });
const owner = de('owner');

const prisma = async () => (await import('../src/lib/prisma-tenant.js')).getPrismaClient(T1);

beforeAll(async () => {
  migrar(T1);
  app = (await import('../src/server.js')).app;
  await app.ready();
}, 120000);
afterAll(async () => {
  await app?.close();
});

const status = (res: { statusCode: number; payload: string }, esperado: number) =>
  expect(res.statusCode, res.payload).toBe(esperado);
const msg = (res: { payload: string }) => json(res).error.message as string;

// ---- Anexos da W1-7 ----

async function portal(clienteId: string) {
  const { signJwt } = await import('../src/modules/portal/portal.jwt.js');
  const token = signJwt({ tenantSchema: T1, clienteId, telefone: '11999999999' }, process.env.JWT_PORTAL_SECRET!, 600);
  const headers = { authorization: `Bearer ${token}` };
  return {
    aprovar: (osId: string, body?: unknown) =>
      app.inject({ method: 'POST', url: `/api/v1/portal/os/${osId}/aprovar`, headers, payload: body as any }),
  };
}

async function orcamento() {
  const base = await owner.criarOsVazia();
  const a = await owner.adicionarMaoObra(base.osId, 200);
  const b = await owner.adicionarMaoObra(base.osId, 100);
  await owner.transitar(base.osId, 'AGUARDANDO_APROVACAO');
  return { ...base, a: a.id as string, b: b.id as string };
}

describe('A1 — orçamento mudou depois que o cliente abriu o portal', () => {
  it('409 quando há item que o cliente não viu; nada muda; com a lista nova aprova', async () => {
    const o = await orcamento();
    const cliente = await portal(o.clienteId);
    const novo = await owner.adicionarMaoObra(o.osId, 50);

    for (const corpo of [
      { itensAprovados: [o.a], itensExibidos: [o.a, o.b] },
      { itensExibidos: [o.a, o.b] },
    ]) {
      const res = await cliente.aprovar(o.osId, corpo);
      status(res, 409);
      expect(msg(res)).toBe('O orçamento mudou, recarregue a página');
    }
    const os = await owner.buscarOs(o.osId);
    expect(os.status).toBe('AGUARDANDO_APROVACAO');
    expect(os.itens.every((i: any) => i.aprovado && !i.aprovadoPor)).toBe(true);

    status(await cliente.aprovar(o.osId, { itensAprovados: [o.a], itensExibidos: [o.a, o.b, novo.id] }), 200);
  });

  it('409 quando a equipe removeu um item que o cliente ainda via', async () => {
    const o = await orcamento();
    await owner.ok('DELETE', `/api/v1/os/${o.osId}/itens/${o.b}`);
    const res = await (await portal(o.clienteId)).aprovar(o.osId, { itensAprovados: [o.a, o.b], itensExibidos: [o.a, o.b] });
    status(res, 409);
  });
});

describe('A4 — cliente com pagamento lançado', () => {
  it('recusar item mostra mensagem própria do portal e a trava continua', async () => {
    const o = await orcamento();
    const forma = await owner.formaPix();
    await owner.call(`/api/v1/os/${o.osId}/pagamentos`, { formaPagamentoId: forma.id, valor: 50 });
    const cliente = await portal(o.clienteId);

    const res = await cliente.aprovar(o.osId, { itensAprovados: [o.a] });
    status(res, 422);
    expect(msg(res)).toBe('Este orçamento já tem pagamento registrado; fale com a oficina para alterar itens');
    expect((await owner.buscarOs(o.osId)).status).toBe('AGUARDANDO_APROVACAO');
    status(await cliente.aprovar(o.osId), 200);
  });
});

describe('A5 — contador de OS do painel do mecânico', () => {
  it('conta só OS com item aprovado do mecânico', async () => {
    const mec = de('mechanic', `mec-${RUN}`);
    const func = await owner.call('/api/v1/funcionarios', { nome: `Mec ${sufixo()}`, tipoComissao: 'PERCENTUAL' });
    await (await prisma()).usuario.create({
      data: { clerkId: `mec-${RUN}`, nome: 'Mec', email: `mec-${RUN}@teste.local`, role: 'MECHANIC', funcionarioId: func.id },
    });
    const comItem = await owner.criarOsVazia();
    await owner.adicionarMaoObra(comItem.osId, 100, func.id);
    const reprovada = await owner.criarOsVazia();
    const item = await owner.adicionarMaoObra(reprovada.osId, 100, func.id);
    status(await owner.raw('PATCH' as any, `/api/v1/os/${reprovada.osId}/itens/${item.id}/aprovacao`, { aprovado: false }), 200);

    const dash = (await mec.get('/api/v1/dashboard/operacional')).data;
    expect(dash.os.abertas).toBe(1);
  });
});
