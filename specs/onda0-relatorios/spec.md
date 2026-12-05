# Onda 0 — Relatórios financeiros: CMV e descontos

Jornada: `j-20261204-1o` · Origem: gap analysis Onmotor × autosystem (seção QA), dois bugs confirmados.

## Problema

1. **CMV sempre zero.** Ao entregar uma OS (`OsService.transitarStatus` → `ENTREGUE`), a baixa de
   estoque de cada peça é criada **sem `custo`**. A DRE calcula o custo das mercadorias vendidas como
   `SUM(custo * quantidade)` das saídas com `os_id`; com `custo` nulo o resultado vira 0 e o lucro bruto
   / margem ficam inflados. O relatório financeiro nem expõe o CMV.
2. **Descontos somados como dinheiro.** `OrdemServico.desconto` é uma **fração 0–1** (ex.: `0.1` = 10%),
   aplicada sobre `totalPecas + totalMaoObra` (`OsService.recalcularTotais`). Os relatórios financeiro e
   DRE faziam `SUM(desconto)`, então uma OS de R$ 1.000 com 10% aparecia como "R$ 0,10" de desconto.

## Requisitos

- **R1** — Na entrega da OS, cada saída de estoque gerada para item `PECA` (não fornecido pelo cliente)
  grava em `movimentacoes_estoque.custo` o custo unitário vigente do produto (`produtos.preco_compra`)
  no momento da baixa.
- **R2** — O relatório financeiro (`GET /relatorios/financeiro`) passa a expor `custoMercadorias` (CMV do
  período = `SUM(custo × quantidade)` das saídas geradas por OS no período), com a mesma regra da DRE.
  Campo **aditivo**: nenhum campo existente muda de nome/tipo.
- **R3** — Todo relatório que totaliza desconto (financeiro `descontos`, DRE `descontosConcedidos`) soma
  o desconto em **R$**: `desconto × (total_pecas + total_mao_obra)` por OS — a mesma base usada em
  `OsService.recalcularTotais`. O campo `OrdemServico.desconto` continua sendo fração (sem mudança de
  schema, API de OS ou UI).
- **R4** — Backfill idempotente para dados históricos: saídas com `os_id` e `custo IS NULL` recebem o
  `preco_compra` **atual** do produto. Linhas com `custo` preenchido nunca são tocadas; saídas manuais
  (sem `os_id`) não são tocadas. É uma **aproximação** (custo de hoje, não o da data da baixa).
- **R5** — Nenhuma mudança destrutiva de schema Prisma (esta entrega não altera o schema).

## Critérios de aceite

- **CA1** — Entregar uma OS com 2 peças de custo conhecido faz o CMV do período no relatório financeiro
  e na DRE igual a `Σ custo × quantidade` (não 0) — teste de integração.
- **CA2** — OS de R$ 1.000 com desconto de 10% faz o total de descontos do financeiro e da DRE subir
  R$ 100 (não 0,1) — teste de integração.
- **CA3** — Rodar o backfill duas vezes dá o mesmo resultado; movimentações que já tinham custo ficam
  intactas — teste.
- **CA4** — Suíte Vitest da API verde; sem regressão nos e2e que tocam relatórios.

## Fora de escopo

- Custo médio ponderado / PEPS (o custo usado é o `preco_compra` vigente).
- `PUT /os/:id` com `desconto` não recalcula `total` da OS (bug pré-existente, registrado no PR; o
  relatório não depende disso porque usa a base `total_pecas + total_mao_obra`).
- Descontos por item (`os_itens.desconto`) — já estão embutidos no `total` de cada item.
