import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { FastifyInstance } from 'fastify';

import { makeApi, sufixo } from './helpers/api.js';
import { migrar } from './helpers/tenants.js';

// W2-7 — DRE completo por categoria, competência × caixa. "Hoje" = 2026-06-15; mês apurado = 2026-05.
// Cenário e contas feitos à mão (ver comentários "→"). Dados inseridos direto no banco para controlar as datas.

vi.mock('@clerk/backend', () => ({
  async verifyToken(token: string) {
    const [prefixo, role, schema] = String(token).split(':');
    if (prefixo !== 'teste') throw new Error('token inválido (stub de teste)');
    return { sub: `teste-${role}`, role, tenantSchema: schema, tenantId: schema };
  },
}));
process.env.CLERK_JWT_KEY = 'chave-falsa-de-teste';

const RUN = sufixo();
const T1 = `tenant_dre_a_${RUN}`;
const T2 = `tenant_dre_b_${RUN}`; // sem alíquotas e sem receita
const HOJE = '2026-06-15';
const URL = '/api/v1/relatorios/dre';

let app: FastifyInstance;
const como = (role: string, schema: string) => makeApi(() => app, { authorization: `Bearer teste:${role}:${schema}` });
const owner = como('owner', T1);
const manager = como('manager', T1);
const recep = como('receptionist', T1);
const mecanico = como('mechanic', T1);
const owner2 = como('owner', T2);
const prisma = async (schema: string) => (await import('../src/lib/prisma-tenant.js')).getPrismaClient(schema);

const dre = async (api: ReturnType<typeof como>, qs: string) => (await api.get(`${URL}?${qs}`)).data;
type Linha = { chave: string; rotulo: string; nivel: string; valor: string; pct: string | null; categoriaId?: string };
const linha = (d: { linhas: Linha[] }, chave: string) => d.linhas.find((l) => l.chave === chave);
const valorDe = (d: { linhas: Linha[] }, chave: string) => linha(d, chave)?.valor;

let ids: Record<string, string> = {};
let seq = 0;

async function criarBase(schema: string) {
  const db = await prisma(schema);
  const cliente = await db.cliente.create({ data: { nome: `Cliente ${sufixo()}` } });
  const veiculo = await db.veiculo.create({
    data: { clienteId: cliente.id, placa: `T${sufixo().slice(0, 6).toUpperCase()}`, marca: 'Fiat', modelo: 'Uno', ano: 2020 },
  });
  const forma = await db.formaPagamento.create({ data: { nome: 'PIX teste', tipo: 'PIX' } });
  const func = await db.funcionario.create({ data: { nome: `Func ${sufixo()}` } });
  const produto = await db.produto.create({ data: { nome: `Peça ${sufixo()}`, categoria: 'PECA' } });
  return { db, cliente, veiculo, forma, func, produto };
}

type OsOpts = {
  status?: 'ENTREGUE' | 'CANCELADA' | 'EM_EXECUCAO';
  entregue?: string;
  faturada?: string;
  pecas: number;
  mo: number;
  desconto?: number;
  total: number;
  deletada?: boolean;
};
async function criarOs(b: Awaited<ReturnType<typeof criarBase>>, o: OsOpts) {
  seq += 1;
  return b.db.ordemServico.create({
    data: {
      numero: `D${RUN}-${seq}`,
      clienteId: b.cliente.id,
      veiculoId: b.veiculo.id,
      status: o.status ?? 'ENTREGUE',
      kmEntrada: 1,
      desconto: o.desconto ?? 0,
      totalPecas: o.pecas,
      totalMaoObra: o.mo,
      total: o.total,
      entregueEm: o.entregue ? new Date(o.entregue) : null,
      faturadaEm: o.faturada ? new Date(o.faturada) : null,
      deletedAt: o.deletada ? new Date('2026-05-20T12:00:00Z') : null,
    },
  });
}

async function criarVenda(b: Awaited<ReturnType<typeof criarBase>>, situacao: 'FINALIZADA' | 'CANCELADA', bruto: number, total: number, quando: string) {
  seq += 1;
  return b.db.venda.create({
    data: { numero: `VD${RUN}-${seq}`, situacao, totalBruto: bruto, total, finalizadaEm: new Date(quando) },
  });
}

async function saida(b: Awaited<ReturnType<typeof criarBase>>, alvo: { osId?: string; vendaId?: string }, custo: number, qtd: number, quando: string) {
  return b.db.movimentacaoEstoque.create({
    data: { produtoId: b.produto.id, tipo: 'SAIDA', quantidade: qtd, custo, osId: alvo.osId ?? null, vendaId: alvo.vendaId ?? null, userId: 'teste', createdAt: new Date(quando) },
  });
}

async function comissao(b: Awaited<ReturnType<typeof criarBase>>, alvo: { osId?: string; vendaId?: string }, valor: number, quando: string) {
  return b.db.comissao.create({
    data: { ordemServicoId: alvo.osId ?? null, vendaId: alvo.vendaId ?? null, funcionarioId: b.func.id, valorCalculado: valor, base: valor * 10, createdAt: new Date(quando) },
  });
}

async function receber(
  b: Awaited<ReturnType<typeof criarBase>>,
  alvo: { osId?: string; vendaId?: string },
  valorTitulo: number,
  baixas: Array<{ valor: number; dia: string; estornada?: boolean }>,
) {
  const pag = await b.db.pagamentoOs.create({
    data: { ordemServicoId: alvo.osId ?? null, vendaId: alvo.vendaId ?? null, formaPagamentoId: b.forma.id, valor: valorTitulo, efetuadoEm: new Date('2026-05-01T00:00:00Z') },
  });
  const pago = baixas.filter((x) => !x.estornada).reduce((acc, x) => acc + x.valor, 0);
  const t = await b.db.tituloReceber.create({
    data: {
      valorPago: pago, situacao: pago >= valorTitulo ? 'PAGO' : 'ABERTO', pagoEm: pago >= valorTitulo ? new Date('2026-05-15T00:00:00Z') : null,
      pagamentoId: pag.id, ordemServicoId: alvo.osId ?? null, vendaId: alvo.vendaId ?? null, clienteId: alvo.osId ? b.cliente.id : null,
      formaPagamentoId: b.forma.id, numeroParcela: 1, totalParcelas: 1, valor: valorTitulo, vencimento: new Date('2026-05-01T00:00:00Z'),
    },
  });
  for (const x of baixas) {
    await b.db.baixaTitulo.create({
      data: { tituloId: t.id, valor: x.valor, dataPagamento: new Date(`${x.dia}T00:00:00Z`), estornadaEm: x.estornada ? new Date('2026-06-01T12:00:00Z') : null },
    });
  }
}

async function categoria(b: Awaited<ReturnType<typeof criarBase>>, titulo: string, extra: Record<string, unknown> = {}) {
  return b.db.categoriaFinanceira.create({ data: { titulo: `${titulo} ${RUN}`, tipo: 'DESPESA', natureza: 'FIXA', tipoGasto: 'DESPESA', ...extra } });
}

async function pagar(
  b: Awaited<ReturnType<typeof criarBase>>,
  categoriaId: string,
  valor: number,
  competencia: string,
  extra: { situacao?: 'ABERTO' | 'PAGO' | 'CANCELADO'; baixa?: { dia: string; ajuste?: number; estornada?: boolean } } = {},
) {
  seq += 1;
  const l = await b.db.despesaLancamento.create({
    data: { descricao: `Desp ${seq}`, categoriaId, valor, dataCompetencia: new Date(`${competencia}T00:00:00Z`), primeiroVencimento: new Date(`${competencia}T00:00:00Z`), modo: 'AVISTA' },
  });
  const t = await b.db.tituloPagar.create({
    data: {
      lancamentoId: l.id, numeroParcela: 1, descricao: `Desp ${seq}`, categoriaId, valor, vencimento: new Date(`${competencia}T00:00:00Z`),
      dataCompetencia: new Date(`${competencia}T00:00:00Z`), situacao: extra.situacao ?? (extra.baixa ? 'PAGO' : 'ABERTO'),
    },
  });
  if (extra.baixa) {
    await b.db.baixaPagar.create({
      data: {
        tituloId: t.id, valor, ajuste: extra.baixa.ajuste ?? 0, dataPagamento: new Date(`${extra.baixa.dia}T00:00:00Z`),
        estornadaEm: extra.baixa.estornada ? new Date('2026-06-01T12:00:00Z') : null,
      },
    });
  }
  return t;
}

beforeAll(async () => {
  vi.setSystemTime(new Date(`${HOJE}T15:00:00.000Z`));
  migrar(T1);
  migrar(T2);
  app = (await import('../src/server.js')).app;
  await app.ready();

  const b = await criarBase(T1);
  await b.db.configuracao.create({ data: { nomeOficina: 'Oficina DRE', aliquotaServicos: 6.5, aliquotaPecas: 3.75 } });

  // ---------- Ordens de serviço ----------
  // OS1: faturada em 10/05 (entregue em 12/05), peças 1000 + MO 500, desconto 10% (150) → total 1350.
  const os1 = await criarOs(b, { faturada: '2026-05-10T15:00:00Z', entregue: '2026-05-12T15:00:00Z', pecas: 1000, mo: 500, desconto: 0.1, total: 1350 });
  // OS2: entregue em 20/05 sem faturar, peças 300 + MO 200 → 500.
  const os2 = await criarOs(b, { entregue: '2026-05-20T15:00:00Z', pecas: 300, mo: 200, total: 500 });
  // OS3: faturada em ABRIL (30/04 09:00 SP), entregue em maio → conta em abril; só o caixa vê o que foi recebido em maio.
  const os3 = await criarOs(b, { faturada: '2026-04-30T12:00:00Z', entregue: '2026-05-02T15:00:00Z', pecas: 600, mo: 400, total: 1000 });
  // OS4 cancelada e OS5 excluída: fora.
  const os4 = await criarOs(b, { status: 'CANCELADA', entregue: '2026-05-15T15:00:00Z', pecas: 999, mo: 999, total: 1998 });
  const os5 = await criarOs(b, { entregue: '2026-05-15T15:00:00Z', pecas: 888, mo: 888, total: 1776, deletada: true });
  // OS6: entregue 01/06 02:00Z = 31/05 23:00 em São Paulo → ainda é maio. Peças 100 + MO 50.
  const os6 = await criarOs(b, { entregue: '2026-06-01T02:00:00Z', pecas: 100, mo: 50, total: 150 });
  // OS7: entregue 01/05 02:00Z = 30/04 23:00 em São Paulo → abril, fora de maio.
  const os7 = await criarOs(b, { entregue: '2026-05-01T02:00:00Z', pecas: 777, mo: 777, total: 1554 });
  // OS8: só mão de obra com centavos (33,33) → imposto com fração de centavo.
  const os8 = await criarOs(b, { entregue: '2026-05-25T15:00:00Z', pecas: 0, mo: 33.33, total: 33.33 });
  // OS9: aberta (não entregue nem faturada): fora.
  const os9 = await criarOs(b, { status: 'EM_EXECUCAO', pecas: 555, mo: 555, total: 1110 });
  void [os7, os9];

  // ---------- Vendas de balcão ----------
  const v1 = await criarVenda(b, 'FINALIZADA', 400, 380, '2026-05-15T15:00:00Z'); // desconto 20
  const v2 = await criarVenda(b, 'CANCELADA', 700, 700, '2026-05-16T15:00:00Z');

  // ---------- CMV (J2: pela data da OS/venda, não pela da baixa) ----------
  await saida(b, { osId: os1.id }, 10, 3, '2026-04-28T15:00:00Z'); // baixada em abril, OS faturada em maio → 30,00 em maio
  await saida(b, { osId: os2.id }, 20, 2, '2026-05-20T15:00:00Z'); // 40,00
  await saida(b, { osId: os3.id }, 500, 1, '2026-05-03T15:00:00Z'); // OS de abril → fora
  await saida(b, { osId: os4.id }, 77, 1, '2026-05-15T15:00:00Z'); // cancelada → fora
  await saida(b, { osId: os5.id }, 66, 1, '2026-05-15T15:00:00Z'); // excluída → fora
  await saida(b, { vendaId: v1.id }, 25, 4, '2026-05-15T15:00:00Z'); // 100,00
  await saida(b, { vendaId: v2.id }, 5, 1, '2026-05-16T15:00:00Z'); // cancelada → fora

  // ---------- Comissões geradas ----------
  await comissao(b, { osId: os1.id }, 100, '2026-05-11T15:00:00Z');
  await comissao(b, { vendaId: v1.id }, 20, '2026-05-16T15:00:00Z');
  await comissao(b, { osId: os4.id }, 999, '2026-05-15T15:00:00Z'); // OS cancelada → fora
  await comissao(b, { osId: os3.id }, 888, '2026-04-30T15:00:00Z'); // abril → fora
  await comissao(b, { osId: os8.id }, 777, '2026-06-01T04:00:00Z'); // 01/06 01:00 SP → junho → fora

  // ---------- Recebimentos (caixa) ----------
  await receber(b, { osId: os1.id }, 1350, [{ valor: 1350, dia: '2026-05-12' }]);
  await receber(b, { osId: os2.id }, 500, [{ valor: 300, dia: '2026-05-21' }, { valor: 200, dia: '2026-06-03' }]);
  await receber(b, { osId: os3.id }, 1000, [{ valor: 600, dia: '2026-05-03' }, { valor: 100, dia: '2026-05-13', estornada: true }]);
  await receber(b, { vendaId: v1.id }, 380, [{ valor: 380, dia: '2026-05-15' }]);

  // ---------- Categorias e contas a pagar ----------
  const operacional = await categoria(b, 'Peças de terceiros', { natureza: 'VARIAVEL', tipoGasto: 'CUSTO', grupoDre: 'OPERACIONAL' });
  const aluguel = await categoria(b, 'Aluguel', { grupoDre: 'ADMINISTRATIVA' });
  const energia = await categoria(b, 'Energia', { grupoDre: 'ADMINISTRATIVA' });
  const papelaria = await categoria(b, 'Papelaria'); // sem grupo
  const tarifas = await categoria(b, 'Tarifas bancárias', { grupoDre: 'FINANCEIRA' });
  const multa = await categoria(b, 'Multa', { grupoDre: 'NAO_OPERACIONAL' });
  const comissoes = await categoria(b, 'Comissões', { natureza: 'VARIAVEL', tipoGasto: 'CUSTO', grupoDre: 'OPERACIONAL', chaveSistema: 'COMISSAO_FUNCIONARIO' });
  ids = { operacional: operacional.id, aluguel: aluguel.id, energia: energia.id, papelaria: papelaria.id, tarifas: tarifas.id, multa: multa.id, comissoes: comissoes.id };

  await pagar(b, operacional.id, 300, '2026-05-05', { baixa: { dia: '2026-05-28' } });
  await pagar(b, operacional.id, 50, '2026-05-06'); // aberta
  await pagar(b, aluguel.id, 800, '2026-05-01', { baixa: { dia: '2026-05-05' } });
  await pagar(b, aluguel.id, 999, '2026-05-08', { situacao: 'CANCELADO' }); // cancelada → fora
  await pagar(b, aluguel.id, 111, '2026-04-30', { baixa: { dia: '2026-05-10' } }); // competência de abril, paga em maio
  await pagar(b, aluguel.id, 222, '2026-06-01'); // competência de junho → fora
  await pagar(b, energia.id, 200, '2026-05-02', { baixa: { dia: '2026-06-02' } }); // paga em junho
  await pagar(b, papelaria.id, 60, '2026-05-03', { baixa: { dia: '2026-05-15' } });
  await pagar(b, tarifas.id, 40, '2026-05-04', { baixa: { dia: '2026-05-04', ajuste: 2 } }); // 40 + 2 de juros
  await pagar(b, multa.id, 25, '2026-05-07', { baixa: { dia: '2026-05-30', estornada: true } }); // baixa estornada
  await pagar(b, comissoes.id, 500, '2026-05-09', { baixa: { dia: '2026-05-20' } }); // categoria de comissões

  // ---------- Oficina B: sem nada configurado ----------
  const b2 = await criarBase(T2);
  await b2.db.configuracao.create({ data: { nomeOficina: 'Oficina B' } });
}, 240000);

afterAll(async () => {
  await app?.close();
});

describe('Competência — conta feita à mão (2026-05)', () => {
  // RB   = peças OS 1000+300+100 = 1400 · MO 500+200+50+33,33 = 783,33 · balcão 400 → 2583,33
  // Ded  = descontos 150 + 20 = 170 · imp. serviços 783,33×6,5% = 50,91645 → 50,92 · imp. peças (1400+400)×3,75% = 67,50 → 288,42
  // RL   = 2583,33 − 288,42 = 2294,91
  // CS   = 100 + 20 = 120 · MV = 30 + 40 + 100 = 170 · operacional 300+50 = 350 → CSMV = 640 · MC = 1654,91
  // Admin = aluguel 800 + energia 200 + sem classificação (papelaria) 60 = 1060 · financeiras 40 · não operacionais 25 · receitas não op. 0
  // Resultado = 1654,91 − 1060 − 40 − 25 = 529,91
  it('totais e fechamento centavo a centavo', async () => {
    const d = await dre(owner, 'mes=2026-05&regime=competencia');
    expect(d.mes).toBe('2026-05');
    expect(d.regime).toBe('competencia');
    expect(d.totais).toEqual({
      RB: '2583.33', deducoes: '288.42', RL: '2294.91', CS: '120.00', MV: '170.00', CSMV: '640.00', MC: '1654.91',
      admin: '1060.00', financeiras: '40.00', naoOperacionais: '25.00', receitasNaoOperacionais: '0.00', resultado: '529.91',
    });
    const t = d.totais;
    const cents = (s: string) => Math.round(Number(s) * 100);
    expect(cents(t.RB) - cents(t.deducoes) - cents(t.CSMV) - cents(t.admin) - cents(t.financeiras) - cents(t.naoOperacionais) + cents(t.receitasNaoOperacionais)).toBe(cents(t.resultado));
    expect(cents(t.CS) + cents(t.MV) + cents(valorDe(d, 'grupo:OPERACIONAL')!)).toBe(cents(t.CSMV));
  });

  it('linhas: receita, deduções, custos, grupos e categorias', async () => {
    const d = await dre(owner, 'mes=2026-05&regime=competencia');
    expect(valorDe(d, 'rb.os_pecas')).toBe('1400.00');
    expect(valorDe(d, 'rb.os_mao_obra')).toBe('783.33');
    expect(valorDe(d, 'rb.vendas')).toBe('400.00');
    expect(valorDe(d, 'ded.descontos')).toBe('170.00');
    expect(valorDe(d, 'ded.imposto_servicos')).toBe('50.92');
    expect(valorDe(d, 'ded.imposto_pecas')).toBe('67.50');
    expect(valorDe(d, 'csmv.cs')).toBe('120.00');
    expect(valorDe(d, 'csmv.mv')).toBe('170.00');
    expect(valorDe(d, 'grupo:OPERACIONAL')).toBe('350.00');
    expect(valorDe(d, `cat:${ids.operacional}`)).toBe('350.00');
    expect(valorDe(d, 'grupo:ADMINISTRATIVA')).toBe('1060.00');
    expect(valorDe(d, `cat:${ids.aluguel}`)).toBe('800.00');
    expect(valorDe(d, `cat:${ids.energia}`)).toBe('200.00');
    expect(valorDe(d, 'admin.sem_classificacao')).toBe('60.00');
    expect(valorDe(d, 'grupo:FINANCEIRA')).toBe('40.00');
    expect(valorDe(d, `cat:${ids.tarifas}`)).toBe('40.00');
    expect(valorDe(d, 'grupo:NAO_OPERACIONAL')).toBe('25.00');
    expect(valorDe(d, `cat:${ids.multa}`)).toBe('25.00');
    expect(valorDe(d, 'receitas_nao_operacionais')).toBe('0.00');
    // A soma das categorias de cada grupo = total do grupo.
    const soma = (chaves: string[]) => chaves.reduce((s, c) => s + Math.round(Number(valorDe(d, c)) * 100), 0);
    expect(soma([`cat:${ids.aluguel}`, `cat:${ids.energia}`, 'admin.sem_classificacao'])).toBe(Math.round(Number(valorDe(d, 'grupo:ADMINISTRATIVA')) * 100));
  });

  it('a categoria de comissões não entra em nenhuma linha por categoria (a comissão gerada já está em CS)', async () => {
    const d = await dre(owner, 'mes=2026-05&regime=competencia');
    expect(linha(d, `cat:${ids.comissoes}`)).toBeUndefined();
    expect(d.avisos.map((a: { codigo: string }) => a.codigo)).toContain('COMISSAO_CATEGORIA_FORA');
  });

  it('percentuais sobre a RB', async () => {
    const d = await dre(owner, 'mes=2026-05&regime=competencia');
    expect(linha(d, 'RB')?.pct).toBe('100.00');
    expect(linha(d, 'resultado')?.pct).toBe('20.51');
    expect(linha(d, 'RB')?.nivel).toBe('total');
  });

  it('regime padrão é competência', async () => {
    const a = await dre(owner, 'mes=2026-05');
    expect(a.regime).toBe('competencia');
    expect(a.totais.resultado).toBe('529.91');
  });

  it('avisos: 1 categoria sem grupo (com link), sem alíquota não há aviso aqui', async () => {
    const d = await dre(owner, 'mes=2026-05&regime=competencia');
    const sem = d.avisos.find((a: { codigo: string }) => a.codigo === 'CATEGORIAS_SEM_GRUPO');
    expect(sem.mensagem).toMatch(/1 categoria/);
    expect(sem.link).toBeTruthy();
    expect(d.avisos.map((a: { codigo: string }) => a.codigo)).not.toContain('ALIQUOTA_SERVICOS');
  });

  it('gerente também vê (custo:ver)', async () => {
    const d = await dre(manager, 'mes=2026-05&regime=competencia');
    expect(d.totais.resultado).toBe('529.91');
  });
});

describe('Caixa — mesmo cenário (2026-05)', () => {
  // RB = recebido no mês = 1350 + 300 + 600 + 380 = 2630 (baixa estornada de 100 e baixa de junho ficam fora)
  // Serviços (proporcional): OS1 1350×500/1500 = 450 · OS2 300×200/500 = 120 · OS3 600×400/1000 = 240 → 810 · peças = 2630 − 810 = 1820
  // Impostos: 810×6,5% = 52,65 · 1820×3,75% = 68,25 → deduções 120,90 · RL = 2509,10
  // CS = comissões pagas 500 · MV = 0 · operacional pago 300 → CSMV = 800 · MC = 1709,10
  // Admin = aluguel 800 + 111 + sem classificação 60 = 971 · financeiras 40+2 = 42 · não op. 0 (baixa estornada)
  // Resultado = 1709,10 − 971 − 42 = 696,10
  it('totais e fechamento centavo a centavo', async () => {
    const d = await dre(owner, 'mes=2026-05&regime=caixa');
    expect(d.regime).toBe('caixa');
    expect(d.totais).toEqual({
      RB: '2630.00', deducoes: '120.90', RL: '2509.10', CS: '500.00', MV: '0.00', CSMV: '800.00', MC: '1709.10',
      admin: '971.00', financeiras: '42.00', naoOperacionais: '0.00', receitasNaoOperacionais: '0.00', resultado: '696.10',
    });
    const t = d.totais;
    const cents = (s: string) => Math.round(Number(s) * 100);
    expect(cents(t.RB) - cents(t.deducoes) - cents(t.CSMV) - cents(t.admin) - cents(t.financeiras) - cents(t.naoOperacionais) + cents(t.receitasNaoOperacionais)).toBe(cents(t.resultado));
  });

  it('RB = recebido da visão financeira (mesma função recebidoNoPeriodo)', async () => {
    const { recebidoNoPeriodo } = await import('../src/modules/financeiro/visao.service.js');
    const db = await prisma(T1);
    const recebido = await recebidoNoPeriodo(db, '2026-05-01', '2026-05-31');
    const d = await dre(owner, 'mes=2026-05&regime=caixa');
    expect(d.totais.RB).toBe(recebido.toFixed(2));
  });

  it('linhas: separação serviços/peças, impostos, despesas pagas por categoria', async () => {
    const d = await dre(owner, 'mes=2026-05&regime=caixa');
    expect(valorDe(d, 'rb.servicos')).toBe('810.00');
    expect(valorDe(d, 'rb.pecas')).toBe('1820.00');
    expect(valorDe(d, 'ded.imposto_servicos')).toBe('52.65');
    expect(valorDe(d, 'ded.imposto_pecas')).toBe('68.25');
    expect(linha(d, 'ded.descontos')).toBeUndefined();
    expect(valorDe(d, 'csmv.cs')).toBe('500.00');
    expect(valorDe(d, 'csmv.mv')).toBe('0.00');
    expect(valorDe(d, `cat:${ids.operacional}`)).toBe('300.00');
    expect(valorDe(d, `cat:${ids.aluguel}`)).toBe('911.00');
    expect(valorDe(d, 'admin.sem_classificacao')).toBe('60.00');
    expect(linha(d, `cat:${ids.energia}`)).toBeUndefined(); // paga em junho
    expect(valorDe(d, `cat:${ids.tarifas}`)).toBe('42.00');
    expect(linha(d, `cat:${ids.multa}`)).toBeUndefined(); // baixa estornada
    expect(linha(d, `cat:${ids.comissoes}`)).toBeUndefined(); // vira CS, nunca categoria
    expect(valorDe(d, 'grupo:ADMINISTRATIVA')).toBe('971.00');
  });
});

describe('Bordas', () => {
  it('sem alíquota → imposto 0 e avisos; RB = 0 → percentuais nulos; tenant B não vê dados do A', async () => {
    const d = await dre(owner2, 'mes=2026-05&regime=competencia');
    expect(d.totais.RB).toBe('0.00');
    expect(d.totais.resultado).toBe('0.00');
    expect(valorDe(d, 'ded.imposto_servicos')).toBe('0.00');
    expect(valorDe(d, 'ded.imposto_pecas')).toBe('0.00');
    expect(d.linhas.every((l: Linha) => l.pct === null)).toBe(true);
    const codigos = d.avisos.map((a: { codigo: string }) => a.codigo);
    expect(codigos).toContain('ALIQUOTA_SERVICOS');
    expect(codigos).toContain('ALIQUOTA_PECAS');
    expect(d.avisos.find((a: { codigo: string }) => a.codigo === 'ALIQUOTA_SERVICOS').mensagem).toMatch(/alíquota não configurada/i);
    const cx = await dre(owner2, 'mes=2026-05&regime=caixa');
    expect(cx.totais.RB).toBe('0.00');
  });

  it('mês futuro, mês inválido e regime inválido → 400', async () => {
    for (const qs of ['mes=2026-07', 'mes=2026-13', 'mes=2026-00', 'mes=2026-5', 'regime=caixa', 'mes=2026-05&regime=outro']) {
      const res = await owner.raw('GET', `${URL}?${qs}`);
      expect(res.statusCode, qs).toBe(400);
    }
  });

  it('mês corrente (junho) é aceito', async () => {
    const res = await owner.raw('GET', `${URL}?mes=2026-06`);
    expect(res.statusCode).toBe(200);
  });

  it('recepção e mecânico → 403', async () => {
    for (const api of [recep, mecanico]) {
      const res = await api.raw('GET', `${URL}?mes=2026-05`);
      expect(res.statusCode).toBe(403);
    }
  });
});
