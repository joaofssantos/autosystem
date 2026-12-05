import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';

import { addDias, hoje, json, makeApi } from './helpers/api.js';

// specs/financeiro-minimo/spec.md — CA1, CA2, CA3, CA4, CA6 e "recebido no período" (R7).

let app: FastifyInstance;
const api = makeApi(() => app);

beforeAll(async () => {
  const serverMod = await import('../src/server.js');
  app = serverMod.app;
  await app.ready();
}, 30000);

afterAll(async () => {
  await app.close();
});

type Titulo = {
  id: string;
  numeroParcela: number;
  totalParcelas: number;
  valor: string;
  valorPago: string;
  valorAberto: string;
  vencimento: string;
  pagoEm: string | null;
  situacao: string;
  status: string;
};

function porParcela(titulos: Titulo[]) {
  return [...titulos].sort((a, b) => a.numeroParcela - b.numeroParcela);
}

async function lancar(osId: string, body: Record<string, unknown>) {
  return api.call(`/api/v1/os/${osId}/pagamentos`, { efetuadoEm: hoje(), ...body });
}

describe('Cadastros de contas e formas de pagamento', () => {
  it('cria, lista, atualiza e remove (soft) conta e forma de pagamento', async () => {
    const conta = await api.call('/api/v1/financeiro/contas', { nome: `Banco teste ${Date.now()}`, tipo: 'BANCO' });
    expect(conta.tipo).toBe('BANCO');
    expect(Number(conta.saldoInicial)).toBe(0);

    const forma = await api.criarForma({
      tipo: 'CREDITO',
      contaDestinoId: conta.id,
      tarifa: 0.035,
      maxParcelas: 10,
      diasPrimeiroVencimento: 30,
      intervaloDias: 30,
      baixaAutomatica: false,
    });
    expect(forma.contaDestinoId).toBe(conta.id);
    expect(Number(forma.tarifa)).toBeCloseTo(0.035, 6);

    const lista = await api.get('/api/v1/financeiro/formas-pagamento');
    expect(lista.data.some((f: { id: string }) => f.id === forma.id)).toBe(true);

    const atualizada = await api.call(`/api/v1/financeiro/formas-pagamento/${forma.id}`, { maxParcelas: 6 }, 'PUT');
    expect(atualizada.maxParcelas).toBe(6);

    await api.call(`/api/v1/financeiro/formas-pagamento/${forma.id}`, undefined, 'DELETE');
    const depois = await api.get('/api/v1/financeiro/formas-pagamento');
    expect(depois.data.some((f: { id: string }) => f.id === forma.id)).toBe(false);

    const contas = await api.get('/api/v1/financeiro/contas');
    expect(contas.data.some((c: { id: string }) => c.id === conta.id)).toBe(true);
  });

  it('forma com baixa automática e mais de 1 parcela é rejeitada (400)', async () => {
    const res = await api.raw('POST', '/api/v1/financeiro/formas-pagamento', {
      nome: `Inválida ${Date.now()}`,
      tipo: 'PIX',
      maxParcelas: 3,
      baixaAutomatica: true,
    });
    expect(res.statusCode).toBe(400);
  });
});

describe('CA1 — OS de R$ 900 em 3× no crédito', () => {
  it('gera 3 títulos de 300 em +30/+60/+90 e a baixa do 1º deixa R$ 600 em aberto', async () => {
    const { osId } = await api.criarOsDe(900);
    const credito = await api.formaCredito();
    const efetuadoEm = hoje();

    const pagamento = await lancar(osId, { formaPagamentoId: credito.id, valor: 900, parcelas: 3, efetuadoEm });
    expect(pagamento.status).toBe('ATIVO');
    const titulos = porParcela(pagamento.titulos);
    expect(titulos).toHaveLength(3);
    expect(titulos.map((t) => t.valor)).toEqual(['300.00', '300.00', '300.00']);
    expect(titulos.map((t) => t.vencimento)).toEqual([
      addDias(efetuadoEm, 30),
      addDias(efetuadoEm, 60),
      addDias(efetuadoEm, 90),
    ]);
    expect(titulos.every((t) => t.status === 'A_VENCER' && t.totalParcelas === 3)).toBe(true);

    const baixa = await api.call(`/api/v1/financeiro/titulos/${titulos[0]!.id}/baixas`, {});
    expect(baixa.titulo.status).toBe('PAGO');
    expect(baixa.titulo.valorAberto).toBe('0.00');

    const resumo = (await api.pagamentosOs(osId)).resumo;
    expect(resumo.totalOs).toBe('900.00');
    expect(resumo.totalLancado).toBe('900.00');
    expect(resumo.recebido).toBe('300.00');
    expect(resumo.emAberto).toBe('600.00');
    expect(resumo.faturada).toBe(true);

    const lista = await api.get(`/api/v1/financeiro/titulos?ordemServicoId=${osId}`);
    expect(porParcela(lista.data).map((t: Titulo) => t.status)).toEqual(['PAGO', 'A_VENCER', 'A_VENCER']);
  });

  it('baixa parcial mantém o título aberto; valor acima do aberto → 422', async () => {
    const { osId } = await api.criarOsDe(900);
    const credito = await api.formaCredito();
    const pagamento = await lancar(osId, { formaPagamentoId: credito.id, valor: 900, parcelas: 3 });
    const t1 = porParcela(pagamento.titulos)[0]!;

    const parcial = await api.call(`/api/v1/financeiro/titulos/${t1.id}/baixas`, { valor: 100 });
    expect(parcial.titulo.status).toBe('A_VENCER');
    expect(parcial.titulo.valorPago).toBe('100.00');
    expect(parcial.titulo.valorAberto).toBe('200.00');

    const excesso = await api.raw('POST', `/api/v1/financeiro/titulos/${t1.id}/baixas`, { valor: 200.01 });
    expect(excesso.statusCode).toBe(422);

    const resto = await api.call(`/api/v1/financeiro/titulos/${t1.id}/baixas`, { valor: 200 });
    expect(resto.titulo.status).toBe('PAGO');

    const deNovo = await api.raw('POST', `/api/v1/financeiro/titulos/${t1.id}/baixas`, {});
    expect(deNovo.statusCode).toBe(422);

    expect((await api.pagamentosOs(osId)).resumo.emAberto).toBe('600.00');
  });

  it('parcelas acima do máximo da forma → 422', async () => {
    const { osId } = await api.criarOsDe(900);
    const credito = await api.formaCredito(); // máx 12
    const res = await api.raw('POST', `/api/v1/os/${osId}/pagamentos`, {
      formaPagamentoId: credito.id,
      valor: 900,
      parcelas: 13,
    });
    expect(res.statusCode).toBe(422);
  });
});

describe('CA2 — arredondamento', () => {
  it('R$ 100 em 3× → 33,34 + 33,33 + 33,33 (centavo na 1ª)', async () => {
    const { osId } = await api.criarOsDe(100);
    const credito = await api.formaCredito();
    const pagamento = await lancar(osId, { formaPagamentoId: credito.id, valor: 100, parcelas: 3 });
    expect(porParcela(pagamento.titulos).map((t) => t.valor)).toEqual(['33.34', '33.33', '33.33']);
  });
});

describe('CA3 — PIX à vista', () => {
  it('gera título já pago na data e a OS fica faturada', async () => {
    const { osId } = await api.criarOsDe(250);
    const pix = await api.formaPix();
    expect((await api.pagamentosOs(osId)).resumo.faturada).toBe(false);

    const efetuadoEm = hoje();
    const pagamento = await lancar(osId, { formaPagamentoId: pix.id, valor: 250, efetuadoEm });
    const [t] = pagamento.titulos as Titulo[];
    expect(pagamento.titulos).toHaveLength(1);
    expect(t!.status).toBe('PAGO');
    expect(t!.situacao).toBe('PAGO');
    expect(t!.vencimento).toBe(efetuadoEm);
    expect(t!.pagoEm).toBe(efetuadoEm);
    expect(t!.valorPago).toBe('250.00');

    const resumo = (await api.pagamentosOs(osId)).resumo;
    expect(resumo.faturada).toBe(true);
    expect(resumo.recebido).toBe('250.00');
    expect(resumo.emAberto).toBe('0.00');
    expect(resumo.saldoALancar).toBe('0.00');
  });
});

describe('CA4 — atraso, inadimplentes e bloqueio', () => {
  it('título vencido → ATRASADO; cliente em inadimplentes; com bloqueio e atraso acima do limite, criar OS → 422', async () => {
    const cliente = await api.criarCliente({ bloqueioInadimplencia: true, limiteInadimplencia: 50 });
    expect(cliente.bloqueioInadimplencia).toBe(true);
    expect(Number(cliente.limiteInadimplencia)).toBe(50);

    const { osId, veiculoId } = await api.criarOsDe(300, cliente.id);
    const credito = await api.formaCredito();
    // efetuado há 40 dias, 1º vencimento +30 → venceu há 10 dias
    const pagamento = await lancar(osId, {
      formaPagamentoId: credito.id,
      valor: 300,
      parcelas: 1,
      efetuadoEm: addDias(hoje(), -40),
    });
    const titulo = pagamento.titulos[0] as Titulo;
    expect(titulo.status).toBe('ATRASADO');

    const atrasados = await api.get(`/api/v1/financeiro/titulos?status=ATRASADO&clienteId=${cliente.id}`);
    expect(atrasados.data.map((t: Titulo) => t.id)).toEqual([titulo.id]);
    expect(atrasados.resumo.atrasado).toBe('300.00');

    const inad = await api.get('/api/v1/financeiro/inadimplentes');
    const linha = inad.data.find((c: { clienteId: string }) => c.clienteId === cliente.id);
    expect(linha).toBeTruthy();
    expect(linha.valorAtrasado).toBe('300.00');
    expect(linha.titulosAtrasados).toBe(1);
    expect(linha.bloqueado).toBe(true);

    const bloqueada = await api.raw('POST', '/api/v1/os', { clienteId: cliente.id, veiculoId, kmEntrada: 1200 });
    expect(bloqueada.statusCode).toBe(422);
    const msg = json(bloqueada).error.message as string;
    expect(msg).toMatch(/inadimplente/i);
    expect(msg).toContain('300,00');
    expect(msg).toContain('50,00');

    // baixa → sai dos inadimplentes e volta a poder abrir OS
    await api.call(`/api/v1/financeiro/titulos/${titulo.id}/baixas`, {});
    const inad2 = await api.get('/api/v1/financeiro/inadimplentes');
    expect(inad2.data.some((c: { clienteId: string }) => c.clienteId === cliente.id)).toBe(false);
    await api.call('/api/v1/os', { clienteId: cliente.id, veiculoId, kmEntrada: 1200 });
  });

  it('sem bloqueio (ou atraso dentro do limite) a OS é criada mesmo com atraso', async () => {
    const semBloqueio = await api.criarCliente();
    const { osId, veiculoId } = await api.criarOsDe(300, semBloqueio.id);
    const credito = await api.formaCredito();
    await lancar(osId, { formaPagamentoId: credito.id, valor: 300, efetuadoEm: addDias(hoje(), -40) });
    await api.call('/api/v1/os', { clienteId: semBloqueio.id, veiculoId, kmEntrada: 1200 });

    const dentroDoLimite = await api.criarCliente({ bloqueioInadimplencia: true, limiteInadimplencia: 300 });
    const r = await api.criarOsDe(300, dentroDoLimite.id);
    await lancar(r.osId, { formaPagamentoId: credito.id, valor: 300, efetuadoEm: addDias(hoje(), -40) });
    await api.call('/api/v1/os', { clienteId: dentroDoLimite.id, veiculoId: r.veiculoId, kmEntrada: 1200 });
  });
});

describe('CA6 — sobrepagamento e estorno', () => {
  it('pagamento acima do saldo → 422; estorno devolve o saldo', async () => {
    const { osId } = await api.criarOsDe(500);
    const pix = await api.formaPix();

    const p1 = await lancar(osId, { formaPagamentoId: pix.id, valor: 400 });
    const excedente = await api.raw('POST', `/api/v1/os/${osId}/pagamentos`, { formaPagamentoId: pix.id, valor: 200 });
    expect(excedente.statusCode).toBe(422);

    await lancar(osId, { formaPagamentoId: pix.id, valor: 100 });
    let resumo = (await api.pagamentosOs(osId)).resumo;
    expect(resumo.saldoALancar).toBe('0.00');
    expect(resumo.faturada).toBe(true);

    const estornado = await api.call(`/api/v1/os/${osId}/pagamentos/${p1.id}/estornar`, { motivo: 'teste' });
    expect(estornado.status).toBe('ESTORNADO');
    expect(estornado.titulos.every((t: Titulo) => t.status === 'CANCELADO')).toBe(true);

    resumo = (await api.pagamentosOs(osId)).resumo;
    expect(resumo.totalLancado).toBe('100.00');
    expect(resumo.saldoALancar).toBe('400.00');
    expect(resumo.recebido).toBe('100.00');
    expect(resumo.faturada).toBe(false);

    const deNovo = await api.raw('POST', `/api/v1/os/${osId}/pagamentos/${p1.id}/estornar`, {});
    expect(deNovo.statusCode).toBe(422);

    await lancar(osId, { formaPagamentoId: pix.id, valor: 400 });
    expect((await api.pagamentosOs(osId)).resumo.faturada).toBe(true);
  });

  it('excedente só passa com confirmarExcedente: true', async () => {
    const { osId } = await api.criarOsDe(100);
    const pix = await api.formaPix();
    const res = await api.raw('POST', `/api/v1/os/${osId}/pagamentos`, { formaPagamentoId: pix.id, valor: 110 });
    expect(res.statusCode).toBe(422);
    await lancar(osId, { formaPagamentoId: pix.id, valor: 110, confirmarExcedente: true });
    expect((await api.pagamentosOs(osId)).resumo.totalLancado).toBe('110.00');
  });

  it('OS com pagamento ativo não pode ser cancelada (422)', async () => {
    const { osId } = await api.criarOsDe(100);
    const pix = await api.formaPix();
    await lancar(osId, { formaPagamentoId: pix.id, valor: 100 });
    const res = await api.raw('POST', `/api/v1/os/${osId}/status`, { novoStatus: 'CANCELADA' });
    expect(res.statusCode).toBe(422);
  });

  it('valor com mais de 2 casas decimais → 400', async () => {
    const { osId } = await api.criarOsDe(100);
    const pix = await api.formaPix();
    const res = await api.raw('POST', `/api/v1/os/${osId}/pagamentos`, { formaPagamentoId: pix.id, valor: 10.005 });
    expect(res.statusCode).toBe(400);
  });
});

describe('R7 — relatório financeiro: recebido no período (regime de caixa)', () => {
  const DIA = 86_400_000;
  const inicio = new Date(Date.now() - 2 * DIA).toISOString();
  let bump = 0;
  async function relatorio() {
    bump += 1;
    const ate = new Date(Date.now() + 2 * DIA + bump).toISOString();
    const qs = `de=${encodeURIComponent(inicio)}&ate=${encodeURIComponent(ate)}`;
    return (await api.get(`/api/v1/relatorios/financeiro?${qs}`)).data;
  }

  it('pagamento PIX entra em recebidoNoPeriodo sem mudar faturamentoTotal; estorno tira', async () => {
    const { osId } = await api.criarOsDe(250);
    const pix = await api.formaPix();

    const antes = await relatorio();
    expect(typeof antes.recebidoNoPeriodo).toBe('number');

    const p = await lancar(osId, { formaPagamentoId: pix.id, valor: 250 });
    const depois = await relatorio();
    expect(depois.recebidoNoPeriodo - antes.recebidoNoPeriodo).toBeCloseTo(250, 2);
    expect(depois.faturamentoTotal).toBeCloseTo(antes.faturamentoTotal, 2);

    await api.call(`/api/v1/os/${osId}/pagamentos/${p.id}/estornar`, {});
    const final = await relatorio();
    expect(final.recebidoNoPeriodo).toBeCloseTo(antes.recebidoNoPeriodo, 2);
  });
});
