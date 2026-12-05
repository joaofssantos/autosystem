import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';

import { addDias, hoje, makeApi, sufixo } from './helpers/api.js';

// Rodada 2 do QA (PR #5): corrida baixa × estorno, comissão desatualizada em OS PRONTA editada,
// parcelas maiores que o nº de centavos e janela de datas do "recebido no período" em America/Sao_Paulo.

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

describe('R2-1 — baixa concorrente com estorno', () => {
  it('nunca sobra baixa ativa em título cancelado (10 rodadas com Promise.all)', async () => {
    const credito = await api.formaCredito();
    for (let rodada = 0; rodada < 10; rodada += 1) {
      const { osId } = await api.criarOsDe(300);
      const pagamento = await api.call(`/api/v1/os/${osId}/pagamentos`, {
        formaPagamentoId: credito.id,
        valor: 300,
        efetuadoEm: hoje(),
      });
      const tituloId = pagamento.titulos[0].id as string;

      const [baixa, estorno] = await Promise.all([
        api.raw('POST', `/api/v1/financeiro/titulos/${tituloId}/baixas`, {}),
        api.raw('POST', `/api/v1/os/${osId}/pagamentos/${pagamento.id}/estornar`, {}),
      ]);
      expect(estorno.statusCode, estorno.payload).toBe(200);
      expect([200, 422], baixa.payload).toContain(baixa.statusCode);

      const { resumo, pagamentos } = await api.pagamentosOs(osId);
      expect(pagamentos[0].titulos[0].status, `rodada ${rodada}`).toBe('CANCELADO');
      expect(resumo.recebido, `rodada ${rodada}`).toBe('0.00');
    }
  });
});

describe('R2-2 — comissão acompanha edição de itens em OS PRONTA', () => {
  async function comissoes(funcionarioId: string, osId: string) {
    const mes = new Date().toISOString().slice(0, 7);
    const res = await api.get(`/api/v1/funcionarios/${funcionarioId}/comissoes?mes=${mes}`);
    return (res.data as Array<{ valorCalculado: string; ordemServico: { id: string } }>).filter(
      (c) => c.ordemServico.id === osId,
    );
  }
  const soma = (cs: Array<{ valorCalculado: string }>) => cs.reduce((a, c) => a + Number(c.valorCalculado), 0);

  it('R$ 500 → PRONTA → +R$ 200 → ENTREGUE = 70; remover item em PRONTA recalcula', async () => {
    const mecanico = await api.call('/api/v1/funcionarios', {
      nome: `Mecânico R2 ${sufixo()}`,
      tipoComissao: 'PERCENTUAL',
      percentualComissao: 0.1,
    });
    const { osId } = await api.criarOsVazia();
    await api.adicionarMaoObra(osId, 500, mecanico.id);
    await api.transitar(osId, 'EM_EXECUCAO');
    await api.transitar(osId, 'PRONTA');
    expect(soma(await comissoes(mecanico.id, osId))).toBeCloseTo(50, 2);

    const extra = await api.adicionarMaoObra(osId, 200, mecanico.id);
    expect(soma(await comissoes(mecanico.id, osId))).toBeCloseTo(70, 2);

    await api.call(`/api/v1/os/${osId}/itens/${extra.id}`, { quantidade: 2 }, 'PUT');
    expect(soma(await comissoes(mecanico.id, osId))).toBeCloseTo(90, 2);

    const res = await api.raw('DELETE', `/api/v1/os/${osId}/itens/${extra.id}`);
    expect(res.statusCode, res.payload).toBe(200);
    expect(soma(await comissoes(mecanico.id, osId))).toBeCloseTo(50, 2);

    await api.adicionarMaoObra(osId, 200, mecanico.id);
    await api.transitar(osId, 'ENTREGUE', { kmSaida: 1100 });
    const finais = await comissoes(mecanico.id, osId);
    expect(finais).toHaveLength(2);
    expect(soma(finais)).toBeCloseTo(70, 2);
  });
});

describe('R2-3 — parcelas maiores que o nº de centavos', () => {
  it('R$ 0,01 em 3× → 422', async () => {
    const { osId } = await api.criarOsDe(100);
    const credito = await api.formaCredito();
    const res = await api.raw('POST', `/api/v1/os/${osId}/pagamentos`, {
      formaPagamentoId: credito.id,
      valor: 0.01,
      parcelas: 3,
    });
    expect(res.statusCode, res.payload).toBe(422);
  });
});

describe('R2-4 — recebido no período usa datas de calendário em America/Sao_Paulo', () => {
  let n = 0;
  async function recebido(de: string, ate: string) {
    n += 1;
    const qs = `de=${encodeURIComponent(de)}&ate=${encodeURIComponent(ate)}&_=${n}`;
    const res = await api.raw('GET', `/api/v1/relatorios/financeiro?${qs}`);
    expect(res.statusCode, res.payload).toBe(200);
    return JSON.parse(res.payload).data.recebidoNoPeriodo as number;
  }

  it('baixa de amanhã fica fora de ate=hojeT23:59:59-03:00 e dentro de ate=amanhã', async () => {
    const h = hoje();
    const amanha = addDias(h, 1);
    const ateHoje = `${h}T23:59:59-03:00`;
    const ateAmanha = `${amanha}T23:59:59-03:00`;

    const antesHoje = await recebido(h, ateHoje);
    const antesAmanha = await recebido(h, ateAmanha);

    const { osId } = await api.criarOsDe(250);
    const pix = await api.formaPix();
    await api.call(`/api/v1/os/${osId}/pagamentos`, { formaPagamentoId: pix.id, valor: 250, efetuadoEm: amanha });

    expect((await recebido(h, ateHoje)) - antesHoje).toBeCloseTo(0, 2);
    expect((await recebido(h, ateAmanha)) - antesAmanha).toBeCloseTo(250, 2);
    // de só com data = o dia de calendário inteiro (amanhã começa às 00:00 de São Paulo)
    expect(await recebido(amanha, ateAmanha)).toBeGreaterThanOrEqual(250);
  });
});
