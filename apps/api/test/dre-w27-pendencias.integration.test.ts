import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { FastifyInstance } from 'fastify';

import { makeApi, sufixo } from './helpers/api.js';
import { migrar } from './helpers/tenants.js';

// W2-7 — J1 (definirComissao sem deadlock), J2 (CMV pela data de entrega/faturamento, no DRE legado e no
// relatório financeiro) e cadastros novos (grupo da categoria, alíquotas). "Hoje" = 2026-06-15.

vi.mock('@clerk/backend', () => ({
  async verifyToken(token: string) {
    const [prefixo, role, schema] = String(token).split(':');
    if (prefixo !== 'teste') throw new Error('token inválido (stub de teste)');
    return { sub: `teste-${role}`, role, tenantSchema: schema, tenantId: schema };
  },
}));
process.env.CLERK_JWT_KEY = 'chave-falsa-de-teste';

const RUN = sufixo();
const T1 = `tenant_drep_a_${RUN}`;
const HOJE = '2026-06-15';

let app: FastifyInstance;
const como = (role: string, schema: string) => makeApi(() => app, { authorization: `Bearer teste:${role}:${schema}` });
const owner = como('owner', T1);
const manager = como('manager', T1);
const recep = como('receptionist', T1);
const prisma = async () => (await import('../src/lib/prisma-tenant.js')).getPrismaClient(T1);

beforeAll(async () => {
  vi.setSystemTime(new Date(`${HOJE}T15:00:00.000Z`));
  migrar(T1);
  app = (await import('../src/server.js')).app;
  await app.ready();
}, 240000);
afterAll(async () => {
  await app?.close();
});

describe('J1 — definirComissao concorrente', () => {
  it('marcações opostas e simultâneas: nenhum 5xx e sempre exatamente uma categoria marcada', async () => {
    const db = await prisma();
    const a = await db.categoriaFinanceira.create({ data: { titulo: `Com A ${RUN}`, tipo: 'DESPESA', natureza: 'VARIAVEL', tipoGasto: 'CUSTO' } });
    const b = await db.categoriaFinanceira.create({ data: { titulo: `Com B ${RUN}`, tipo: 'DESPESA', natureza: 'VARIAVEL', tipoGasto: 'CUSTO' } });
    await owner.call(`/api/v1/financeiro/categorias/${a.id}/comissao`, { comissao: true }, 'PUT');
    const status: number[] = [];
    for (let rodada = 0; rodada < 15; rodada += 1) {
      const rs = await Promise.all(
        [a.id, b.id, a.id, b.id, b.id, a.id].map((id) => owner.raw('PUT', `/api/v1/financeiro/categorias/${id}/comissao`, { comissao: true })),
      );
      status.push(...rs.map((r) => r.statusCode));
      const marcadas = await db.categoriaFinanceira.count({ where: { chaveSistema: 'COMISSAO_FUNCIONARIO' } });
      expect(marcadas, `rodada ${rodada}`).toBe(1);
    }
    expect(status.filter((s) => s >= 500), `status: ${status.join(',')}`).toEqual([]);
  }, 120000);
});

describe('J2 — CMV pela data da entrega/faturamento (DRE legado e relatório financeiro)', () => {
  it('peça baixada em abril e OS entregue em maio → CMV em maio, não em abril; cancelada e excluída ficam fora', async () => {
    const db = await prisma();
    const cliente = await db.cliente.create({ data: { nome: 'Cliente J2' } });
    const veiculo = await db.veiculo.create({ data: { clienteId: cliente.id, placa: `J${RUN.slice(0, 6).toUpperCase()}`, marca: 'Fiat', modelo: 'Uno', ano: 2020 } });
    const produto = await db.produto.create({ data: { nome: `Peça J2 ${RUN}`, categoria: 'PECA' } });
    let n = 0;
    const os = (extra: Record<string, unknown>) =>
      db.ordemServico.create({ data: { numero: `J2${RUN}-${(n += 1)}`, clienteId: cliente.id, veiculoId: veiculo.id, kmEntrada: 1, ...extra } as never });
    const mov = (osId: string | null, vendaId: string | null, custo: number, quando: string) =>
      db.movimentacaoEstoque.create({ data: { produtoId: produto.id, tipo: 'SAIDA', quantidade: 1, custo, osId, vendaId, userId: 't', createdAt: new Date(quando) } });

    const entregue = await os({ status: 'ENTREGUE', entregueEm: new Date('2026-05-10T15:00:00Z'), total: 100, totalPecas: 100 });
    await mov(entregue.id, null, 10, '2026-04-20T15:00:00Z'); // baixada em abril
    const cancelada = await os({ status: 'CANCELADA', entregueEm: new Date('2026-05-11T15:00:00Z') });
    await mov(cancelada.id, null, 20, '2026-05-11T15:00:00Z');
    const excluida = await os({ status: 'ENTREGUE', entregueEm: new Date('2026-05-12T15:00:00Z'), deletedAt: new Date('2026-05-13T15:00:00Z') });
    await mov(excluida.id, null, 40, '2026-05-12T15:00:00Z');
    const faturadaEmAbril = await os({ status: 'ENTREGUE', faturadaEm: new Date('2026-04-25T15:00:00Z'), entregueEm: new Date('2026-05-05T15:00:00Z') });
    await mov(faturadaEmAbril.id, null, 80, '2026-05-05T15:00:00Z'); // faturada em abril → CMV de abril
    const venda = await db.venda.create({ data: { numero: `VJ2${RUN}`, situacao: 'FINALIZADA', totalBruto: 50, total: 50, finalizadaEm: new Date('2026-05-20T15:00:00Z') } });
    await mov(null, venda.id, 160, '2026-04-18T15:00:00Z'); // baixada em abril, venda finalizada em maio

    const q = (de: string, ate: string, extra = '') => `de=${de}&ate=${ate}${extra}`;
    const cmv = async (de: string, ate: string) => ({
      dre: (await owner.get(`/api/v1/relatorios/dre?${q(de, ate)}`)).data.custoMercadorias as number,
      fin: (await owner.get(`/api/v1/relatorios/financeiro?${q(de, ate)}`)).data.custoMercadorias as number,
    });
    expect(await cmv('2026-05-01', '2026-05-31')).toEqual({ dre: 10 + 160, fin: 10 });
    expect(await cmv('2026-04-01', '2026-04-30')).toEqual({ dre: 80, fin: 80 });
    // O DRE novo concorda com o legado no mesmo mês.
    const novo = (await owner.get('/api/v1/relatorios/dre?mes=2026-05')).data;
    expect(novo.totais.MV).toBe('170.00');
  });
});

describe('Cadastros do DRE', () => {
  it('grupo do DRE é gravado na criação e editável na categoria (receita e despesa); null limpa', async () => {
    const c = await owner.call('/api/v1/financeiro/categorias', {
      titulo: `Cat grupo ${RUN}`, tipo: 'DESPESA', natureza: 'FIXA', tipoGasto: 'DESPESA', grupoDre: 'FINANCEIRA',
    });
    expect(c.grupoDre).toBe('FINANCEIRA');
    const r = await owner.call('/api/v1/financeiro/categorias', { titulo: `Receita grupo ${RUN}`, tipo: 'RECEITA', grupoDre: 'NAO_OPERACIONAL' });
    expect(r.grupoDre).toBe('NAO_OPERACIONAL');
    const u = await owner.call(`/api/v1/financeiro/categorias/${c.id}`, { grupoDre: 'ADMINISTRATIVA' }, 'PUT');
    expect(u.grupoDre).toBe('ADMINISTRATIVA');
    const lista = (await owner.get('/api/v1/financeiro/categorias')).data as Array<{ id: string; grupoDre: string | null }>;
    expect(lista.find((x) => x.id === c.id)?.grupoDre).toBe('ADMINISTRATIVA');
    const limpa = await owner.call(`/api/v1/financeiro/categorias/${c.id}`, { grupoDre: null }, 'PUT');
    expect(limpa.grupoDre).toBeNull();
    const ruim = await owner.raw('PUT', `/api/v1/financeiro/categorias/${c.id}`, { grupoDre: 'QUALQUER' });
    expect(ruim.statusCode).toBe(400);
  });

  it('alíquotas: dono e gerente gravam (config:indicadores); recepção não; 100 e 3 casas → 400', async () => {
    const ok = await manager.call('/api/v1/configuracoes', { aliquotaServicos: 6.5, aliquotaPecas: 3.75 }, 'PUT');
    expect(Number(ok.aliquotaServicos)).toBe(6.5);
    expect(Number(ok.aliquotaPecas)).toBe(3.75);
    expect((await recep.raw('PUT', '/api/v1/configuracoes', { aliquotaPecas: 5 })).statusCode).toBe(403);
    for (const body of [{ aliquotaServicos: 100 }, { aliquotaPecas: -1 }, { aliquotaPecas: 1.234 }]) {
      expect((await owner.raw('PUT', '/api/v1/configuracoes', body)).statusCode, JSON.stringify(body)).toBe(400);
    }
    const limpa = await owner.call('/api/v1/configuracoes', { aliquotaServicos: null }, 'PUT');
    expect(limpa.aliquotaServicos).toBeNull();
    const lida = (await manager.get('/api/v1/configuracoes')).data;
    expect(Number(lida.aliquotaPecas)).toBe(3.75);
  });
});
