# Plano — Financeiro mínimo (Onda 1)

## Modelo (migração aditiva `20261205120000_financeiro_minimo`)
- Enums: `TipoContaFinanceira`, `TipoFormaPagamento`, `StatusPagamento (ATIVO, ESTORNADO)`,
  `SituacaoTitulo (ABERTO, PAGO, CANCELADO)`.
- `contas_financeiras`, `formas_pagamento`, `pagamentos_os`, `titulos_receber`, `baixas_titulo`.
- `clientes`: `bloqueio_inadimplencia boolean default false`, `limite_inadimplencia decimal default 0`.
- Só `CREATE TYPE`, `CREATE TABLE`, `CREATE INDEX`, `ADD COLUMN` com default e FKs novas. Nada é removido.
- `situacao` é persistida (ABERTO/PAGO/CANCELADO); `ATRASADO`/`A_VENCER` são derivados de `vencimento`.

## Contrato (`packages/shared`)
- `schemas/financeiro.schema.ts`: Zod de conta, forma, lançar pagamento, estornar, baixar, listar títulos,
  inadimplentes; enums e tipos de resposta (`TituloReceberDTO`, `ResumoPagamentosOs`, `InadimplenteDTO`).
- `ClienteSchema` + `bloqueioInadimplencia`, `limiteInadimplencia` (opcionais).
- `permissions.ts` + `financeiro:read|write|estornar|config`.

## API (`apps/api/src/modules/financeiro`)
- `financeiro.money.ts`: `dividirEmParcelas` (centavos inteiros, resto na 1ª), datas (`hojeSP`, `addDias`).
- `financeiro.service.ts`: CRUD contas/formas; `lancarPagamento`, `estornarPagamento`, `resumoOs`;
  `baixarTitulo`; `listarTitulos`; `inadimplentes`; `valorAtrasadoCliente`.
- `financeiro.routes.ts`: `/financeiro/*` e `/os/:id/pagamentos*`. Invalida cache de relatórios.
- `os.service.ts`: `travarOs(tx,id)` (`SELECT … FOR UPDATE`) no começo das transações que mexem no total
  e em `recalcularTotais`; guarda 422 (ENTREGUE ou pagamento ativo); comissões movidas para PRONTA;
  remoção em CANCELADA/reabertura; rede de segurança na ENTREGUE; bloqueio de inadimplente no `criar`.
- `relatorios.service.ts`: `recebidoNoPeriodo` (CTE extra; consulta existente intacta).
- Seeds: `financeiro.seed.ts` (idempotente por nome) chamado em `seed-dev.ts` e `seed.ts`.

## Testes (TDD)
1. **RED**: `test/financeiro.integration.test.ts` (CA1–CA4, CA6, recebido no período) e
   `test/os-comissao-pronta.integration.test.ts` (CA5) e `test/os-concorrencia-bloqueio.integration.test.ts`
   (CA6b) — Fastify real (`app.inject`) contra Postgres/Redis descartáveis via `agentop run --rm`.
2. **GREEN**: schema + migração → shared → service/rotas → OS → relatórios → seed.
3. **Verificação**: suíte completa, typecheck shared/api/web, API real com `dev-token` + `curl`.
