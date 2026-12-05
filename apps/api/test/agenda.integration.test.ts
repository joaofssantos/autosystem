import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { FastifyInstance } from 'fastify';

import { addDias, hoje, json, makeApi, sufixo } from './helpers/api.js';
import { migrar } from './helpers/tenants.js';

// W1-9 — agenda simples (j-20261205-tz). Dois schemas próprios.

vi.mock('@clerk/backend', () => ({
  async verifyToken(token: string) {
    const [prefixo, role, schema] = String(token).split(':');
    if (prefixo !== 'teste') throw new Error('token inválido (stub de teste)');
    return { sub: `teste-${role}`, role, tenantSchema: schema, tenantId: schema };
  },
}));
process.env.CLERK_JWT_KEY = 'chave-falsa-de-teste';

const RUN = sufixo();
const T1 = `tenant_agenda_a_${RUN}`;
const T2 = `tenant_agenda_b_${RUN}`;

let app: FastifyInstance;
const de = (role: string, schema = T1) => makeApi(() => app, { authorization: `Bearer teste:${role}:${schema}` });
const owner = de('owner');
const manager = de('manager');
const recep = de('receptionist');
const mechanic = de('mechanic');
const outro = de('owner', T2);

beforeAll(async () => {
  migrar(T1);
  migrar(T2);
  app = (await import('../src/server.js')).app;
  await app.ready();
}, 120000);
afterAll(async () => {
  await app?.close();
});

const prisma = async (schema = T1) => (await import('../src/lib/prisma-tenant.js')).getPrismaClient(schema);
const status = (res: { statusCode: number; payload: string }, esperado: number) =>
  expect(res.statusCode, res.payload).toBe(esperado);

/** Instante no fuso de São Paulo (UTC-3). */
const sp = (dia: string, hora = '10:00') => `${dia}T${hora}:00-03:00`;
const ontem = () => addDias(hoje(), -1);
const amanha = () => addDias(hoje(), 1);

async function base(api = owner) {
  const cliente = await api.criarCliente();
  const veiculo = await api.criarVeiculo(cliente.id);
  return { clienteId: cliente.id as string, veiculoId: veiculo.id as string };
}

async function agendar(extra: Record<string, unknown> = {}, api = owner) {
  const b = await base(api);
  return api.call('/api/v1/agenda', { ...b, inicio: sp(amanha()), descricao: 'Revisão', ...extra });
}

const listar = async (de_: string, ate: string, api = owner) =>
  (await api.get(`/api/v1/agenda?de=${de_}&ate=${ate}`)).data as any[];
const buscar = async (id: string) => (await owner.get(`/api/v1/agenda/${id}`)).data;
const situacao = (id: string, nova: string, api = owner) =>
  api.raw('POST', `/api/v1/agenda/${id}/situacao`, { situacao: nova });
const abrirOs = (id: string, body: unknown = { kmEntrada: 5000 }, api = owner) =>
  api.raw('POST', `/api/v1/agenda/${id}/abrir-os`, body);

describe('criação e atraso derivado', () => {
  it('nasce ABERTO com duração padrão de 60 min e registra quem criou', async () => {
    const criado = await agendar({}, recep);
    expect(criado).toMatchObject({ situacao: 'ABERTO', duracaoMin: 60, atrasado: false });
    const linha = await (await prisma()).agendamento.findUniqueOrThrow({ where: { id: criado.id } });
    expect(linha).toMatchObject({ createdBy: 'teste-receptionist', deletedAt: null });
  });

  it('situação enviada na criação é ignorada', async () => {
    const criado = await agendar({ situacao: 'REALIZADO' });
    expect(criado.situacao).toBe('ABERTO');
  });

  it('ontem em ABERTO volta atrasado; amanhã não; atrasado não é gravado', async () => {
    const velho = await agendar({ inicio: sp(ontem()) });
    const novo = await agendar({ inicio: sp(amanha()) });
    const dados = await listar(ontem(), amanha());
    expect(dados.find((a) => a.id === velho.id)).toMatchObject({ atrasado: true, situacao: 'ABERTO' });
    expect(dados.find((a) => a.id === novo.id)).toMatchObject({ atrasado: false });

    const atrasados = (await owner.get('/api/v1/agenda/atrasados')).data.map((a: any) => a.id);
    expect(atrasados).toContain(velho.id);
    expect(atrasados).not.toContain(novo.id);

    status(await situacao(velho.id, 'CANCELADO'), 200);
    expect(await buscar(velho.id)).toMatchObject({ atrasado: false });
  });

  it('o dia vira no fuso de São Paulo, não em UTC', async () => {
    const tarde = await agendar({ inicio: '2030-03-11T02:30:00.000Z' }); // 10/03 23:30 em SP
    const cedo = await agendar({ inicio: '2030-03-11T03:00:00.000Z' }); // 11/03 00:00 em SP
    const dia10 = (await listar('2030-03-10', '2030-03-10')).map((a) => a.id);
    expect(dia10).toContain(tarde.id);
    expect(dia10).not.toContain(cedo.id);
    const dia11 = (await listar('2030-03-11', '2030-03-11')).map((a) => a.id);
    expect(dia11).toContain(cedo.id);
    expect(dia11).not.toContain(tarde.id);
  });

  it('intervalo: ordena por início, valida de/ate e limita a 62 dias', async () => {
    const b = await agendar({ inicio: sp('2031-05-02', '15:00') });
    const a = await agendar({ inicio: sp('2031-05-02', '08:00') });
    await agendar({ inicio: sp('2031-05-09') });
    expect((await listar('2031-05-01', '2031-05-08')).map((x) => x.id)).toEqual([a.id, b.id]);
    status(await owner.raw('GET', '/api/v1/agenda?de=2031-01-01&ate=2031-03-03'), 200); // 62 dias
    status(await owner.raw('GET', '/api/v1/agenda?de=2031-01-01&ate=2031-03-04'), 400);
    status(await owner.raw('GET', '/api/v1/agenda?de=2031-05-02&ate=2031-05-01'), 400);
    status(await owner.raw('GET', '/api/v1/agenda'), 400);
    status(await owner.raw('GET', '/api/v1/agenda?de=2031-02-30&ate=2031-03-01'), 400);
  });

  it('veículo de outro cliente → 400; cliente inexistente → 400; sem veículo é aceito', async () => {
    const a = await base();
    const b = await base();
    const corpo = { clienteId: a.clienteId, inicio: sp(amanha()) };
    status(await owner.raw('POST', '/api/v1/agenda', { ...corpo, veiculoId: b.veiculoId }), 400);
    status(
      await owner.raw('POST', '/api/v1/agenda', { ...corpo, clienteId: '00000000-0000-4000-8000-000000000000' }),
      400,
    );
    const semVeiculo = await owner.call('/api/v1/agenda', corpo);
    expect(semVeiculo.veiculoId).toBeNull();
    status(await owner.raw('PUT', `/api/v1/agenda/${semVeiculo.id}`, { veiculoId: b.veiculoId }), 400);
    // Trocar o cliente sem trocar o veículo também não pode deixar veículo de outro cliente.
    const comVeiculo = await owner.call('/api/v1/agenda', { ...corpo, veiculoId: a.veiculoId });
    status(await owner.raw('PUT', `/api/v1/agenda/${comVeiculo.id}`, { clienteId: b.clienteId }), 400);
  });
});

describe('edição, transições e exclusão', () => {
  it('edita em ABERTO (registra quem); fora de ABERTO → 422', async () => {
    const a = await agendar();
    const res = await recep.raw('PUT', `/api/v1/agenda/${a.id}`, {
      inicio: sp(addDias(hoje(), 3)),
      duracaoMin: 90,
      descricao: 'Troca de óleo',
    });
    status(res, 200);
    expect(json(res).data).toMatchObject({ duracaoMin: 90, descricao: 'Troca de óleo', updatedBy: 'teste-receptionist' });

    status(await situacao(a.id, 'CANCELADO'), 200);
    status(await owner.raw('PUT', `/api/v1/agenda/${a.id}`, { descricao: 'x' }), 422);
    status(await situacao(a.id, 'ABERTO'), 200);
    status(await situacao(a.id, 'REALIZADO'), 200);
    status(await owner.raw('PUT', `/api/v1/agenda/${a.id}`, { inicio: sp(amanha()) }), 422);
  });

  it('transições inválidas → 422', async () => {
    const a = await agendar();
    status(await situacao(a.id, 'ABERTO'), 422);
    status(await situacao(a.id, 'CANCELADO'), 200);
    status(await situacao(a.id, 'REALIZADO'), 422);
    status(await situacao(a.id, 'CANCELADO'), 422);
    status(await situacao(a.id, 'OUTRA'), 400);
  });

  it('REALIZADO é final, exceto dono/gerente reabrindo', async () => {
    const a = await agendar();
    status(await situacao(a.id, 'REALIZADO', recep), 200);
    status(await situacao(a.id, 'CANCELADO'), 422);
    status(await situacao(a.id, 'ABERTO', recep), 403);
    status(await recep.raw('DELETE', `/api/v1/agenda/${a.id}`), 403);
    status(await situacao(a.id, 'ABERTO', manager), 200);
  });

  it('exclusão lógica: some das listagens e a linha continua', async () => {
    const a = await agendar({ inicio: sp('2032-01-10') });
    status(await owner.raw('DELETE', `/api/v1/agenda/${a.id}`), 200);
    expect(await listar('2032-01-10', '2032-01-10')).toEqual([]);
    status(await owner.raw('GET', `/api/v1/agenda/${a.id}`), 404);
    status(await situacao(a.id, 'CANCELADO'), 404);
    const linha = await (await prisma()).agendamento.findUniqueOrThrow({ where: { id: a.id } });
    expect(linha.deletedAt).not.toBeNull();
  });
});

describe('abrir OS', () => {
  it('cria a OS com cliente e veículo, liga e marca REALIZADO; segunda vez → 409', async () => {
    const a = await agendar({ inicio: sp(ontem()), descricao: 'Barulho no freio' });
    const res = await abrirOs(a.id, { kmEntrada: 5000 }, recep);
    status(res, 200);
    const os = await owner.buscarOs(json(res).data.id);
    expect(os).toMatchObject({
      clienteId: a.clienteId,
      veiculoId: a.veiculoId,
      kmEntrada: 5000,
      status: 'ABERTA',
      descricaoCliente: 'Barulho no freio',
      createdBy: 'teste-receptionist',
    });
    expect(await buscar(a.id)).toMatchObject({
      situacao: 'REALIZADO',
      atrasado: false,
      ordemServicoId: os.id,
      ordemServico: { numero: os.numero },
    });
    status(await abrirOs(a.id), 409);
    // Mesmo reaberto pelo dono, a OS já ligada impede abrir outra.
    status(await situacao(a.id, 'ABERTO'), 200);
    status(await abrirOs(a.id), 409);
  });

  it('chamadas simultâneas criam uma OS só', async () => {
    const a = await agendar();
    const res = await Promise.all([abrirOs(a.id), abrirOs(a.id), abrirOs(a.id)]);
    expect(res.map((r) => r.statusCode).sort()).toEqual([200, 409, 409]);
    expect(await (await prisma()).ordemServico.count({ where: { clienteId: a.clienteId } })).toBe(1);
  });

  it('sem veículo → 422; informado na hora vale, desde que seja do cliente', async () => {
    const b = await base();
    const alheio = await base();
    const a = await owner.call('/api/v1/agenda', { clienteId: b.clienteId, inicio: sp(amanha()) });
    status(await abrirOs(a.id), 422);
    status(await abrirOs(a.id, { kmEntrada: 1, veiculoId: alheio.veiculoId }), 400);
    status(await abrirOs(a.id, { kmEntrada: 1, veiculoId: b.veiculoId }), 200);
    expect(await buscar(a.id)).toMatchObject({ veiculoId: b.veiculoId, situacao: 'REALIZADO' });
  });

  it('cancelado → 422; sem km → 400; nada é criado', async () => {
    const a = await agendar();
    status(await abrirOs(a.id, {}), 400);
    status(await situacao(a.id, 'CANCELADO'), 200);
    status(await abrirOs(a.id), 422);
    expect(await (await prisma()).ordemServico.count({ where: { clienteId: a.clienteId } })).toBe(0);
  });

  it('cliente bloqueado por inadimplência segue a regra da criação de OS (nada muda no agendamento)', async () => {
    const cliente = await owner.criarCliente({ bloqueioInadimplencia: true, limiteInadimplencia: 50 });
    const veiculo = await owner.criarVeiculo(cliente.id);
    const a = await owner.call('/api/v1/agenda', { clienteId: cliente.id, veiculoId: veiculo.id, inicio: sp(amanha()) });
    const { osId } = await owner.criarOsDe(300, cliente.id);
    const credito = await owner.formaCredito();
    await owner.call(`/api/v1/os/${osId}/pagamentos`, {
      formaPagamentoId: credito.id,
      valor: 300,
      parcelas: 1,
      efetuadoEm: addDias(hoje(), -40),
    });
    status(await abrirOs(a.id), 422);
    expect(await buscar(a.id)).toMatchObject({ situacao: 'ABERTO', ordemServicoId: null });
  });
});

describe('permissões e isolamento entre oficinas', () => {
  it('mecânico só lê', async () => {
    const a = await agendar();
    status(await mechanic.raw('GET', `/api/v1/agenda?de=${hoje()}&ate=${amanha()}`), 200);
    status(await mechanic.raw('GET', '/api/v1/agenda/atrasados'), 200);
    status(await mechanic.raw('GET', `/api/v1/agenda/${a.id}`), 200);
    const b = await base();
    status(await mechanic.raw('POST', '/api/v1/agenda', { clienteId: b.clienteId, inicio: sp(amanha()) }), 403);
    status(await mechanic.raw('PUT', `/api/v1/agenda/${a.id}`, { descricao: 'x' }), 403);
    status(await situacao(a.id, 'CANCELADO', mechanic), 403);
    status(await abrirOs(a.id, { kmEntrada: 1 }, mechanic), 403);
    status(await mechanic.raw('DELETE', `/api/v1/agenda/${a.id}`), 403);
  });

  it('outra oficina não vê nem altera', async () => {
    const a = await agendar({ inicio: sp('2033-07-07') });
    expect(await listar('2033-07-07', '2033-07-07', outro)).toEqual([]);
    status(await outro.raw('GET', `/api/v1/agenda/${a.id}`), 404);
    status(await outro.raw('PUT', `/api/v1/agenda/${a.id}`, { descricao: 'x' }), 404);
    status(await situacao(a.id, 'CANCELADO', outro), 404);
    status(await abrirOs(a.id, { kmEntrada: 1 }, outro), 404);
    status(await outro.raw('DELETE', `/api/v1/agenda/${a.id}`), 404);
    // Cliente da outra oficina não existe aqui.
    status(await outro.raw('POST', '/api/v1/agenda', { clienteId: a.clienteId, inicio: sp(amanha()) }), 400);
    expect(await listar('2033-07-07', '2033-07-07')).toHaveLength(1);
  });
});
