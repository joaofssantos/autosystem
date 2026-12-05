import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';

import { makeApi, sufixo } from './helpers/api.js';

// specs/financeiro-minimo/spec.md — CA5 / D-FIN-1: comissão nasce na PRONTA, sobre o valor do item de
// mão de obra (desconto geral da OS não reduz); ENTREGUE não duplica; CANCELADA e reabertura removem.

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

async function criarMecanico() {
  return api.call('/api/v1/funcionarios', {
    nome: `Mecânico ${sufixo()}`,
    tipoComissao: 'PERCENTUAL',
    percentualComissao: 0.1,
  });
}

async function comissoesDaOs(funcionarioId: string, osId: string) {
  const mes = new Date().toISOString().slice(0, 7);
  const res = await api.get(`/api/v1/funcionarios/${funcionarioId}/comissoes?mes=${mes}`);
  return (res.data as Array<{ base: string; valorCalculado: string; ordemServico: { id: string } }>).filter(
    (c) => c.ordemServico.id === osId,
  );
}

/** OS com mão de obra de R$ 500 do mecânico e 10% de desconto geral (total 450). */
async function osComMaoObra500(funcionarioId: string) {
  const { osId } = await api.criarOsVazia();
  await api.adicionarMaoObra(osId, 500, funcionarioId);
  const os = await api.call(`/api/v1/os/${osId}`, { desconto: 0.1 }, 'PUT');
  expect(Number(os.total)).toBeCloseTo(450, 2);
  return osId;
}

describe('CA5 — comissão na PRONTA', () => {
  it('PRONTA gera comissão sobre 500; ENTREGUE não duplica', async () => {
    const mecanico = await criarMecanico();
    const osId = await osComMaoObra500(mecanico.id);

    await api.transitar(osId, 'EM_EXECUCAO');
    expect(await comissoesDaOs(mecanico.id, osId)).toHaveLength(0);

    await api.transitar(osId, 'PRONTA');
    const naPronta = await comissoesDaOs(mecanico.id, osId);
    expect(naPronta).toHaveLength(1);
    expect(Number(naPronta[0]!.base)).toBeCloseTo(500, 2);
    expect(Number(naPronta[0]!.valorCalculado)).toBeCloseTo(50, 2);

    await api.transitar(osId, 'ENTREGUE', { kmSaida: 1100 });
    const naEntrega = await comissoesDaOs(mecanico.id, osId);
    expect(naEntrega).toHaveLength(1);
    expect(Number(naEntrega[0]!.valorCalculado)).toBeCloseTo(50, 2);
  });

  it('cancelar a OS remove a comissão', async () => {
    const mecanico = await criarMecanico();
    const osId = await osComMaoObra500(mecanico.id);
    await api.transitar(osId, 'EM_EXECUCAO');
    await api.transitar(osId, 'PRONTA');
    expect(await comissoesDaOs(mecanico.id, osId)).toHaveLength(1);

    await api.transitar(osId, 'CANCELADA');
    expect(await comissoesDaOs(mecanico.id, osId)).toHaveLength(0);
  });

  it('voltar de PRONTA para EM_EXECUCAO remove; re-finalizar recalcula sem duplicar', async () => {
    const mecanico = await criarMecanico();
    const osId = await osComMaoObra500(mecanico.id);
    await api.transitar(osId, 'EM_EXECUCAO');
    await api.transitar(osId, 'PRONTA');
    expect(await comissoesDaOs(mecanico.id, osId)).toHaveLength(1);

    const reaberta = await api.transitar(osId, 'EM_EXECUCAO');
    expect(reaberta.concluidoEm).toBeNull();
    expect(await comissoesDaOs(mecanico.id, osId)).toHaveLength(0);

    await api.adicionarMaoObra(osId, 100, mecanico.id);
    await api.transitar(osId, 'PRONTA');
    const refeita = await comissoesDaOs(mecanico.id, osId);
    expect(refeita).toHaveLength(2);
    const soma = refeita.reduce((acc, c) => acc + Number(c.valorCalculado), 0);
    expect(soma).toBeCloseTo(60, 2);
  });
});
