import { getPrismaClient } from '../lib/prisma-tenant.js';
import { backfillCustoSaidasOs } from '../modules/estoque/backfill-custo-saidas-os.js';

// Onda 0 — backfill do custo das saídas de estoque geradas por OS (ver
// src/modules/estoque/backfill-custo-saidas-os.ts e specs/onda0-relatorios/plan.md).
//
// Aproximação: usa o preco_compra ATUAL do produto. Idempotente: pode rodar quantas vezes quiser;
// só preenche `custo` nulo e nunca altera movimentações que já têm custo.
//
// Uso: `npm run db:backfill:custo-saidas-os -w apps/api`
//      (schema do tenant via DATABASE_SCHEMA ou DEV_TENANT_SCHEMA; padrão `oficina_dev`. Sem fallback:
//       para o `public` do dev local use DEV_TENANT_SCHEMA=public — mesmo critério do seed-dev).

async function main() {
  const schema = process.env.DATABASE_SCHEMA ?? process.env.DEV_TENANT_SCHEMA ?? 'oficina_dev';
  const prisma = getPrismaClient(schema);
  const atualizadas = await backfillCustoSaidasOs(prisma);
  console.log(`[backfill-custo-saidas-os] schema=${schema} movimentações atualizadas=${atualizadas}`);
  await prisma.$disconnect();
}

main().catch((err) => {
  console.error('[backfill-custo-saidas-os] falhou:', err);
  process.exit(1);
});
