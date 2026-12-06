import { beforeAll, describe, expect, it } from 'vitest';

import { sufixo } from './helpers/api.js';
import { migrar } from './helpers/tenants.js';

// W2-6/K1: o seed de tenant novo também marca "Fornecedor" (FORNECEDOR_PECAS) e "Impostos" (IMPOSTOS).
// W2-9 rodada 3 — re-rodar o seed financeiro é seguro: só marca a categoria "de comissões" ao criar as categorias
// de um tenant NOVO; em tenant existente nunca cria nem altera a marcação (escolha do dono).

const RUN = sufixo();
const T_NOVO = `tenant_seedr_n_${RUN}`;
const T_A = `tenant_seedr_a_${RUN}`;
const T_B = `tenant_seedr_b_${RUN}`;
const T_EXC = `tenant_seedr_e_${RUN}`;
const db = async (t: string) => (await import('../src/lib/prisma-tenant.js')).getPrismaClient(t);
const seed = async (t: string) => (await import('../src/modules/financeiro/financeiro.seed.js')).seedFinanceiroPadrao(await db(t), 'teste');
const PADRAO = ['Comissão funcionário', 'Fornecedor', 'Impostos'];
const marcadas = async (t: string) => (await db(t)).categoriaFinanceira.findMany({ where: { chaveSistema: { not: null } }, select: { titulo: true }, orderBy: { titulo: 'asc' } });

beforeAll(() => {
  for (const t of [T_NOVO, T_A, T_B, T_EXC]) migrar(t);
}, 180000);
describe('seed financeiro — marcação de comissões', () => {
  it('tenant novo: cria as categorias e marca "Comissão funcionário"; re-rodar não muda nada', async () => {
    await seed(T_NOVO);
    expect((await marcadas(T_NOVO)).map((c) => c.titulo)).toEqual(PADRAO);
    await seed(T_NOVO);
    expect((await marcadas(T_NOVO)).map((c) => c.titulo)).toEqual(PADRAO);
  });

  it('A: dono renomeia a categoria marcada → re-rodar o seed não quebra nem cria outra marcada', async () => {
    await seed(T_A);
    const p = await db(T_A);
    const m = await p.categoriaFinanceira.findFirstOrThrow({ where: { chaveSistema: 'COMISSAO_FUNCIONARIO' } });
    await p.categoriaFinanceira.update({ where: { id: m.id }, data: { titulo: 'Repasse da equipe' } });
    await expect(seed(T_A)).resolves.toBeDefined();
    expect((await marcadas(T_A)).map((c) => c.titulo)).toEqual(['Fornecedor', 'Impostos', 'Repasse da equipe']);
  });

  it('B: dono desmarca tudo → re-rodar o seed não remarca', async () => {
    await seed(T_B);
    const p = await db(T_B);
    await p.categoriaFinanceira.updateMany({ data: { chaveSistema: null } });
    await seed(T_B);
    expect(await marcadas(T_B)).toEqual([]);
  });

  it('tenant só com categoria excluída não é "novo": o seed não cria marcação', async () => {
    const p = await db(T_EXC);
    await p.categoriaFinanceira.create({ data: { titulo: 'Antiga', tipo: 'DESPESA', deletedAt: new Date() } });
    await seed(T_EXC);
    expect(await marcadas(T_EXC)).toEqual([]);
  });
});
