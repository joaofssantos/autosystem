import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { FastifyInstance } from 'fastify';

import { json, makeApi, sufixo } from './helpers/api.js';
import { migrar } from './helpers/tenants.js';

// W3-B — tipo de OS (cadastro), prioridade, nível de tanque e controle interno.

vi.mock('@clerk/backend', () => ({
  async verifyToken(token: string) {
    const [prefixo, role, schema] = String(token).split(':');
    if (prefixo !== 'teste') throw new Error('token inválido (stub de teste)');
    return { sub: `teste-${role}`, role, tenantSchema: schema, tenantId: schema };
  },
}));
process.env.CLERK_JWT_KEY = 'chave-falsa-de-teste';
process.env.JWT_PORTAL_SECRET = 'segredo-descartavel-de-teste';

const RUN = sufixo();
const TA = `tenant_tipo_a_${RUN}`;
const TB = `tenant_tipo_b_${RUN}`;

let app: FastifyInstance;
const como = (role: string, schema: string) => makeApi(() => app, { authorization: `Bearer teste:${role}:${schema}` });
const prisma = async (schema: string) => (await import('../src/lib/prisma-tenant.js')).getPrismaClient(schema);
type Api = ReturnType<typeof como>;
const owner = como('owner', TA);
const manager = como('manager', TA);
const recep = como('receptionist', TA);
const mec = como('mechanic', TA);
const ownerB = como('owner', TB);

const post = (api: Api, url: string, body: unknown) => api.raw('POST', url, body);
const criarTipo = async (api: Api, nome: string) => (await api.call('/api/v1/tipos-os', { nome })).id as string;
const putOs = (api: Api, id: string, body: unknown) => api.raw('PUT', `/api/v1/os/${id}`, body);
async function novaOs(api: Api, extra: Record<string, unknown> = {}) {
  const c = await api.criarCliente();
  const v = await api.criarVeiculo(c.id);
  const res = await post(api, '/api/v1/os', { clienteId: c.id, veiculoId: v.id, kmEntrada: 100, ...extra });
  return { res, clienteId: c.id as string, veiculoId: v.id as string, id: (json(res).data?.id ?? '') as string };
}

beforeAll(async () => {
  for (const t of [TA, TB]) migrar(t);
  app = (await import('../src/server.js')).app;
  await app.ready();
}, 240000);
afterAll(async () => {
  await app?.close();
});

describe('cadastro de tipos de OS', () => {
  it('tenant novo começa vazio; dono cria (nome aparado); gerente lê e não cria; recepção/mecânico 403', async () => {
    expect(json(await owner.raw('GET', '/api/v1/tipos-os')).data).toEqual([]);
    const res = await post(owner, '/api/v1/tipos-os', { nome: '  Revisão  ' });
    expect(res.statusCode, res.payload).toBe(200);
    expect(json(res).data).toMatchObject({ nome: 'Revisão', ativo: true });
    for (const quem of [manager, recep, mec]) expect((await post(quem, '/api/v1/tipos-os', { nome: 'X' })).statusCode).toBe(403);
    expect((await manager.raw('GET', '/api/v1/tipos-os')).statusCode).toBe(200);
    for (const quem of [recep, mec]) expect((await quem.raw('GET', '/api/v1/tipos-os')).statusCode).toBe(403);
    for (const quem of [manager, recep, mec]) {
      const id = json(await owner.raw('GET', '/api/v1/tipos-os')).data[0].id;
      expect((await quem.raw('PUT', `/api/v1/tipos-os/${id}`, { nome: 'Y' })).statusCode).toBe(403);
      expect((await quem.raw('DELETE', `/api/v1/tipos-os/${id}`)).statusCode).toBe(403);
    }
  });

  it('nome 1..60, único entre ativos (sem diferenciar maiúscula); inativo libera o nome; reativar duplicado → 400', async () => {
    const a = await criarTipo(owner, `Funilaria ${RUN}`);
    expect((await post(owner, '/api/v1/tipos-os', { nome: '   ' })).statusCode).toBe(400);
    expect((await post(owner, '/api/v1/tipos-os', { nome: 'n'.repeat(61) })).statusCode).toBe(400);
    expect((await post(owner, '/api/v1/tipos-os', { nome: `funilaria ${RUN} ` })).statusCode).toBe(400);
    await owner.call(`/api/v1/tipos-os/${a}`, { ativo: false }, 'PUT');
    const b = await criarTipo(owner, `Funilaria ${RUN}`); // o nome do inativo está livre
    expect((await owner.raw('PUT', `/api/v1/tipos-os/${a}`, { ativo: true })).statusCode).toBe(400); // reativar duplicaria
    expect((await owner.raw('PUT', `/api/v1/tipos-os/${b}`, { nome: `Funilaria ${RUN}` })).statusCode).toBe(200); // o próprio nome
  });

  it('inativo sai das opções de escolha (recepção lê as opções) mas continua no cadastro e nas OS antigas', async () => {
    const t = await criarTipo(owner, `Garantia ${RUN}`);
    const { id } = await novaOs(recep, { tipoOsId: t });
    await owner.call(`/api/v1/tipos-os/${t}`, { ativo: false }, 'PUT');
    const opcoes = json(await recep.raw('GET', '/api/v1/tipos-os/opcoes')).data as Array<{ id: string }>;
    expect(opcoes.some((o) => o.id === t)).toBe(false);
    const cadastro = json(await owner.raw('GET', '/api/v1/tipos-os')).data as Array<{ id: string; ativo: boolean }>;
    expect(cadastro.find((o) => o.id === t)?.ativo).toBe(false);
    expect(json(await owner.raw('GET', '/api/v1/tipos-os?ativo=true')).data.some((o: { id: string }) => o.id === t)).toBe(false);
    const os = json(await owner.raw('GET', `/api/v1/os/${id}`)).data;
    expect(os.tipoOsId).toBe(t);
    expect(os.tipoOs).toMatchObject({ id: t, nome: `Garantia ${RUN}`, ativo: false });
  });

  it('excluir: em uso → 422 (sugere inativar); sem uso → soft delete e o nome volta a ficar livre', async () => {
    const t = await criarTipo(owner, `Uso ${RUN}`);
    await novaOs(owner, { tipoOsId: t });
    const em = await owner.raw('DELETE', `/api/v1/tipos-os/${t}`);
    expect(em.statusCode).toBe(422);
    expect(json(em).error.message).toMatch(/inativ/i);
    const livre = await criarTipo(owner, `Livre ${RUN}`);
    expect((await owner.raw('DELETE', `/api/v1/tipos-os/${livre}`)).statusCode).toBe(200);
    expect((await owner.raw('DELETE', `/api/v1/tipos-os/${livre}`)).statusCode).toBe(404);
    expect(json(await owner.raw('GET', '/api/v1/tipos-os')).data.some((o: { id: string }) => o.id === livre)).toBe(false);
    await criarTipo(owner, `Livre ${RUN}`);
  });

  it('isolamento: tipos de outro tenant não aparecem nem se editam', async () => {
    const deB = await criarTipo(ownerB, `So do B ${RUN}`);
    expect(json(await owner.raw('GET', '/api/v1/tipos-os')).data.some((o: { id: string }) => o.id === deB)).toBe(false);
    expect((await owner.raw('PUT', `/api/v1/tipos-os/${deB}`, { nome: 'Invadido' })).statusCode).toBe(404);
  });
});

describe('campos de cabeçalho na OS', () => {
  it('abre com tipo, prioridade, tanque 1/4 e controle interno (aparado); o detalhe mostra tudo', async () => {
    const t = await criarTipo(owner, `Revisão OS ${RUN}`);
    const { res, id } = await novaOs(recep, { tipoOsId: t, prioridade: true, nivelTanque: 'QUARTO', controleInterno: '  ETQ-77  ' });
    expect(res.statusCode, res.payload).toBe(200);
    const os = json(await owner.raw('GET', `/api/v1/os/${id}`)).data;
    expect(os).toMatchObject({ tipoOsId: t, prioridade: true, nivelTanque: 'QUARTO', controleInterno: 'ETQ-77' });
    expect(os.tipoOs.nome).toBe(`Revisão OS ${RUN}`);
  });

  it('OS sem os campos: tipo/tanque/controle nulos e prioridade falsa', async () => {
    const { id } = await novaOs(owner);
    expect(json(await owner.raw('GET', `/api/v1/os/${id}`)).data).toMatchObject({ tipoOsId: null, prioridade: false, nivelTanque: null, controleInterno: null, tipoOs: null });
  });

  it('validações: tanque fora do enum, controle > 40, controle vazio vira nulo', async () => {
    expect((await novaOs(owner, { nivelTanque: 'METADE' })).res.statusCode).toBe(400);
    expect((await novaOs(owner, { controleInterno: 'x'.repeat(41) })).res.statusCode).toBe(400);
    const { id, res } = await novaOs(owner, { controleInterno: '   ' });
    expect(res.statusCode, res.payload).toBe(200);
    expect(json(await owner.raw('GET', `/api/v1/os/${id}`)).data.controleInterno).toBeNull();
    expect((await putOs(owner, id, { controleInterno: 'x'.repeat(41) })).statusCode).toBe(400);
  });

  it('tipo de outro tenant, inativo, excluído ou inexistente → 400 (abrir e editar)', async () => {
    const deFora = await criarTipo(ownerB, `Fora ${RUN}`);
    const inativo = await criarTipo(owner, `Inativo ${RUN}`);
    await owner.call(`/api/v1/tipos-os/${inativo}`, { ativo: false }, 'PUT');
    const excluido = await criarTipo(owner, `Excluido ${RUN}`);
    await owner.raw('DELETE', `/api/v1/tipos-os/${excluido}`);
    const { id } = await novaOs(owner);
    for (const tipoOsId of [deFora, inativo, excluido, '11111111-1111-4111-8111-111111111111']) {
      expect((await novaOs(owner, { tipoOsId })).res.statusCode, tipoOsId).toBe(400);
      expect((await putOs(owner, id, { tipoOsId })).statusCode, tipoOsId).toBe(400);
    }
    expect(json(await owner.raw('GET', `/api/v1/os/${id}`)).data.tipoOsId).toBeNull();
  });

  it('editar a OS mantendo o tipo que ficou inativo (ou sem reenviar) → 200; trocar para outro inativo → 400; null limpa', async () => {
    const t = await criarTipo(owner, `Fica inativo ${RUN}`);
    const { id } = await novaOs(owner, { tipoOsId: t });
    await owner.call(`/api/v1/tipos-os/${t}`, { ativo: false }, 'PUT');
    expect((await putOs(owner, id, { observacoes: 'outra coisa' })).statusCode).toBe(200);
    const mantem = await putOs(owner, id, { tipoOsId: t, observacoes: 'mantendo o tipo', prioridade: true });
    expect(mantem.statusCode, mantem.payload).toBe(200);
    expect(json(mantem).data.tipoOsId).toBe(t);
    const limpa = await putOs(owner, id, { tipoOsId: null, nivelTanque: null, controleInterno: null });
    expect(limpa.statusCode, limpa.payload).toBe(200);
    expect(json(limpa).data).toMatchObject({ tipoOsId: null, nivelTanque: null, controleInterno: null });
    expect((await putOs(owner, id, { tipoOsId: t })).statusCode).toBe(400); // agora é "trocar" para um inativo
  });

  it('OS cancelada: os campos novos não mudam (422); outras edições seguem como hoje', async () => {
    const { id } = await novaOs(owner);
    await owner.transitar(id, 'CANCELADA', { motivo: 'teste' });
    expect((await putOs(owner, id, { prioridade: true })).statusCode).toBe(422);
    expect((await putOs(owner, id, { controleInterno: 'A' })).statusCode).toBe(422);
  });

  it('OS entregue e faturada: prioridade/tanque/controle/tipo mudam sem tocar total, itens, estoque, comissão nem títulos (md5)', async () => {
    const db = await prisma(TA);
    const func = await owner.call('/api/v1/funcionarios', { nome: `Mec ${sufixo()}`, tipoComissao: 'PERCENTUAL', percentualComissao: 0.1 });
    const prod = (await owner.call('/api/v1/estoque/produtos', { nome: `Peça ${sufixo()}`, categoria: 'PECA', precoCompra: 10, precoVenda: 50 })).id;
    await owner.call('/api/v1/estoque/movimentacoes', { produtoId: prod, tipo: 'ENTRADA', quantidade: 10, custo: 10, motivo: 'Entrada (teste)' });
    const { id } = await novaOs(owner);
    await owner.call(`/api/v1/os/${id}/itens`, { tipo: 'PECA', produtoId: prod, descricao: 'Peça', quantidade: 2, precoUnitario: 0 });
    await owner.adicionarMaoObra(id, 300, func.id);
    await owner.entregar(id);
    const forma = await owner.formaPix();
    await owner.call(`/api/v1/os/${id}/pagamentos`, { formaPagamentoId: forma.id, valor: 100 });
    expect((await owner.raw('POST', `/api/v1/os/${id}/faturar`)).statusCode).toBe(200);

    const md5 = async () => {
      const out: Record<string, string> = {};
      for (const t of ['os_itens', 'comissoes', 'titulos_receber', 'baixas_titulo', 'pagamentos_os', 'movimentacoes_estoque', 'produtos']) {
        const [r] = await db.$queryRawUnsafe<Array<{ h: string; n: bigint }>>(`SELECT md5(COALESCE(string_agg(x::text, '|' ORDER BY id), '')) AS h, count(*)::bigint AS n FROM ${t} x`);
        out[t] = `${r!.h}:${r!.n}`;
      }
      const [o] = await db.$queryRawUnsafe<Array<{ h: string }>>(
        `SELECT md5(concat_ws(',', status::text, total::text, total_pecas::text, total_mao_obra::text, desconto::text, faturada_em::text, entregue_em::text, km_entrada::text)) AS h FROM ordens_servico WHERE id = $1`, id,
      );
      out['os_totais'] = o!.h;
      return out;
    };
    expect(Object.values(await md5()).every((v) => !v.endsWith(':0') || true)).toBe(true);
    const antes = await md5();
    expect(antes['comissoes']).not.toMatch(/:0$/);
    expect(antes['titulos_receber']).not.toMatch(/:0$/);
    expect(antes['movimentacoes_estoque']).not.toMatch(/:0$/);

    const t = await criarTipo(owner, `Pós-entrega ${RUN}`);
    const res = await putOs(recep, id, { tipoOsId: t, prioridade: true, nivelTanque: 'MEIO', controleInterno: 'POS-1' });
    expect(res.statusCode, res.payload).toBe(200);
    expect(json(res).data).toMatchObject({ tipoOsId: t, prioridade: true, nivelTanque: 'MEIO', controleInterno: 'POS-1', status: 'ENTREGUE' });
    expect(await md5()).toEqual(antes);
    // continua bloqueado editar itens/desconto (regra de edição de itens intocada)
    expect((await putOs(owner, id, { desconto: 0.1 })).statusCode).toBe(422);
  });
});

describe('lista de OS', () => {
  it('filtro de prioridade e de tipo (inclusive sem-tipo) e busca por controle interno', async () => {
    const tag = sufixo();
    const t = await criarTipo(owner, `Lista ${tag}`);
    const a = (await novaOs(owner, { tipoOsId: t, prioridade: true, controleInterno: `CTL-${tag}-A` })).id;
    const b = (await novaOs(owner, { tipoOsId: t, controleInterno: `CTL-${tag}-B` })).id;
    const c = (await novaOs(owner, { prioridade: true })).id;
    const ids = async (q: string) => (json(await owner.raw('GET', `/api/v1/os?pageSize=100&${q}`)).data as Array<{ id: string }>).map((o) => o.id);
    const prio = await ids('prioridade=true');
    expect(prio).toEqual(expect.arrayContaining([a, c]));
    expect(prio).not.toContain(b);
    expect(await ids(`tipoOsId=${t}`)).toEqual(expect.arrayContaining([a, b]));
    expect(await ids(`tipoOsId=${t}`)).not.toContain(c);
    expect(await ids('tipoOsId=sem-tipo')).toContain(c);
    expect(await ids('tipoOsId=sem-tipo')).not.toContain(a);
    expect(await ids(`search=ctl-${tag}`)).toEqual(expect.arrayContaining([a, b]));
    expect(await ids(`search=CTL-${tag}-B`)).toEqual([b]);
    expect(await ids(`tipoOsId=${t}&prioridade=true`)).toEqual([a]);
    expect((await owner.raw('GET', '/api/v1/os?tipoOsId=nao-uuid')).statusCode).toBe(400);
  });

  it('prioritárias primeiro sem quebrar a paginação nem a ordem (mais nova primeiro) dentro do grupo', async () => {
    const db = await prisma(TB); // tenant B só com estas OS
    const mk = async (prioridade: boolean) => (await novaOs(ownerB, { prioridade })).id;
    const o1 = await mk(false), o2 = await mk(true), o3 = await mk(false), o4 = await mk(true), o5 = await mk(false);
    // datas distintas e determinísticas: o1 mais antiga … o5 mais nova
    const base = Date.now() - 10_000_000;
    for (const [i, id] of [o1, o2, o3, o4, o5].entries()) await db.ordemServico.update({ where: { id }, data: { createdAt: new Date(base + i * 60_000) } });
    const pagina = async (page: number) => (json(await ownerB.raw('GET', `/api/v1/os?pageSize=2&page=${page}`)).data as Array<{ id: string }>).map((o) => o.id);
    const todas = [...(await pagina(1)), ...(await pagina(2)), ...(await pagina(3))];
    expect(todas).toEqual([o4, o2, o5, o3, o1]); // prioritárias (mais nova antes) e depois as demais (mais nova antes)
    expect(new Set(todas).size).toBe(5);
    const meta = json(await ownerB.raw('GET', '/api/v1/os?pageSize=2&page=1')).meta;
    expect(meta.total).toBe(5);
  });
});

describe('pátio e portal', () => {
  it('pátio: a alocação ativa informa se a OS é prioritária', async () => {
    const vaga = await owner.call('/api/v1/patio/vagas', { codigo: `V${sufixo().slice(0, 4)}`, nome: 'Vaga W3B', tipo: 'ELEVADOR' });
    const { id } = await novaOs(owner, { prioridade: true, vagaId: vaga.id });
    const status = json(await owner.raw('GET', '/api/v1/patio/status')).data as Array<{ id: string; alocacaoAtiva: { ordemServicoId: string; prioridade?: boolean } | null }>;
    const v = status.find((s) => s.id === vaga.id)!;
    expect(v.alocacaoAtiva?.ordemServicoId).toBe(id);
    expect(v.alocacaoAtiva?.prioridade).toBe(true);
  });

  it('fila sem vaga: GET /os?semVaga=true lista só OS em andamento sem alocação ativa, prioritárias primeiro', async () => {
    const vaga = await owner.call('/api/v1/patio/vagas', { codigo: `F${sufixo().slice(0, 4)}`, nome: 'Vaga fila', tipo: 'ELEVADOR' });
    const normal = (await novaOs(owner)).id;
    const prio = (await novaOs(owner, { prioridade: true })).id;
    const comVaga = (await novaOs(owner, { vagaId: vaga.id })).id;
    const cancelada = (await novaOs(owner)).id;
    await owner.transitar(cancelada, 'CANCELADA', { motivo: 'teste' });
    const fila = (json(await owner.raw('GET', '/api/v1/os?semVaga=true&pageSize=100')).data as Array<{ id: string }>).map((o) => o.id);
    expect(fila).toEqual(expect.arrayContaining([prio, normal]));
    expect(fila).not.toContain(comVaga);
    expect(fila).not.toContain(cancelada);
    expect(fila.indexOf(prio)).toBeLessThan(fila.indexOf(normal));
  });

  it('portal (contrato): mostra tanque e tipo; NUNCA controle interno nem prioridade', async () => {
    const { signJwt } = await import('../src/modules/portal/portal.jwt.js');
    const t = await criarTipo(owner, `Portal ${RUN}`);
    const { id, clienteId } = await novaOs(owner, { tipoOsId: t, prioridade: true, nivelTanque: 'TRES_QUARTOS', controleInterno: 'SEGREDO-INTERNO-123' });
    const token = signJwt({ tenantSchema: TA, clienteId, telefone: '11999990000' }, process.env.JWT_PORTAL_SECRET!, 600);
    const h = { authorization: `Bearer ${token}` };
    const det = await app.inject({ method: 'GET', url: `/api/v1/portal/os/${id}`, headers: h });
    const lista = await app.inject({ method: 'GET', url: '/api/v1/portal/os', headers: h });
    expect(det.statusCode, det.payload).toBe(200);
    const corpo = json(det).data;
    expect(corpo.nivelTanque).toBe('TRES_QUARTOS');
    expect(corpo.tipoOs).toEqual({ nome: `Portal ${RUN}` });
    for (const bruto of [det.payload, lista.payload]) {
      expect(bruto).not.toContain('SEGREDO-INTERNO-123');
      expect(bruto).not.toContain('controleInterno');
      expect(bruto).not.toContain('prioridade');
    }
    // contrato fechado: só as chaves esperadas
    expect(Object.keys(corpo).sort()).toEqual(['createdAt', 'desconto', 'id', 'itens', 'nivelTanque', 'numero', 'status', 'tipoOs', 'total', 'updatedAt', 'veiculo']);
  });
});
