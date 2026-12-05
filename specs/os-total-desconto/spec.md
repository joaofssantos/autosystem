# Spec — total da OS ao atualizar o desconto

## Problema
`OsService.atualizar` grava o novo `desconto` (fração 0–1) mas não recalcula `total`; o recálculo só
ocorre em `recalcularTotais` (quando itens mudam). Resultado: OS de R$ 500 com 20% via `PUT /os/:id`
continua com `total = 500` e a receita dos relatórios (soma de `total`) fica inflada.

## Requisitos
- R1: `PUT /os/:id` com `desconto` recalcula `total = (totalPecas + totalMaoObra) × (1 − desconto)`,
  reaproveitando `recalcularTotais` (sem duplicar a fórmula), na mesma transação do update.
- R2: `PUT` sem `desconto` não altera `total`.
- R3: correção de dados idempotente para OS com `total` divergente da fórmula.

## Critérios de aceite
- CA1: OS com itens somando R$ 500, `PUT { desconto: 0.2 }` → `total = 400` e a receita do relatório financeiro mostra 400.
- CA2: `PUT` sem `desconto` mantém `total`.
- CA3: o script de correção ajusta divergências e a 2ª execução altera 0 linhas.

## Fora de escopo
Tipo/significado de `desconto`, UI, limites de desconto, bloqueio de edição de OS faturada.
