import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { FastifyInstance } from 'fastify';

import { addDias, hoje, json, makeApi, sufixo } from './helpers/api.js';
import { migrar } from './helpers/tenants.js';

// W1-6 — cobrança de inadimplentes por mensagem (j-20261206-20).

vi.mock('@clerk/backend', () => ({
  async verifyToken(token: string) {
    const [prefixo, role, schema] = String(token).split(':');
    if (prefixo !== 'teste') throw new Error('token inválido (stub de teste)');
    return { sub: `teste-${role}`, role, tenantSchema: schema, tenantId: schema };
  },
}));
vi.mock('../src/jobs/whatsapp.job.js', () => ({
  whatsappQueue: { add: vi.fn(async () => ({})) },
  registerWhatsappJob: vi.fn(),
}));
process.env.CLERK_JWT_KEY = 'chave-falsa-de-teste';

const RUN = sufixo();
const T1 = `tenant_cob_a_${RUN}`;
const T2 = `tenant_cob_b_${RUN}`;
const T3 = `tenant_cob_job_${RUN}`;

let app: FastifyInstance;
const de = (role: string, schema = T1) => makeApi(() => app, { authorization: `Bearer teste:${role}:${schema}` });
const owner = de('owner');
const manager = de('manager');
const recep = de('receptionist');
const mecanico = de('mechanic');
const ownerT2 = de('owner', T2);
const ownerJob = de('owner', T3);

beforeAll(async () => {
  migrar(T1);
  migrar(T2);
  migrar(T3);
  app = (await import('../src/server.js')).app;
  await app.ready();
}, 180000);
afterAll(async () => {
  await app?.close();
});

const prisma = async (schema = T1) => (await import('../src/lib/prisma-tenant.js')).getPrismaClient(schema);
const spy = async () => (await import('../src/jobs/whatsapp.job.js')).whatsappQueue.add as unknown as ReturnType<typeof vi.fn>;
const cobrancas = async () =>
  (await spy()).mock.calls.map((c) => c[1] as Record<string, any>).filter((d) => d.interacaoTipo === 'COBRANCA');
beforeEach(async () => (await spy()).mockClear());

const fone = () => `11${String(Math.floor(Math.random() * 1e9)).padStart(9, '0')}`;
const dmy = (iso: string) => iso.split('-').reverse().join('/');

/** Cliente inadimplente: OS a prazo de `valor`, parcela única vencida há `diasAtraso` dias. */
async function inadimplente(
  _quem: ReturnType<typeof de>,
  schema: string,
  o: { valor?: number; diasAtraso?: number; whatsapp?: boolean; nome?: string } = {},
) {
  const { valor = 300, diasAtraso = 10, whatsapp = true } = o;
  const api = de('owner', schema);
  const cliente = await api.criarCliente({ ...(whatsapp ? { whatsapp: fone() } : {}), ...(o.nome ? { nome: o.nome } : {}) });
  const { osId } = await api.criarOsDe(valor, cliente.id);
  const credito = await api.formaCredito();
  await api.call(`/api/v1/os/${osId}/pagamentos`, { formaPagamentoId: credito.id, valor, parcelas: 1, efetuadoEm: hoje() });
  const db = await prisma(schema);
  await db.tituloReceber.updateMany({
    where: { clienteId: cliente.id },
    data: { vencimento: new Date(`${addDias(hoje(), -diasAtraso)}T00:00:00.000Z`) },
  });
  const os = await db.ordemServico.findUniqueOrThrow({ where: { id: osId } });
  return { cliente, osId, numeroOs: os.numero, vencimento: addDias(hoje(), -diasAtraso) };
}

const cobrar = (api: ReturnType<typeof de>, clienteId: string, body: unknown = {}) =>
  api.raw('POST', `/api/v1/financeiro/inadimplentes/${clienteId}/cobrar`, body);

describe('Enviar cobrança manual (D-W16-2/3)', () => {
  it('monta a mensagem com valor, vencimento, parcelas e origem; registra a interação COBRANCA', async () => {
    const x = await inadimplente(recep, T1, { valor: 300, diasAtraso: 10, nome: 'Zeca Cobrança' });
    const res = await cobrar(recep, x.cliente.id);
    expect(res.statusCode, res.payload).toBe(200);
    const [envio] = await cobrancas();
    expect(envio).toBeTruthy();
    expect(envio!.para).toBe(x.cliente.whatsapp);
    expect(envio!.clienteId).toBe(x.cliente.id);
    expect(envio!.mensagem).toContain('Zeca Cobrança');
    expect(envio!.mensagem).toContain('R$ 300,00');
    expect(envio!.mensagem).toContain(dmy(x.vencimento));
    expect(envio!.mensagem).toContain(x.numeroOs);
    const db = await prisma();
    const ints = await db.interacaoCrm.findMany({ where: { clienteId: x.cliente.id, tipo: 'COBRANCA' } });
    expect(ints).toHaveLength(1);
    expect(ints[0]!.mensagem).toBe(envio!.mensagem);
    expect(envio!.interacaoId).toBe(ints[0]!.id);
  });

  it('cliente sem WhatsApp → 422; mecânico → 403; cliente em dia → 422', async () => {
    const sem = await inadimplente(owner, T1, { whatsapp: false });
    const r1 = await cobrar(owner, sem.cliente.id);
    expect(r1.statusCode).toBe(422);
    expect(json(r1).error.message).toMatch(/WhatsApp/);
    const com = await inadimplente(owner, T1);
    expect((await cobrar(mecanico, com.cliente.id)).statusCode).toBe(403);
    const emDia = await owner.criarCliente({ whatsapp: fone() });
    expect((await cobrar(owner, emDia.id)).statusCode).toBe(422);
    expect(await cobrancas()).toHaveLength(0);
  });

  it('antispam: 2ª cobrança no intervalo → 422 com a data; só o dono força; força → 200', async () => {
    const x = await inadimplente(manager, T1);
    expect((await cobrar(manager, x.cliente.id)).statusCode).toBe(200);
    const r2 = await cobrar(manager, x.cliente.id);
    expect(r2.statusCode).toBe(422);
    expect(json(r2).error.message).toMatch(/Cobrança já enviada em \d{2}\/\d{2}/);
    expect((await cobrar(manager, x.cliente.id, { forcar: true })).statusCode).toBe(403);
    expect((await cobrar(owner, x.cliente.id, { forcar: true })).statusCode).toBe(200);
    expect(await cobrancas()).toHaveLength(2);
  });

  it('cobrança anterior com status ERRO não conta para o antispam', async () => {
    const x = await inadimplente(manager, T1);
    expect((await cobrar(manager, x.cliente.id)).statusCode).toBe(200);
    await (await prisma()).interacaoCrm.updateMany({ where: { clienteId: x.cliente.id, tipo: 'COBRANCA' }, data: { status: 'ERRO', erro: 'falhou' } });
    expect((await cobrar(manager, x.cliente.id)).statusCode).toBe(200);
    // agora a última válida (ENVIADO) bloqueia de novo
    expect((await cobrar(manager, x.cliente.id)).statusCode).toBe(422);
  });

  it('duas cobranças simultâneas → um único envio', async () => {
    const x = await inadimplente(owner, T1);
    const [a, b] = await Promise.all([cobrar(owner, x.cliente.id), cobrar(recep, x.cliente.id)]);
    expect([a.statusCode, b.statusCode].sort()).toEqual([200, 422]);
    expect(await cobrancas()).toHaveLength(1);
  });

  it('falha ao enfileirar desfaz a reivindicação (pode tentar de novo)', async () => {
    const x = await inadimplente(owner, T1);
    (await spy()).mockRejectedValueOnce(new Error('fila fora'));
    expect((await cobrar(owner, x.cliente.id)).statusCode).toBeGreaterThanOrEqual(500);
    const db = await prisma();
    expect(await db.interacaoCrm.count({ where: { clienteId: x.cliente.id, tipo: 'COBRANCA' } })).toBe(0);
    expect((await cobrar(owner, x.cliente.id)).statusCode).toBe(200);
  });

  it('isolamento: cliente de outro tenant não é cobrável', async () => {
    const x = await inadimplente(owner, T1);
    expect((await cobrar(ownerT2, x.cliente.id)).statusCode).toBe(404);
  });
});

describe('Lista e histórico (D-W16-5)', () => {
  it('lista mostra a última cobrança (data e status); histórico filtra por tipo', async () => {
    const x = await inadimplente(owner, T1);
    const antes = (await owner.get('/api/v1/financeiro/inadimplentes')).data.find((c: any) => c.clienteId === x.cliente.id);
    expect(antes.ultimaCobranca).toBeNull();
    await cobrar(owner, x.cliente.id);
    const depois = (await owner.get('/api/v1/financeiro/inadimplentes')).data.find((c: any) => c.clienteId === x.cliente.id);
    expect(depois.ultimaCobranca.status).toBe('ENVIADO');
    expect(depois.ultimaCobranca.em).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    const db = await prisma();
    await db.interacaoCrm.create({ data: { clienteId: x.cliente.id, tipo: 'MANUAL', canal: 'whatsapp', mensagem: 'oi' } });
    const hist = await owner.get(`/api/v1/crm/interacoes?clienteId=${x.cliente.id}&tipo=COBRANCA`);
    expect(hist.data).toHaveLength(1);
    expect(hist.data[0].tipo).toBe('COBRANCA');
  });

  it('venda de balcão a prazo com cliente entra na lista e a origem usa o código da venda', async () => {
    const cliente = await owner.criarCliente({ whatsapp: fone() });
    const prod = await owner.call('/api/v1/estoque/produtos', { nome: `P ${sufixo()}`, categoria: 'FILTRO', precoCompra: 10, precoVenda: 50 });
    await owner.call('/api/v1/estoque/movimentacoes', { produtoId: prod.id, tipo: 'ENTRADA', quantidade: 5, custo: 10, motivo: 't' });
    const v = await owner.call('/api/v1/balcao/vendas', { clienteId: cliente.id });
    await owner.call(`/api/v1/balcao/vendas/${v.id}/itens`, { produtoId: prod.id, quantidade: 1 });
    const credito = await owner.formaCredito();
    await owner.call(`/api/v1/balcao/vendas/${v.id}/finalizar`, { pagamentos: [{ formaPagamentoId: credito.id, valor: 50, parcelas: 1 }] });
    const db = await prisma();
    await db.tituloReceber.updateMany({ where: { clienteId: cliente.id }, data: { vencimento: new Date(`${addDias(hoje(), -5)}T00:00:00.000Z`) } });
    const venda = await db.venda.findUniqueOrThrow({ where: { id: v.id } });
    const lista = (await owner.get('/api/v1/financeiro/inadimplentes')).data;
    expect(lista.some((c: any) => c.clienteId === cliente.id)).toBe(true);
    expect((await cobrar(owner, cliente.id)).statusCode).toBe(200);
    expect((await cobrancas())[0]!.mensagem).toContain(venda.numero);
  });
});

describe('Configuração (D-W16-1/3/4)', () => {
  it('padrões e validação', async () => {
    const c = (await owner.get('/api/v1/crm/lembretes')).data;
    expect(c.cobrancaAutomatica).toBe(false);
    expect(c.diasEntreCobrancas).toBe(7);
    expect(c.diasAtrasoMinimo).toBe(3);
    expect(c.mensagemCobranca).toContain('{valor}');
    const put = (b: unknown) => owner.raw('PUT', '/api/v1/crm/lembretes', b);
    expect((await put({ diasEntreCobrancas: 0 })).statusCode).toBe(400);
    expect((await put({ diasEntreCobrancas: 91 })).statusCode).toBe(400);
    expect((await put({ mensagemCobranca: '' })).statusCode).toBe(400);
    expect((await put({ mensagemCobranca: 'x'.repeat(501) })).statusCode).toBe(400);
    expect((await put({ diasAtrasoMinimo: -1 })).statusCode).toBe(400);
    expect((await put({ cobrancaAutomatica: false, diasEntreCobrancas: 7 })).statusCode).toBe(200);
  });
});

describe('Job crm-lembretes — cobrança automática (D-W16-4)', () => {
  const rodar = async (agora: Date, schema = T3) => {
    const { verificarLembretesCrm } = await import('../src/jobs/crm-lembretes.job.js');
    await verificarLembretesCrm(await prisma(schema), schema, agora);
  };
  const config = async (data: Record<string, unknown>, schema = T3) => {
    const db = await prisma(schema);
    const c = (await db.configuracaoCrm.findFirst()) ?? (await db.configuracaoCrm.create({ data: {} }));
    await db.configuracaoCrm.update({
      where: { id: c.id },
      data: { lembreteInatividade: false, lembreteAniversario: false, lembreteRevisao: false, ...data },
    });
  };
  const noonSP = (dia: string) => new Date(`${dia}T15:00:00Z`);

  it('desligada não envia; ligada envia só quem tem parcela vencida há ≥ N dias', async () => {
    const velho = await inadimplente(ownerJob, T3, { diasAtraso: 5 });
    const recente = await inadimplente(ownerJob, T3, { diasAtraso: 2 });
    const semZap = await inadimplente(ownerJob, T3, { diasAtraso: 9, whatsapp: false });
    await config({ cobrancaAutomatica: false, diasAtrasoMinimo: 3 });
    await rodar(noonSP(hoje()));
    expect(await cobrancas()).toHaveLength(0);

    await config({ cobrancaAutomatica: true });
    await rodar(noonSP(hoje()));
    const enviados = await cobrancas();
    const ids = enviados.map((e) => e.clienteId);
    expect(ids).toContain(velho.cliente.id);
    expect(ids).not.toContain(recente.cliente.id);
    expect(ids).not.toContain(semZap.cliente.id);
    expect(enviados.find((e) => e.clienteId === velho.cliente.id)!.mensagem).toContain('R$ 300,00');
  });

  it('2ª rodada no mesmo dia não reenvia; respeita o intervalo; depois dele reenvia', async () => {
    const x = await inadimplente(ownerJob, T3, { diasAtraso: 20 });
    await config({ cobrancaAutomatica: true, diasEntreCobrancas: 7, diasAtrasoMinimo: 3 });
    const d0 = hoje();
    const nCli = async () => (await cobrancas()).filter((e) => e.clienteId === x.cliente.id).length;
    await rodar(noonSP(d0));
    await rodar(noonSP(d0));
    expect(await nCli()).toBe(1);
    await rodar(noonSP(addDias(d0, 6)));
    expect(await nCli()).toBe(1);
    await rodar(noonSP(addDias(d0, 7)));
    expect(await nCli()).toBe(2);
  });

  it('dois jobs em paralelo → um envio por cliente', async () => {
    const x = await inadimplente(ownerJob, T3, { diasAtraso: 30 });
    await config({ cobrancaAutomatica: true, diasEntreCobrancas: 7, diasAtrasoMinimo: 3 });
    const d = noonSP(addDias(hoje(), 40));
    await Promise.all([rodar(d), rodar(d)]);
    expect((await cobrancas()).filter((e) => e.clienteId === x.cliente.id)).toHaveLength(1);
  });

  it('isolamento: rodar T3 não cobra clientes do T1', async () => {
    const naT1 = await inadimplente(owner, T1, { diasAtraso: 30 });
    await config({ cobrancaAutomatica: true });
    await rodar(noonSP(addDias(hoje(), 80)));
    expect((await cobrancas()).map((e) => e.clienteId)).not.toContain(naT1.cliente.id);
  });
});
