# Spec — Financeiro mínimo, Onda 2 (web)

> Jornada j-20261205-vo. Só `apps/web`; o contrato (`packages/shared/src/schemas/financeiro.schema.ts`) e a API da Onda 1
> (`specs/financeiro-minimo/spec.md`) não mudam.

## Telas
1. **OS → aba "Pagamentos"** (`/os/:id`): resumo (total, lançado, saldo a lançar, recebido, em aberto, atrasado, "Faturada"),
   botão "Lançar pagamento" (forma, valor, parcelas ≤ máx. da forma, data, conta, observações), tabela de títulos com "Baixar",
   tabela de pagamentos com "Estornar" (motivo opcional).
2. **Contas a receber** (`/financeiro/contas-receber`, item no menu): totais (a vencer / atrasado / pago) vindos do servidor,
   filtros status, vencimento de/até e cliente, paginação, "Baixar" (total ou parcial), links para OS e cliente.
3. **Configurações → Financeiro**: CRUD de formas de pagamento (tarifa em %, parcelas, dias, baixa automática) e de contas.
4. **CRM → Inadimplentes** (`/crm/inadimplentes`): valor em atraso, nº de títulos, vencimento mais antigo, limite, bloqueio, link para o cliente.
5. **Cliente (form/detalhe)**: `bloqueioInadimplencia` + `limiteInadimplencia`.
6. **Nova OS**: mostra a mensagem 422 do servidor (bloqueio por inadimplência).

## Regras de UI
- Dinheiro chega como string decimal: só formatamos (`Intl pt-BR BRL`); totais exibidos são os do servidor, sem soma em float.
  Entradas do usuário aceitam `300,00`/`300.00` (até 2 casas) e vão como `number` (contrato).
- Erros do servidor (`{error:{message}}`) aparecem como vieram. Sobrepagamento (422 "passa do saldo") oferece
  "Confirmar excedente e lançar", que reenvia com `confirmarExcedente: true`.
- Permissões (`@oficina/shared`): `financeiro:read` (aba, menu, tela, tab de config, inadimplentes), `financeiro:write` (lançar, baixar),
  `financeiro:estornar` (estornar), `financeiro:config` (CRUD de formas/contas). O servidor continua sendo a autoridade (403).
  O papel vem de `dev-token` (owner) ou do claim `role` do token Clerk; `localStorage['dev-role']` simula outro papel só em DEV.

## Aceite
- OS de R$ 900 → 3× no crédito → 3 títulos na aba e em Contas a receber; baixar o 1º → em aberto R$ 600.
- Cliente com bloqueio e atraso acima do limite → Inadimplentes mostra o cliente e a nova OS é recusada com a mensagem.
- e2e Playwright `apps/web/e2e/12-financeiro.spec.ts` verde; typecheck e build do web limpos; e2e existentes sem regressão nova.

## Fora de escopo
Backend/contrato, contas a pagar, caixa, DRE, gráficos, envio de cobrança.
