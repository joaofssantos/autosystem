# Plano — Onda 0 relatórios (CMV + descontos)

Rota SDD: spec-kit (tamanho médio). Método: TDD (RED → GREEN) com Vitest de integração em
`apps/api/test/` (Fastify real via `app.inject` + Postgres).

## Passos

1. **RED** — `apps/api/test/relatorios-cmv-descontos.integration.test.ts`:
   - CA1: cria 2 produtos com `precoCompra` conhecido, dá entrada de estoque, cria OS com as 2 peças,
     leva até `ENTREGUE`; compara `custoMercadorias` do financeiro e da DRE antes/depois (delta) com
     `Σ custo × qtd`. Usa janelas de data distintas por consulta para não bater no cache Redis (5 min).
   - CA2: OS com peças somando R$ 1.000, `PUT /os/:id { desconto: 0.1 }`, entrega; delta de
     `descontos` (financeiro) e `descontosConcedidos` (DRE) = 100.
   - CA3: insere saídas com `os_id` e `custo` nulo, uma com custo já preenchido e uma saída manual sem
     `os_id`; roda o backfill, altera `precoCompra`, roda de novo; verifica valores estáveis.
2. **GREEN**
   - `os.service.ts` (entrega): busca `precoCompra` dos produtos das peças dentro da transação e passa
     `custo` para `EstoqueService.registrarMovimentacao`.
   - `relatorios.service.ts`: `SUM(desconto * (total_pecas + total_mao_obra))` no financeiro e na DRE;
     financeiro ganha CTE `custo_pecas` (mesma da DRE) e o campo `custoMercadorias`.
   - Backfill: `apps/api/src/modules/estoque/backfill-custo-saidas-os.ts` (função, um único
     `UPDATE … FROM produtos WHERE custo IS NULL AND tipo='SAIDA' AND os_id IS NOT NULL`, idempotente
     por construção) + CLI `apps/api/src/database/backfill-custo-saidas-os.ts`
     (`npm run db:backfill:custo-saidas-os -w apps/api`).
   - Consumidores do campo novo: tipo `RelatorioFinanceiro` em `apps/web/src/services/relatorios.service.ts`
     (campo opcional) e colunas do export CSV/XLSX (`exportar-relatorio.job.ts`).
3. **Verificação** — suíte completa da API em Postgres/Redis descartáveis (`agentop run --rm`),
   typecheck api/web, e exercício real dos endpoints `/relatorios/financeiro` e `/relatorios/dre`.

## Decisão: script em vez de migração para o backfill

O backfill é uma correção de **dados** aproximada (custo atual, não histórico). Como script explícito:
o operador decide quando rodar, pode rodar por schema de tenant (`DATABASE_SCHEMA`), e reexecutar é
seguro. Uma migração Prisma rodaria implicitamente em todo deploy e só no schema padrão.
