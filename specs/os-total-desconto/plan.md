# Plano — total da OS ao atualizar o desconto

1. **RED** — `apps/api/test/os-desconto-total.integration.test.ts` (Fastify real + Postgres/Redis descartáveis
   via `agentop run --rm`): CA1 (total 400 e delta de receita 400 após entrega), CA2, e troca de desconto sem acumular.
   Teste do script em `apps/api/test/corrigir-total-desconto.test.ts`.
2. **GREEN** — `os.service.ts`: `atualizar` passa a rodar em `$transaction`; se `desconto` veio, chama
   `recalcularTotais(id, tx)` (fórmula única) e devolve a OS recarregada.
3. **Correção de dados** — `modules/os/corrigir-total-desconto.ts` (um `UPDATE … WHERE total IS DISTINCT FROM fórmula`,
   idempotente por construção) + CLI `npm run db:corrigir:total-desconto -w apps/api`. Script e não migração:
   o operador decide quando rodar e por schema de tenant (mesmo critério do backfill da Onda 0).
4. **Verificação** — suíte completa da API, typecheck api + web.
