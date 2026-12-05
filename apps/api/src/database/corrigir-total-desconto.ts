import { getPrismaClient } from '../lib/prisma-tenant.js';
import { corrigirTotalDesconto } from '../modules/os/corrigir-total-desconto.js';

// Correção de dados (specs/os-total-desconto): OS cujo `total` ficou desatualizado após alterar o desconto.
// Idempotente — a 2ª execução não altera nada.
//
// Uso: `npm run db:corrigir:total-desconto -w apps/api`
//      (schema do tenant via DATABASE_SCHEMA ou DEV_TENANT_SCHEMA; padrão `oficina_dev`)

async function main() {
  const schema = process.env.DATABASE_SCHEMA ?? process.env.DEV_TENANT_SCHEMA ?? 'oficina_dev';
  const prisma = getPrismaClient(schema);
  const corrigidas = await corrigirTotalDesconto(prisma);
  console.log(`[corrigir-total-desconto] schema=${schema} OS corrigidas=${corrigidas}`);
  await prisma.$disconnect();
}

main().catch((err) => {
  console.error('[corrigir-total-desconto] falhou:', err);
  process.exit(1);
});
