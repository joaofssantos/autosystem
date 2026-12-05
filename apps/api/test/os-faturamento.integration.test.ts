import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';

import { json, makeApi } from './helpers/api.js';
import { getPrismaClient } from '../src/lib/prisma-tenant.js';

// W1-3 — faturamento separado da entrega (j-20261205-ht).

let app: FastifyInstance;
const api = makeApi(() => app);
const prisma = () => getPrismaClient(process.env.DEV_TENANT_SCHEMA ?? 'oficina_dev');
const MSG = 'Lance ao menos um pagamento antes de faturar esta OS';

beforeAll(async () => {
  app = (await import('../src/server.js')).app;
  await app.ready();
}, 30000);

afterAll(async () => {
  await config(false);
  await app.close();
});

const config = (ligada: boolean) => api.call('/api/v1/configuracoes', { faturarSomenteComPagamento: ligada }, 'PUT');
const faturar = (osId: string) => api.raw('POST', `/api/v1/os/${osId}/faturar`);
const estornar = (osId: string) => api.raw('POST', `/api/v1/os/${osId}/estornar-faturamento`);

async function osPronta(valor = 500) {
  const r = await api.criarOsDe(valor);
  await api.transitar(r.osId, 'EM_EXECUCAO');
  await api.transitar(r.osId, 'PRONTA');
  return r;
}

const mensagem = (res: { payload: string }) => json(res).error.message as string;

describe('config faturarSomenteComPagamento', () => {
  it('ligada: sem pagamento → 422; com pagamento → 200 e faturadaEm; segunda vez → 409', async () => {
    await config(true);
    const { osId } = await osPronta();

    const sem = await faturar(osId);
    expect(sem.statusCode).toBe(422);
    expect(mensagem(sem)).toBe(MSG);

    const forma = await api.formaPix();
    await api.call(`/api/v1/os/${osId}/pagamentos`, { formaPagamentoId: forma.id, valor: 100 });

    const com = await faturar(osId);
    expect(com.statusCode, com.payload).toBe(200);
    expect(json(com).data.faturadaEm).toBeTruthy();
    expect(json(com).data.faturadaPor).toBe('dev-user');
    expect(json(com).data.status).toBe('PRONTA');

    expect((await faturar(osId)).statusCode).toBe(409);
  });

  it('desligada (padrão): fatura sem pagamento', async () => {
    await config(false);
    const { osId } = await osPronta();
    const res = await faturar(osId);
    expect(res.statusCode, res.payload).toBe(200);
    expect(json(res).data.faturadaEm).toBeTruthy();
  });
});

describe('regras da ação Faturar', () => {
  beforeAll(() => config(false));

  it('status anterior a PRONTA ou CANCELADA → 422', async () => {
    const { osId } = await api.criarOsDe(100);
    expect((await faturar(osId)).statusCode).toBe(422);
    await api.transitar(osId, 'EM_EXECUCAO');
    expect((await faturar(osId)).statusCode).toBe(422);
    await api.transitar(osId, 'CANCELADA');
    expect((await faturar(osId)).statusCode).toBe(422);
  });

  it('OS inexistente → 404', async () => {
    expect((await faturar('00000000-0000-4000-8000-000000000000')).statusCode).toBe(404);
  });

  it('OS ENTREGUE pode ser faturada; entregar não exige faturar', async () => {
    const { osId } = await osPronta();
    await api.transitar(osId, 'ENTREGUE', { kmSaida: 1100 });
    expect((await api.buscarOs(osId)).faturadaEm).toBeNull();
    expect((await faturar(osId)).statusCode).toBe(200);
  });

  it('duas chamadas concorrentes: uma fatura, a outra recebe 409', async () => {
    const { osId } = await osPronta();
    const res = await Promise.all([faturar(osId), faturar(osId)]);
    expect(res.map((r) => r.statusCode).sort()).toEqual([200, 409]);
  });

  it('OS faturada: itens/desconto travados, não cancela nem reabre, mas pode entregar', async () => {
    const { osId } = await osPronta();
    await faturar(osId);

    const item = await api.raw('PUT', `/api/v1/os/${osId}`, { desconto: 0.1 });
    expect(item.statusCode).toBe(422);
    expect(mensagem(item)).toMatch(/faturada/i);
    const itemId = (await api.buscarOs(osId)).itens[0].id;
    expect((await api.raw('DELETE', `/api/v1/os/${osId}/itens/${itemId}`)).statusCode).toBe(422);

    for (const novoStatus of ['CANCELADA', 'EM_EXECUCAO']) {
      const res = await api.raw('POST', `/api/v1/os/${osId}/status`, { novoStatus });
      expect(res.statusCode, novoStatus).toBe(422);
      expect(mensagem(res)).toMatch(/faturada/i);
    }

    const entregue = await api.transitar(osId, 'ENTREGUE', { kmSaida: 1100 });
    expect(entregue.status).toBe('ENTREGUE');
    expect(entregue.faturadaEm).toBeTruthy();
  });

  it('estornar o faturamento limpa os campos e libera a edição; sem faturamento → 422', async () => {
    const { osId } = await osPronta();
    expect((await estornar(osId)).statusCode).toBe(422);
    await faturar(osId);
    const res = await estornar(osId);
    expect(res.statusCode, res.payload).toBe(200);
    expect(json(res).data.faturadaEm).toBeNull();
    expect(json(res).data.faturadaPor).toBeNull();
    await api.call(`/api/v1/os/${osId}`, { desconto: 0.1 }, 'PUT');
  });
});

describe('relatórios reconhecem por coalesce(faturadaEm, entregueEm)', () => {
  beforeAll(() => config(false));

  // Ano aleatório no passado: o banco de teste é compartilhado e o cache é por período.
  const ano = 1971 + Math.floor(Math.random() * 25);
  const mesA = { de: `${ano}-03-01`, ate: `${ano}-03-31` };
  const mesB = { de: `${ano}-04-01`, ate: `${ano}-04-30` };

  async function medir(p: { de: string; ate: string }) {
    const qs = `de=${p.de}&ate=${p.ate}`;
    const iso = `periodo=personalizado&de=${p.de}T00:00:00.000Z&ate=${p.ate}T23:59:59.999Z`;
    const fin = (await api.get(`/api/v1/relatorios/financeiro?${qs}`)).data;
    const dre = (await api.get(`/api/v1/relatorios/dre?${qs}`)).data;
    const dash = (await api.get(`/api/v1/dashboard/gerencial?${iso}`)).data;
    const cli = (await api.get(`/api/v1/relatorios/clientes?${qs}`)).data;
    return { fin, dre, dash, cli };
  }

  it('faturada no mês A e entregue no B conta só em A; OS antiga só entregue conta no mês da entrega', async () => {
    const antesA = await medir(mesA);
    const antesB = await medir(mesB);

    const nova = await osPronta(700);
    await faturar(nova.osId);
    await api.transitar(nova.osId, 'ENTREGUE', { kmSaida: 1100 });
    await prisma().ordemServico.update({
      where: { id: nova.osId },
      data: { faturadaEm: new Date(`${ano}-03-10T12:00:00Z`), entregueEm: new Date(`${ano}-04-10T12:00:00Z`) },
    });

    const antiga = await osPronta(300);
    await api.transitar(antiga.osId, 'ENTREGUE', { kmSaida: 1100 });
    await prisma().ordemServico.update({
      where: { id: antiga.osId },
      data: { entregueEm: new Date(`${ano}-04-15T12:00:00Z`) },
    });

    const soFaturada = await osPronta(50);
    await faturar(soFaturada.osId);
    await prisma().ordemServico.update({
      where: { id: soFaturada.osId },
      data: { faturadaEm: new Date(`${ano}-03-20T12:00:00Z`) },
    });

    // Invalida o cache dos relatórios/dashboard (as datas foram ajustadas direto no banco).
    await faturar((await osPronta(1)).osId);

    const a = await medir(mesA);
    const b = await medir(mesB);

    expect(a.fin.faturamentoTotal - antesA.fin.faturamentoTotal).toBe(750);
    expect(b.fin.faturamentoTotal - antesB.fin.faturamentoTotal).toBe(300);
    expect(a.fin.osConcluidas - antesA.fin.osConcluidas).toBe(2);
    expect(a.dre.receitaLiquida - antesA.dre.receitaLiquida).toBe(750);
    expect(b.dre.receitaLiquida - antesB.dre.receitaLiquida).toBe(300);
    expect(a.dash.faturamento.total - antesA.dash.faturamento.total).toBe(750);
    expect(b.dash.faturamento.total - antesB.dash.faturamento.total).toBe(300);
    const porDia = (d: any, dia: string) => d.receitaPorDia.find((r: any) => r.data === dia)?.total ?? 0;
    expect(porDia(a.dash, `${ano}-03-10`) - porDia(antesA.dash, `${ano}-03-10`)).toBe(700);
    expect(porDia(b.dash, `${ano}-04-10`) - porDia(antesB.dash, `${ano}-04-10`)).toBe(0);
    const receitaCliente = (c: any, id: string) => c.ranking.find((r: any) => r.id === id)?.receitaTotal ?? 0;
    expect(receitaCliente(a.cli, nova.clienteId)).toBe(700);
    expect(receitaCliente(b.cli, nova.clienteId)).toBe(0);
  });
});
