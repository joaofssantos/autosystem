# Plano — Financeiro web

1. `lib/` — `money.ts` (formatação/parse sem float), `errors.ts` (mensagem do servidor), `permissions.ts` (papel + `useCan`).
2. `services/financeiro.service.ts` + `hooks/useFinanceiro.ts` (React Query; toda mutação invalida `['financeiro']`).
3. Componentes compartilhados: `StatusTituloChip`, `BaixarTituloDialog`.
4. OS: `OsPagamentosTab` (+ `LancarPagamentoDialog`, `EstornarPagamentoDialog`) em abas "Itens | Pagamentos" no `OsDetalhePage`.
5. `ContasReceberPage` + rota e item de menu; `CrmInadimplentesPage` + botão no hub do CRM.
6. `FinanceiroConfigPanel` como aba de Configurações.
7. Cliente: campos de bloqueio no form (reset do form movido para `useEffect`: o reset no render entrava em loop com `watch`) e chip no detalhe;
   `OsNovaPage` passa a exibir a mensagem do servidor.
8. e2e `12-financeiro.spec.ts` (dados de partida via API, Financeiro todo pela UI): 2 fluxos de aceite + excedente/estorno + CRUD de config + permissões.
