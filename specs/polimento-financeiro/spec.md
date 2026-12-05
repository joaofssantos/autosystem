# Polimento pós-Financeiro (Onda 1)

Jornada j-20261205-4s. Achados Minor do QA (j-20261205-b1/vo) + e2e vermelhos no main.

## Itens e critérios
1. **Sobrepagamento amigável** — a UI não exibe `confirmarExcedente`; orienta a usar "Confirmar excedente e lançar". A API só troca o texto da mensagem 422 (contrato inalterado).
2. **Acordeão Financeiro do cliente** — controlado (`expanded`); abre ao carregar cliente com `bloqueioInadimplencia`; sem warning do MUI.
3. **Saldo 0 no Lançar pagamento** — campo Valor abre vazio, sem erro vermelho.
4. **OsNovaPage** — `mutateAsync` em try/catch; o 422 aparece só no Alert `os-criar-erro`.
5. **e2e** — 06-os: número da OS aceita o formato do seed (`OS-DEV003`); 09: seed-dev passa a criar 2 fornecedores (o teste do ConfirmDialog depende de linhas); 09 "erro API" estabilizado.
6. **Screenshots** — specs gravam em `test-results/shots` (ignorado; override `E2E_SHOTS_DIR`), sem reescrever `e2e/screenshots`.

## Aceite
Playwright completo verde 2× seguidas; typecheck/build web limpos; vitest da API verde.
