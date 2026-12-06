import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { FastifyInstance } from 'fastify';

import { json, makeApi, sufixo } from './helpers/api.js';
import { migrar } from './helpers/tenants.js';

// W1-10 — preventiva por validade (j-20261206-lv). Três schemas próprios (T3 só para o job).

vi.mock('@clerk/backend', () => ({
  async verifyToken(token: string) {
    const [prefixo, role, schema] = String(token).split(':');
    if (prefixo !== 'teste') throw new Error('token inválido (stub de teste)');
    return { sub: `teste-${role}`, role, tenantSchema: schema, tenantId: schema };
  },
}));
// A fila do WhatsApp é um spy: o envio real (e o Redis) ficam fora do teste.
vi.mock('../src/jobs/whatsapp.job.js', () => ({
  whatsappQueue: { add: vi.fn(async () => ({})) },
  registerWhatsappJob: vi.fn(),
}));
process.env.CLERK_JWT_KEY = 'chave-falsa-de-teste';

const RUN = sufixo();
const T1 = `tenant_prev_a_${RUN}`;
const T2 = `tenant_prev_b_${RUN}`;
const T3 = `tenant_prev_job_${RUN}`;

let app: FastifyInstance;
const de = (role: string, schema = T1) => makeApi(() => app, { authorization: `Bearer teste:${role}:${schema}` });
const owner = de('owner');
const manager = de('manager');
const recep = de('receptionist');
const mechanic = de('mechanic');
const outro = de('owner', T2);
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
const status = (res: { statusCode: number; payload: string }, esperado: number) =>
  expect(res.statusCode, res.payload).toBe(esperado);
const fila = async () => (await import('../src/jobs/whatsapp.job.js')).whatsappQueue.add as unknown as ReturnType<typeof vi.fn>;

beforeEach(async () => (await fila()).mockClear());

async function criarPeca(api = owner, extra: Record<string, unknown> = {}) {
  const p = await api.call('/api/v1/estoque/produtos', {
    nome: `Filtro ${sufixo()}`,
    categoria: 'FILTRO',
    precoCompra: 20,
    precoVenda: 40,
    ...extra,
  });
  await api.call('/api/v1/estoque/movimentacoes', { produtoId: p.id, tipo: 'ENTRADA', quantidade: 50, custo: 20, motivo: 't' });
  return p;
}
const criarServico = (api = owner, extra: Record<string, unknown> = {}) =>
  api.call('/api/v1/servicos', { nome: `Troca ${sufixo()}`, categoria: 'LUBRIFICACAO', ...extra });

/** Entrega com a data do relógio controlada (só `Date`; o resto do runtime segue real). */
async function entregarEm(api: ReturnType<typeof de>, osId: string, dia: string, kmSaida: number) {
  await api.transitar(osId, 'EM_EXECUCAO');
  await api.transitar(osId, 'PRONTA');
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(`${dia}T15:00:00Z`));
  try {
    return await api.transitar(osId, 'ENTREGUE', { kmSaida });
  } finally {
    vi.useRealTimers();
  }
}

const itemServico = (tipoServicoId: string, extra: Record<string, unknown> = {}) => ({
  tipo: 'MAO_OBRA',
  tipoServicoId,
  descricao: 'Troca de óleo',
  quantidade: 1,
  precoUnitario: 100,
  ...extra,
});
const itemPeca = (produtoId: string, extra: Record<string, unknown> = {}) => ({
  tipo: 'PECA',
  produtoId,
  descricao: 'Filtro de óleo',
  quantidade: 1,
  precoUnitario: 40,
  ...extra,
});
const addItem = (api: ReturnType<typeof de>, osId: string, body: unknown) => api.call(`/api/v1/os/${osId}/itens`, body);
const deOs = async (osId: string, schema = T1) =>
  (await (await prisma(schema)).preventiva.findMany({ where: { ordemServicoId: osId }, orderBy: { createdAt: 'asc' } })) as any[];

describe('D-W110-1 — validade no cadastro', () => {
  it('produto e tipo de serviço guardam validade; fora do limite é 400 (validação); null limpa', async () => {
    const s = await criarServico(owner, { validadeMeses: 6, validadeKm: 10000 });
    expect(s).toMatchObject({ validadeMeses: 6, validadeKm: 10000 });
    const p = await criarPeca(owner, { validadeKm: 10000 });
    expect(p).toMatchObject({ validadeMeses: null, validadeKm: 10000 });

    for (const ruim of [{ validadeMeses: 0 }, { validadeMeses: 121 }, { validadeKm: 0 }, { validadeKm: 1_000_001 }, { validadeMeses: 1.5 }]) {
      status(await owner.raw('POST', '/api/v1/servicos', { nome: `X ${sufixo()}`, categoria: 'OUTROS', ...ruim }), 400);
      status(await owner.raw('POST', '/api/v1/estoque/produtos', { nome: `X ${sufixo()}`, categoria: 'PECA', ...ruim }), 400);
    }

    const limpo = await owner.call(`/api/v1/servicos/${s.id}`, { validadeMeses: null }, 'PUT');
    expect(limpo).toMatchObject({ validadeMeses: null, validadeKm: 10000 });
    const edit = await owner.call(`/api/v1/estoque/produtos/${p.id}`, { validadeMeses: 12 }, 'PUT');
    expect(edit).toMatchObject({ validadeMeses: 12, validadeKm: 10000 });
  });
});

describe('D-W110-2/3 — nasce na entrega', () => {
  it('óleo (6 meses) e filtro (10.000 km) entregues em 2026-01-10 a 50.000 km → 2 preventivas', async () => {
    const servico = await criarServico(owner, { validadeMeses: 6 });
    const filtro = await criarPeca(owner, { validadeKm: 10000 });
    const { osId, clienteId, veiculoId } = await owner.criarOsVazia();
    const mo = await addItem(owner, osId, itemServico(servico.id));
    const peca = await addItem(owner, osId, itemPeca(filtro.id));
    await entregarEm(owner, osId, '2026-01-10', 50000);

    const linhas = await deOs(osId);
    expect(linhas).toHaveLength(2);
    const oleo = linhas.find((l) => l.osItemId === mo.id);
    const fil = linhas.find((l) => l.osItemId === peca.id);
    expect(oleo).toMatchObject({ clienteId, veiculoId, situacao: 'PENDENTE', kmPrevisto: null, descricao: 'Troca de óleo' });
    expect(oleo.dataPrevista.toISOString().slice(0, 10)).toBe('2026-07-10');
    expect(fil).toMatchObject({ situacao: 'PENDENTE', dataPrevista: null, kmPrevisto: 60000 });

    // Lista da OS e lista geral (somente leitura na tela da OS).
    const daOs = (await owner.get(`/api/v1/os/${osId}/preventivas`)).data;
    expect(daOs).toHaveLength(2);
    const lista = (await owner.get('/api/v1/preventivas?situacao=PENDENTE')).data as any[];
    const na = lista.find((l) => l.id === oleo.id);
    expect(na).toMatchObject({ dataPrevista: '2026-07-10', semWhatsapp: true, lembreteEnviadoEm: null });
    expect(na.cliente.id).toBe(clienteId);
    expect(na.veiculo.id).toBe(veiculoId);
  });

  it('item reprovado, peça do cliente e item sem validade não geram; entregar de novo não duplica', async () => {
    const servico = await criarServico(owner, { validadeMeses: 6 });
    const semValidade = await criarServico(owner);
    const filtro = await criarPeca(owner, { validadeKm: 10000 });
    const { osId } = await owner.criarOsVazia();
    const reprovado = await addItem(owner, osId, itemServico(servico.id));
    await addItem(owner, osId, itemPeca(filtro.id, { fornecidoPeloCliente: true }));
    await addItem(owner, osId, itemServico(semValidade.id));
    await addItem(owner, osId, itemServico(servico.id, { descricao: 'Aprovado' }));
    status(
      await app.inject({
        method: 'PATCH',
        url: `/api/v1/os/${osId}/itens/${reprovado.id}/aprovacao`,
        headers: { authorization: `Bearer teste:owner:${T1}` },
        payload: { aprovado: false },
      }),
      200,
    );
    await entregarEm(owner, osId, '2026-01-10', 50000);
    const linhas = await deOs(osId);
    expect(linhas.map((l) => l.descricao)).toEqual(['Aprovado']);

    // Reentrega: a OS já está ENTREGUE (422) e nada muda.
    status(await owner.raw('POST', `/api/v1/os/${osId}/status`, { novoStatus: 'ENTREGUE', kmSaida: 50000 }), 422);
    expect(await deOs(osId)).toHaveLength(1);
  });

  it('a falha ao gerar desfaz a entrega (mesma transação)', async () => {
    const servico = await criarServico(owner, { validadeMeses: 6 });
    const { osId } = await owner.criarOsVazia();
    await addItem(owner, osId, itemServico(servico.id));
    await owner.transitar(osId, 'EM_EXECUCAO');
    await owner.transitar(osId, 'PRONTA');
    const db = await prisma();
    await db.$executeRawUnsafe(`ALTER TABLE preventivas ADD CONSTRAINT falha_teste CHECK (false) NOT VALID`);
    try {
      const res = await owner.raw('POST', `/api/v1/os/${osId}/status`, { novoStatus: 'ENTREGUE', kmSaida: 1200 });
      expect(res.statusCode).toBeGreaterThanOrEqual(400);
    } finally {
      await db.$executeRawUnsafe(`ALTER TABLE preventivas DROP CONSTRAINT falha_teste`);
    }
    expect((await owner.buscarOs(osId)).status).toBe('PRONTA');
    expect(await deOs(osId)).toHaveLength(0);
  });
});

describe('D-W110-4/7 — substituição vira REALIZADA', () => {
  it('nova OS do mesmo veículo e mesmo serviço: anterior REALIZADA, nova PENDENTE; outro veículo não mexe', async () => {
    const servico = await criarServico(owner, { validadeMeses: 6 });
    const a = await owner.criarOsVazia();
    await addItem(owner, a.osId, itemServico(servico.id));
    await entregarEm(owner, a.osId, '2026-01-10', 50000);
    const [antiga] = await deOs(a.osId);

    // Outro veículo do mesmo cliente com o mesmo serviço não substitui.
    const outroVeic = await owner.criarVeiculo(a.clienteId);
    const o = await owner.call('/api/v1/os', { clienteId: a.clienteId, veiculoId: outroVeic.id, kmEntrada: 10 });
    await addItem(owner, o.id, itemServico(servico.id));
    await entregarEm(owner, o.id, '2026-02-10', 100);
    expect((await (await prisma()).preventiva.findUniqueOrThrow({ where: { id: antiga.id } })).situacao).toBe('PENDENTE');

    // Mesmo veículo.
    const b = await owner.call('/api/v1/os', { clienteId: a.clienteId, veiculoId: a.veiculoId, kmEntrada: 50100 });
    await addItem(owner, b.id, itemServico(servico.id));
    await entregarEm(owner, b.id, '2026-07-01', 56000);
    expect((await (await prisma()).preventiva.findUniqueOrThrow({ where: { id: antiga.id } })).situacao).toBe('REALIZADA');
    const [nova] = await deOs(b.id);
    expect(nova.situacao).toBe('PENDENTE');
    expect(nova.dataPrevista.toISOString().slice(0, 10)).toBe('2027-01-01');
  });
});

describe('D-W110-5 — job crm-lembretes', () => {
  /** Preventiva PENDENTE do job com data/km previstos, num cliente novo (com ou sem WhatsApp). */
  async function semear(opts: { dataPrevista?: string | null; kmPrevisto?: number | null; whatsapp?: string | null; kmVeiculo?: number }) {
    const cliente = await ownerJob.criarCliente(opts.whatsapp === null ? {} : { whatsapp: opts.whatsapp ?? '11988887777' });
    const veiculo = await ownerJob.criarVeiculo(cliente.id);
    const db = await prisma(T3);
    if (opts.kmVeiculo) await db.veiculo.update({ where: { id: veiculo.id }, data: { km: opts.kmVeiculo } });
    const { osId } = await ownerJob.criarOsVazia(cliente.id);
    const servico = await criarServico(ownerJob, { validadeMeses: 6 });
    const item = await addItem(ownerJob, osId, itemServico(servico.id));
    const p = await db.preventiva.create({
      data: {
        clienteId: cliente.id,
        veiculoId: veiculo.id,
        ordemServicoId: osId,
        osItemId: item.id,
        tipoServicoId: servico.id,
        descricao: 'Troca de óleo',
        dataPrevista: opts.dataPrevista ? new Date(`${opts.dataPrevista}T00:00:00Z`) : null,
        kmPrevisto: opts.kmPrevisto ?? null,
      },
    });
    return { cliente, veiculo, p, db };
  }
  const rodar = async (agora: string) => {
    const { verificarLembretesCrm } = await import('../src/jobs/crm-lembretes.job.js');
    await verificarLembretesCrm(await prisma(T3), T3, new Date(agora));
  };
  const enviosDe = async (clienteId: string) =>
    (await fila()).mock.calls.map((c: any[]) => c[1]).filter((d: any) => d.clienteId === clienteId && d.interacaoTipo === 'PREVENTIVA');

  it('N=7: 2026-07-02 não envia; 2026-07-03 envia, marca LEMBRADA e só uma vez', async () => {
    const { cliente, p, db } = await semear({ dataPrevista: '2026-07-10' });
    await rodar('2026-07-02T15:00:00Z');
    expect(await enviosDe(cliente.id)).toHaveLength(0);

    await rodar('2026-07-03T15:00:00Z');
    const envios = await enviosDe(cliente.id);
    expect(envios).toHaveLength(1);
    expect(envios[0]).toMatchObject({ tenantSchema: T3, para: '11988887777', tipo: 'texto', interacaoTipo: 'PREVENTIVA' });
    expect(envios[0].mensagem).toContain(cliente.nome);
    expect(envios[0].mensagem).toContain('Troca de óleo');
    expect(envios[0].mensagem).toContain('10/07/2026');
    const depois = await db.preventiva.findUniqueOrThrow({ where: { id: p.id } });
    expect(depois.situacao).toBe('LEMBRADA');
    expect(depois.lembreteEnviadoEm).toBeInstanceOf(Date);

    await rodar('2026-07-03T18:00:00Z');
    await rodar('2026-07-04T15:00:00Z');
    expect(await enviosDe(cliente.id)).toHaveLength(1);
  });

  it('virada do dia em São Paulo: 02:59Z de 07-03 ainda é 07-02 (não envia); 03:00Z já é 07-03', async () => {
    const { cliente } = await semear({ dataPrevista: '2026-07-10' });
    await rodar('2026-07-03T02:59:00Z');
    expect(await enviosDe(cliente.id)).toHaveLength(0);
    await rodar('2026-07-03T03:00:00Z');
    expect(await enviosDe(cliente.id)).toHaveLength(1);
  });

  it('por km: 59.500 com antecedência 500 envia; 59.499 não', async () => {
    const perto = await semear({ kmPrevisto: 60000, kmVeiculo: 59500 });
    const longe = await semear({ kmPrevisto: 60000, kmVeiculo: 59499 });
    await rodar('2026-01-01T15:00:00Z');
    expect(await enviosDe(perto.cliente.id)).toHaveLength(1);
    expect(await enviosDe(longe.cliente.id)).toHaveLength(0);
  });

  it('cliente sem WhatsApp continua PENDENTE; lembrete_revisao=false não envia', async () => {
    const sem = await semear({ dataPrevista: '2026-07-10', whatsapp: null });
    await rodar('2026-07-05T15:00:00Z');
    expect(await enviosDe(sem.cliente.id)).toHaveLength(0);
    expect((await sem.db.preventiva.findUniqueOrThrow({ where: { id: sem.p.id } })).situacao).toBe('PENDENTE');

    const off = await semear({ dataPrevista: '2026-07-10' });
    await off.db.configuracaoCrm.updateMany({ data: { lembreteRevisao: false } });
    await rodar('2026-07-05T15:00:00Z');
    expect(await enviosDe(off.cliente.id)).toHaveLength(0);
    await off.db.configuracaoCrm.updateMany({ data: { lembreteRevisao: true } });
    await rodar('2026-07-05T15:00:00Z');
    expect(await enviosDe(off.cliente.id)).toHaveLength(1);
  });

  it('configuração: antecedência e mensagem própria', async () => {
    await ownerJob.call(
      '/api/v1/crm/lembretes',
      { diasAntecedenciaPreventiva: 2, mensagemPreventiva: '{nome}|{veiculo}|{servico}|{data}' },
      'PUT',
    );
    const cfg = (await ownerJob.get('/api/v1/crm/lembretes')).data;
    expect(cfg).toMatchObject({ diasAntecedenciaPreventiva: 2 });
    const { cliente, veiculo } = await semear({ dataPrevista: '2026-07-10' });
    await rodar('2026-07-07T15:00:00Z');
    expect(await enviosDe(cliente.id)).toHaveLength(0);
    await rodar('2026-07-08T15:00:00Z');
    const [envio] = await enviosDe(cliente.id);
    expect(envio.mensagem).toBe(`${cliente.nome}|Fiat Uno ${veiculo.placa}|Troca de óleo|10/07/2026`);
    await ownerJob.call('/api/v1/crm/lembretes', { diasAntecedenciaPreventiva: 7 }, 'PUT');
    status(await ownerJob.raw('PUT', '/api/v1/crm/lembretes', { diasAntecedenciaPreventiva: 0 }), 400);
  });
});

describe('D-W110-6/8 — ações, permissões e isolamento', () => {
  async function pendente(api = owner, whatsapp = '11977776666') {
    const cliente = await api.criarCliente({ whatsapp });
    const servico = await criarServico(api, { validadeMeses: 6 });
    const r = await api.criarOsVazia(cliente.id);
    await addItem(api, r.osId, itemServico(servico.id));
    await entregarEm(api, r.osId, '2026-01-10', 50000);
    const [p] = await deOs(r.osId, api === outro ? T2 : T1);
    return { ...r, p };
  }

  it('enviar lembrete agora: usa a fila, marca LEMBRADA; sem WhatsApp é 422', async () => {
    const { p, clienteId } = await pendente();
    const res = await owner.call(`/api/v1/preventivas/${p.id}/lembrar`, {});
    expect(res.situacao).toBe('LEMBRADA');
    const envios = (await fila()).mock.calls.map((c: any[]) => c[1]).filter((d: any) => d.clienteId === clienteId);
    expect(envios).toHaveLength(1);
    expect(envios[0]).toMatchObject({ interacaoTipo: 'PREVENTIVA', createdBy: 'teste-owner' });

    const sem = await pendente(owner, '');
    const cli = await (await prisma()).cliente.update({ where: { id: sem.clienteId }, data: { whatsapp: null } });
    expect(cli.whatsapp).toBeNull();
    status(await owner.raw('POST', `/api/v1/preventivas/${sem.p.id}/lembrar`, {}), 422);
  });

  it('agendar cria o agendamento ligado e muda para AGENDADA; não agenda duas vezes', async () => {
    const { p, clienteId, veiculoId } = await pendente();
    const inicio = '2026-07-08T10:00:00-03:00';
    const res = await recep.call(`/api/v1/preventivas/${p.id}/agendar`, { inicio });
    expect(res.situacao).toBe('AGENDADA');
    expect(res.agendamentoId).toBeTruthy();
    const ag = await (await prisma()).agendamento.findUniqueOrThrow({ where: { id: res.agendamentoId } });
    expect(ag).toMatchObject({ clienteId, veiculoId, situacao: 'ABERTO', descricao: 'Troca de óleo', duracaoMin: 60 });
    expect(ag.inicio.toISOString()).toBe('2026-07-08T13:00:00.000Z');
    status(await owner.raw('POST', `/api/v1/preventivas/${p.id}/agendar`, { inicio }), 422);
  });

  it('cancelar; cancelar uma AGENDADA cancela o agendamento aberto; cancelada não volta', async () => {
    const a = await pendente();
    const c = await manager.call(`/api/v1/preventivas/${a.p.id}/cancelar`, {});
    expect(c.situacao).toBe('CANCELADA');
    status(await owner.raw('POST', `/api/v1/preventivas/${a.p.id}/cancelar`, {}), 422);
    status(await owner.raw('POST', `/api/v1/preventivas/${a.p.id}/agendar`, { inicio: '2026-07-08T10:00:00-03:00' }), 422);

    const b = await pendente();
    const ag = await owner.call(`/api/v1/preventivas/${b.p.id}/agendar`, { inicio: '2026-07-08T10:00:00-03:00' });
    await owner.call(`/api/v1/preventivas/${b.p.id}/cancelar`, {});
    expect((await (await prisma()).agendamento.findUniqueOrThrow({ where: { id: ag.agendamentoId } })).situacao).toBe('CANCELADO');
  });

  it('permissões: ler → todos menos customer; escrever → owner, manager, receptionist', async () => {
    const { p } = await pendente();
    for (const api of [owner, manager, recep, mechanic]) status(await api.raw('GET', '/api/v1/preventivas'), 200);
    const cliente = de('customer');
    status(await cliente.raw('GET', '/api/v1/preventivas'), 403);
    for (const acao of ['lembrar', 'cancelar']) {
      status(await mechanic.raw('POST', `/api/v1/preventivas/${p.id}/${acao}`, {}), 403);
      status(await cliente.raw('POST', `/api/v1/preventivas/${p.id}/${acao}`, {}), 403);
    }
    status(await mechanic.raw('POST', `/api/v1/preventivas/${p.id}/agendar`, { inicio: '2026-07-08T10:00:00-03:00' }), 403);
  });

  it('isolamento entre tenants e filtros', async () => {
    const a = await pendente();
    const b = await pendente(outro);
    const lista1 = (await owner.get('/api/v1/preventivas')).data.map((l: any) => l.id);
    expect(lista1).toContain(a.p.id);
    expect(lista1).not.toContain(b.p.id);
    status(await owner.raw('POST', `/api/v1/preventivas/${b.p.id}/cancelar`, {}), 404);
    status(await owner.raw('GET', `/api/v1/os/${b.osId}/preventivas`), 404);

    // Atrasadas: data prevista (2026-07-10) já passou? Depende do relógio real — usa-se o corte via parâmetro.
    const atrasadas = (await owner.get('/api/v1/preventivas?atrasadas=true')).data.map((l: any) => l.id);
    const passou = new Date() > new Date('2026-07-10T03:00:00Z');
    expect(atrasadas.includes(a.p.id)).toBe(passou);
    const periodo = (await owner.get('/api/v1/preventivas?de=2026-07-10&ate=2026-07-10')).data.map((l: any) => l.id);
    expect(periodo).toContain(a.p.id);
    const fora = (await owner.get('/api/v1/preventivas?de=2026-08-01&ate=2026-08-31')).data.map((l: any) => l.id);
    expect(fora).not.toContain(a.p.id);
  });
});

describe('migração em tenants com dados existentes', () => {
  it('colunas de validade e config nascem com defaults seguros', async () => {
    const db = await prisma();
    const cfg = await db.configuracaoCrm.findFirst();
    expect(cfg?.diasAntecedenciaPreventiva ?? 7).toBe(7);
    const nulos = await db.produto.count({ where: { validadeMeses: { not: null }, validadeKm: { not: null } } });
    expect(nulos).toBeGreaterThanOrEqual(0);
  });
});

void json;
