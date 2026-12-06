import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { FastifyInstance } from 'fastify';

import { json, makeApi, sufixo } from './helpers/api.js';
import { migrar } from './helpers/tenants.js';

// W3-B — relatório "Faturamento por tipo de OS". Mesma regra de data do J2: COALESCE(faturada_em, entregue_em) no período,
// fuso America/Sao_Paulo; cancelada e excluída fora; item reprovado fora (o total da OS já os exclui). Sem custo/margem.
//
// CONTA À MÃO — período out/2026 (de 2026-10-01T00:00-03:00 até 2026-10-31T23:59:59.999-03:00):
//   OS1  Revisão    300,00  faturada 15/10 12:00 SP                          → entra
//   OS2  Revisão    200,00  faturada 31/10 23:30 SP (= 01/11 02:30Z)         → entra (virada de mês: em UTC já seria novembro)
//   OS3  Revisão    700,00  faturada 01/11 00:30 SP (= 01/11 03:30Z)         → fora (novembro)
//   OS4  Funilaria  1000,00 faturada 10/10; item reprovado de 400 não conta  → entra com 1000,00
//   OS5  Funilaria  5000,00 CANCELADA (tinha faturada_em em out)             → fora
//   OS6  Garantia   150,00  entregue 20/10, nunca faturada                   → entra (data = entrega); tipo inativado depois
//   OS7  (sem tipo) 80,00   faturada 02/10                                   → entra
//   OS8  (sem tipo) 20,00   faturada 31/10 12:00 SP                          → entra
//   OS9  Garantia   999,00  excluída (deleted_at)                            → fora
//   OS10 Funilaria  60,00   entregue 05/10 mas faturada só em 10/11          → fora (a data que vale é a do faturamento)
//   Esperado: Revisão 2 × 500,00 · Funilaria 1 × 1.000,00 · Garantia 1 × 150,00 · Sem tipo 2 × 100,00 → total 6 × 1.750,00

vi.mock('@clerk/backend', () => ({
  async verifyToken(token: string) {
    const [prefixo, role, schema] = String(token).split(':');
    if (prefixo !== 'teste') throw new Error('token inválido (stub de teste)');
    return { sub: `teste-${role}`, role, tenantSchema: schema, tenantId: schema };
  },
}));
process.env.CLERK_JWT_KEY = 'chave-falsa-de-teste';

const T = `tenant_reltipo_${sufixo()}`;
let app: FastifyInstance;
const como = (role: string) => makeApi(() => app, { authorization: `Bearer teste:${role}:${T}` });
const owner = como('owner');
const manager = como('manager');
const recep = como('receptionist');
const prisma = async () => (await import('../src/lib/prisma-tenant.js')).getPrismaClient(T);

const URL_OUT = '/api/v1/relatorios/faturamento-por-tipo?de=2026-10-01T00:00:00.000-03:00&ate=2026-10-31T23:59:59.999-03:00';
type Linha = { tipoId: string | null; nome: string; ativo: boolean | null; quantidade: number; total: string };

let tipos: { rev: string; fun: string; gar: string };
const ids: Record<string, string> = {};

async function os(nome: string, valor: number, tipoOsId: string | null, datas: { entregueEm?: string; faturadaEm?: string }, extra: { reprovado?: number } = {}) {
  const r = await owner.criarOsDe(valor);
  if (extra.reprovado) {
    const item = await owner.adicionarMaoObra(r.osId, extra.reprovado);
    expect((await owner.raw('PATCH', `/api/v1/os/${r.osId}/itens/${item.id}/aprovacao`, { aprovado: false })).statusCode).toBe(200);
  }
  if (tipoOsId) expect((await owner.raw('PUT', `/api/v1/os/${r.osId}`, { tipoOsId })).statusCode).toBe(200);
  await owner.entregar(r.osId);
  const db = await prisma();
  await db.ordemServico.update({
    where: { id: r.osId },
    data: {
      entregueEm: new Date(datas.entregueEm ?? datas.faturadaEm ?? '2026-10-01T12:00:00Z'),
      faturadaEm: datas.faturadaEm ? new Date(datas.faturadaEm) : null,
    },
  });
  ids[nome] = r.osId;
  return r.osId;
}

beforeAll(async () => {
  migrar(T);
  app = (await import('../src/server.js')).app;
  await app.ready();
  const mk = async (nome: string) => (await owner.call('/api/v1/tipos-os', { nome })).id as string;
  tipos = { rev: await mk('Revisão'), fun: await mk('Funilaria'), gar: await mk('Garantia') };
  await os('OS1', 300, tipos.rev, { faturadaEm: '2026-10-15T15:00:00Z' });
  await os('OS2', 200, tipos.rev, { faturadaEm: '2026-11-01T02:30:00Z' });
  await os('OS3', 700, tipos.rev, { faturadaEm: '2026-11-01T03:30:00Z' });
  await os('OS4', 1000, tipos.fun, { faturadaEm: '2026-10-10T15:00:00Z' }, { reprovado: 400 });
  const o5 = await os('OS5', 5000, tipos.fun, { faturadaEm: '2026-10-12T15:00:00Z' });
  await (await prisma()).ordemServico.update({ where: { id: o5 }, data: { status: 'CANCELADA' } });
  await os('OS6', 150, tipos.gar, { entregueEm: '2026-10-20T15:00:00Z' });
  await os('OS7', 80, null, { faturadaEm: '2026-10-02T15:00:00Z' });
  await os('OS8', 20, null, { faturadaEm: '2026-10-31T15:00:00Z' });
  const o9 = await os('OS9', 999, tipos.gar, { faturadaEm: '2026-10-05T15:00:00Z' });
  await (await prisma()).ordemServico.update({ where: { id: o9 }, data: { deletedAt: new Date() } });
  await os('OS10', 60, tipos.fun, { entregueEm: '2026-10-05T15:00:00Z', faturadaEm: '2026-11-10T15:00:00Z' });
  await owner.call(`/api/v1/tipos-os/${tipos.gar}`, { ativo: false }, 'PUT'); // inativo continua nos relatórios
}, 300000);
afterAll(async () => {
  await app?.close();
});

describe('Faturamento por tipo de OS — conta à mão', () => {
  it('out/2026: Revisão 2×500, Funilaria 1×1000, Garantia 1×150 (inativa), Sem tipo 2×100; total 6×1750', async () => {
    const res = await owner.raw('GET', URL_OUT);
    expect(res.statusCode, res.payload).toBe(200);
    const { linhas, totais } = json(res).data as { linhas: Linha[]; totais: { quantidade: number; total: string } };
    const por = (nome: string) => linhas.find((l) => l.nome === nome)!;
    expect(por('Revisão')).toMatchObject({ tipoId: tipos.rev, quantidade: 2, total: '500.00', ativo: true });
    expect(por('Funilaria')).toMatchObject({ tipoId: tipos.fun, quantidade: 1, total: '1000.00' });
    expect(por('Garantia')).toMatchObject({ tipoId: tipos.gar, quantidade: 1, total: '150.00', ativo: false });
    expect(por('Sem tipo')).toMatchObject({ tipoId: null, quantidade: 2, total: '100.00', ativo: null });
    expect(linhas).toHaveLength(4);
    expect(totais).toEqual({ quantidade: 6, total: '1750.00' });
    // ordenado por total (maior primeiro)
    expect(linhas.map((l) => l.nome)).toEqual(['Funilaria', 'Revisão', 'Garantia', 'Sem tipo']);
  });

  it('bate com o relatório financeiro do mesmo período (mesma regra de data, uma consulta só por tipo)', async () => {
    const fin = json(await owner.raw('GET', '/api/v1/relatorios/financeiro?de=2026-10-01T00:00:00.000-03:00&ate=2026-10-31T23:59:59.999-03:00')).data;
    expect(fin.faturamentoTotal).toBe(1750);
    expect(fin.osConcluidas).toBe(6);
  });

  it('novembro: só OS3 (Revisão 700) e OS10 (Funilaria 60); a virada de mês respeita o fuso', async () => {
    const res = await owner.raw('GET', '/api/v1/relatorios/faturamento-por-tipo?de=2026-11-01T00:00:00.000-03:00&ate=2026-11-30T23:59:59.999-03:00');
    const { linhas, totais } = json(res).data as { linhas: Linha[]; totais: { quantidade: number; total: string } };
    expect(linhas.map((l) => [l.nome, l.quantidade, l.total])).toEqual([['Revisão', 1, '700.00'], ['Funilaria', 1, '60.00']]);
    expect(totais).toEqual({ quantidade: 2, total: '760.00' });
  });

  it('período como data (AAAA-MM-DD) segue o dia informado; período vazio devolve lista vazia e total 0,00', async () => {
    const vazio = json(await owner.raw('GET', '/api/v1/relatorios/faturamento-por-tipo?de=2025-01-01&ate=2025-01-31')).data;
    expect(vazio).toEqual({ linhas: [], totais: { quantidade: 0, total: '0.00' } });
    expect((await owner.raw('GET', '/api/v1/relatorios/faturamento-por-tipo')).statusCode).toBe(400);
  });

  it('permissão financeira: gerente lê, recepção 403; a resposta não traz custo nem margem', async () => {
    expect((await manager.raw('GET', URL_OUT)).statusCode).toBe(200);
    expect((await recep.raw('GET', URL_OUT)).statusCode).toBe(403);
    const bruto = (await owner.raw('GET', URL_OUT)).payload;
    for (const proibido of ['custo', 'lucro', 'margem', 'cmv']) expect(bruto.toLowerCase()).not.toContain(proibido);
    expect(Object.keys(json(await owner.raw('GET', URL_OUT)).data.linhas[0]).sort()).toEqual(['ativo', 'nome', 'quantidade', 'tipoId', 'total']);
  });

  it('mudar o tipo da OS reflete na hora (sem cache velho)', async () => {
    const antes = (json(await owner.raw('GET', URL_OUT)).data.linhas as Linha[]).find((l) => l.nome === 'Sem tipo')!;
    expect((await owner.raw('PUT', `/api/v1/os/${ids['OS7']}`, { tipoOsId: tipos.rev })).statusCode).toBe(200);
    const linhas = json(await owner.raw('GET', URL_OUT)).data.linhas as Linha[];
    expect(linhas.find((l) => l.nome === 'Sem tipo')!.total).toBe((Number(antes.total) - 80).toFixed(2));
    expect(linhas.find((l) => l.nome === 'Revisão')!.total).toBe('580.00');
  });
});
