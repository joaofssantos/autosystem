import { describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import { Prisma } from '@prisma/client';
import { getPrismaClient } from '../src/lib/prisma-tenant.js';
import { backfillCustoSaidasOs } from '../src/modules/estoque/backfill-custo-saidas-os.js';

// Onda 0 — CA3 (specs/onda0-relatorios/spec.md, R4): o backfill preenche `custo` NULO das saídas de
// estoque geradas por OS com o preco_compra ATUAL do produto, é idempotente e nunca toca linhas que
// já têm custo (nem saídas manuais, sem os_id).

const prisma = getPrismaClient(process.env.DEV_TENANT_SCHEMA ?? 'oficina_dev');

describe('Onda 0 — backfill de custo das saídas de estoque por OS (CA3)', () => {
  it('preenche só custo nulo de saídas com os_id, e rodar 2× dá o mesmo resultado', async () => {
    const produto = await prisma.produto.create({
      data: { nome: `Peça backfill ${randomUUID().slice(0, 8)}`, categoria: 'PECA', precoCompra: 33.3, precoVenda: 70 },
    });
    const base = { produtoId: produto.id, quantidade: new Prisma.Decimal(2), userId: 'test-backfill' };

    const semCusto = await prisma.movimentacaoEstoque.create({
      data: { ...base, tipo: 'SAIDA', osId: randomUUID(), motivo: 'OS legada sem custo' },
    });
    const comCusto = await prisma.movimentacaoEstoque.create({
      data: { ...base, tipo: 'SAIDA', osId: randomUUID(), custo: new Prisma.Decimal(10), motivo: 'OS com custo' },
    });
    const manual = await prisma.movimentacaoEstoque.create({
      data: { ...base, tipo: 'SAIDA', motivo: 'Saída manual sem OS' },
    });
    const entrada = await prisma.movimentacaoEstoque.create({
      data: { ...base, tipo: 'ENTRADA', osId: randomUUID(), motivo: 'Entrada sem custo' },
    });

    const ler = async () =>
      Object.fromEntries(
        await Promise.all(
          [semCusto, comCusto, manual, entrada].map(async (m) => {
            const row = await prisma.movimentacaoEstoque.findUniqueOrThrow({ where: { id: m.id } });
            return [m.id, row.custo === null ? null : row.custo.toNumber()] as const;
          }),
        ),
      );

    const primeira = await backfillCustoSaidasOs(prisma);
    expect(primeira).toBeGreaterThanOrEqual(1);
    const aposPrimeira = await ler();
    expect(aposPrimeira[semCusto.id]).toBeCloseTo(33.3, 6);
    expect(aposPrimeira[comCusto.id]).toBe(10);
    expect(aposPrimeira[manual.id]).toBeNull();
    expect(aposPrimeira[entrada.id]).toBeNull();

    // Mesmo que o custo do produto mude depois, a segunda execução não reescreve nada.
    await prisma.produto.update({ where: { id: produto.id }, data: { precoCompra: 99 } });
    const segunda = await backfillCustoSaidasOs(prisma);
    expect(segunda).toBe(0);
    expect(await ler()).toEqual(aposPrimeira);
  });
});
