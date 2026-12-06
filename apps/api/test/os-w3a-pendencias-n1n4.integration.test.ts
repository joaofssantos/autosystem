import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { FastifyInstance } from 'fastify';

import { json, makeApi, sufixo } from './helpers/api.js';
import { migrar } from './helpers/tenants.js';

// W3-B anexo — pendências N1–N4 do QA da W3-A (rodada 2).

vi.mock('@clerk/backend', () => ({
  async verifyToken(token: string) {
    const [prefixo, role, schema] = String(token).split(':');
    if (prefixo !== 'teste') throw new Error('token inválido (stub de teste)');
    return { sub: `teste-${role}`, role, tenantSchema: schema, tenantId: schema };
  },
}));
process.env.CLERK_JWT_KEY = 'chave-falsa-de-teste';
process.env.JWT_PORTAL_SECRET = 'segredo-descartavel-de-teste';

const TA = `tenant_n1n4_${sufixo()}`;
let app: FastifyInstance;
const como = (role: string) => makeApi(() => app, { authorization: `Bearer teste:${role}:${TA}` });
const prisma = async () => (await import('../src/lib/prisma-tenant.js')).getPrismaClient(TA);
const owner = como('owner');
const recep = como('receptionist');
const mec = como('mechanic');
type Api = ReturnType<typeof como>;

const addItem = (api: Api, osId: string, body: Record<string, unknown>) => api.raw('POST', `/api/v1/os/${osId}/itens`, body);
const putItem = (api: Api, osId: string, itemId: string, body: Record<string, unknown>) => api.raw('PUT', `/api/v1/os/${osId}/itens/${itemId}`, body);
const patchCusto = (api: Api, osId: string, itemId: string, body: Record<string, unknown>) =>
  api.raw('PATCH', `/api/v1/os/${osId}/itens/${itemId}/custo`, body);
const compra = { tipo: 'PECA', origem: 'COMPRA_OS', descricao: 'Comprada', quantidade: 2, precoUnitario: 80 };

async function osComCompra(extra: Record<string, unknown> = {}) {
  const { osId } = await owner.criarOsVazia();
  const res = await addItem('custoUnitario' in extra ? owner : recep, osId, { ...compra, ...extra }); // recepção: custo pendente
  expect(res.statusCode, res.payload).toBe(200);
  return { osId, itemId: json(res).data.id as string };
}
const esperar = (ms: number) => new Promise((r) => setTimeout(r, ms));

beforeAll(async () => {
  migrar(TA);
  app = (await import('../src/server.js')).app;
  await app.ready();
}, 240000);
afterAll(async () => {
  await app?.close();
});

describe('N1 — lost update: PUT do item lê o item DEPOIS de travar a OS', () => {
  it('duas transações reais: o PATCH de custo (segurando a trava) não é desfeito pelo PUT concorrente', async () => {
    const { osId, itemId } = await osComCompra(); // custo pendente (NULL)
    const db = await prisma();
    let liberar!: () => void;
    const solta = new Promise<void>((r) => (liberar = r));
    let travou!: () => void;
    const travada = new Promise<void>((r) => (travou = r));

    // Transação A: trava a OS e segura; é o que o PATCH /custo faz (travarOs → update do custo).
    const a = db.$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT id FROM ordens_servico WHERE id = ${osId} FOR UPDATE`;
        travou();
        await solta;
        await tx.osItem.update({ where: { id: itemId }, data: { custoUnitario: 12.5, custoInformadoPor: 'teste-owner', custoInformadoEm: new Date() } });
      },
      { timeout: 60000, maxWait: 60000 },
    );
    await travada;

    // Transação B (PUT real pela API): lê o item e bloqueia na trava de A.
    const b = putItem(owner, osId, itemId, { descricao: 'Descrição nova' });
    // Espera o PUT realmente ficar bloqueado esperando a trava (sessão em Lock).
    for (let i = 0; i < 100; i++) {
      const [{ n }] = await db.$queryRaw<Array<{ n: bigint }>>`SELECT count(*)::bigint AS n FROM pg_stat_activity WHERE wait_event_type = 'Lock' AND query ILIKE '%FOR UPDATE%'`;
      if (Number(n) > 0) break;
      await esperar(50);
    }
    liberar();
    await a;
    const res = await b;
    expect(res.statusCode, res.payload).toBe(200);

    const item = await db.osItem.findUniqueOrThrow({ where: { id: itemId } });
    expect(Number(item.custoUnitario)).toBe(12.5); // RED: ficava NULL (lido antes da trava)
    expect(item.custoInformadoPor).toBe('teste-owner');
    expect(item.descricao).toBe('Descrição nova');
  });
});

describe('N2 (API) — manter o mesmo fornecedor, mesmo inativo', () => {
  it('PATCH /custo e PUT aceitam o fornecedor já gravado (inativo); outro inativo ou fora continua 400', async () => {
    const f1 = (await owner.call('/api/v1/fornecedores', { nome: `F1 ${sufixo()}` })).id as string;
    const f2 = (await owner.call('/api/v1/fornecedores', { nome: `F2 ${sufixo()}` })).id as string;
    const { osId, itemId } = await osComCompra({ fornecedorId: f1, custoUnitario: 10 });
    await owner.call(`/api/v1/fornecedores/${f1}`, { ativo: false }, 'PUT');
    await owner.call(`/api/v1/fornecedores/${f2}`, { ativo: false }, 'PUT');

    const mantem = await patchCusto(owner, osId, itemId, { custoUnitario: 11, fornecedorId: f1 });
    expect(mantem.statusCode, mantem.payload).toBe(200);
    expect(json(mantem).data.fornecedor.id).toBe(f1);
    expect(json(mantem).data.fornecedor).toBeTruthy();
    const mantemPut = await putItem(owner, osId, itemId, { fornecedorId: f1, custoUnitario: 12 });
    expect(mantemPut.statusCode, mantemPut.payload).toBe(200);

    expect((await patchCusto(owner, osId, itemId, { custoUnitario: 11, fornecedorId: f2 })).statusCode).toBe(400);
    expect((await putItem(owner, osId, itemId, { fornecedorId: f2 })).statusCode).toBe(400);
    // limpar o fornecedor (null) continua valendo
    const limpa = await patchCusto(owner, osId, itemId, { custoUnitario: 11, fornecedorId: null });
    expect(limpa.statusCode, limpa.payload).toBe(200);
    expect(json(limpa).data.fornecedorId).toBeNull();
  });
});

describe('N3 — custoInformadoPor/Em são campos de custo', () => {
  it('recepção e mecânico não recebem os campos; o dono recebe', async () => {
    const { osId, itemId } = await osComCompra();
    expect((await patchCusto(owner, osId, itemId, { custoUnitario: 9 })).statusCode).toBe(200);
    const dono = json(await owner.raw('GET', `/api/v1/os/${osId}`)).data.itens[0];
    expect(dono.custoInformadoPor).toBeTruthy();
    for (const quem of [recep, mec]) {
      const item = json(await quem.raw('GET', `/api/v1/os/${osId}`)).data.itens[0];
      expect('custoInformadoPor' in item).toBe(false);
      expect('custoInformadoEm' in item).toBe(false);
      expect('custoUnitario' in item).toBe(false);
    }
    const put = json(await putItem(recep, osId, itemId, { quantidade: 3 })).data;
    expect('custoInformadoPor' in put).toBe(false);
    expect('custoInformadoEm' in put).toBe(false);
  });
});

describe('N4 — limpar o custo limpa a auditoria', () => {
  it('sair de COMPRA_OS zera custo_informado_por/em', async () => {
    const { osId, itemId } = await osComCompra();
    expect((await patchCusto(owner, osId, itemId, { custoUnitario: 9 })).statusCode).toBe(200);
    const p = (await owner.call('/api/v1/estoque/produtos', { nome: `P ${sufixo()}`, categoria: 'PECA', precoCompra: 5, precoVenda: 50 })).id;
    const res = await putItem(owner, osId, itemId, { origem: 'ESTOQUE', produtoId: p });
    expect(res.statusCode, res.payload).toBe(200);
    const item = await (await prisma()).osItem.findUniqueOrThrow({ where: { id: itemId } });
    expect(item.custoUnitario).toBeNull();
    expect(item.custoInformadoPor).toBeNull(); // RED: ficava preenchido
    expect(item.custoInformadoEm).toBeNull();
  });

  it('troca de origem feita por quem não vê custo (custo vira pendente) também zera a auditoria', async () => {
    const { osId, itemId } = await osComCompra();
    expect((await patchCusto(owner, osId, itemId, { custoUnitario: 9 })).statusCode).toBe(200);
    const p = (await owner.call('/api/v1/estoque/produtos', { nome: `P ${sufixo()}`, categoria: 'PECA', precoCompra: 5, precoVenda: 50 })).id;
    // ESTOQUE → COMPRA_OS pela recepção: custo nulo, sem rastro de quem informou
    expect((await putItem(owner, osId, itemId, { origem: 'ESTOQUE', produtoId: p })).statusCode).toBe(200);
    expect((await putItem(recep, osId, itemId, { origem: 'COMPRA_OS', precoUnitario: 70 })).statusCode).toBe(200);
    const item = await (await prisma()).osItem.findUniqueOrThrow({ where: { id: itemId } });
    expect(item.custoUnitario).toBeNull();
    expect(item.custoInformadoPor).toBeNull();
    expect(item.custoInformadoEm).toBeNull();
  });
});
