# Spec — Financeiro mínimo (Onda 1: shared + api)

> Jornada j-20261205-b1. Decisões de produto D-FIN-1 (comissão na PRONTA) e D-FIN-2 (escopo v1),
> aprovadas pelo dono em 2026-12-05. Regras de negócio inspiradas no cenário de referência
> (sem copiar textos, telas ou marca de terceiros).

## Problema
O sistema não registra pagamento: "faturamento" = OS entregue. Não existem contas a receber,
inadimplência nem base de caixa. A comissão nasce na entrega (`ENTREGUE`), mas o dono decidiu que ela
nasce quando a OS é finalizada (`PRONTA`). Além disso (QA da j-20261205-q3): `PUT desconto` concorrente com
`POST item` perde valor em `recalcularTotais`, e uma OS entregue ainda aceita mudança de desconto/itens.

## Requisitos

### R1 — Cadastros
- **Contas** (`ContaFinanceira`): nome, tipo `CAIXA | BANCO`, saldo inicial, ativo. Soft delete.
- **Formas de pagamento** (`FormaPagamento`): nome (único entre as ativas), tipo
  (`DINHEIRO | PIX | DEBITO | CREDITO | BOLETO | TRANSFERENCIA | OUTRO`), conta destino (opcional),
  tarifa (fração 0–1, ex.: 0.035 = 3,5%), nº máx. de parcelas (1–48), dias até o 1º vencimento,
  intervalo entre parcelas (dias), `baixaAutomatica` (já nasce paga — PIX/dinheiro/débito). Soft delete.
  `baixaAutomatica = true` exige `maxParcelas = 1`.

### R2 — Pagamentos da OS → títulos a receber
- `POST /os/:id/pagamentos` lança um pagamento: forma, valor, nº de parcelas, data "efetuado em"
  (padrão hoje), conta (padrão a conta da forma), observações.
- Gera N títulos (`TituloReceber`): valor dividido igualmente, **centavo do arredondamento na 1ª parcela**;
  vencimento da parcela *i* = efetuadoEm + `diasPrimeiroVencimento` + (i−1) × `intervaloDias`
  (crédito padrão: 30/30 → +30/+60/+90).
- Forma com `baixaAutomatica`: o título nasce pago na data efetuadoEm (com registro de baixa).
- Tarifa: `tarifaValor = valor × tarifa` (2 casas) gravada no pagamento como informação; os títulos
  são do valor bruto devido pelo cliente.
- Soma dos pagamentos ativos não pode passar do total da OS: excedente → **422**, salvo
  `confirmarExcedente: true` explícito.
- Não aceita pagamento em OS `CANCELADA` ou com total ≤ 0 (422). Parcelas > máximo da forma → 422.
  Forma/conta inativa ou removida → 422.
- **Faturada** (derivado): soma dos pagamentos ativos ≥ total da OS.
- `POST /os/:id/pagamentos/:pagamentoId/estornar`: pagamento → `ESTORNADO`, seus títulos → `CANCELADO`,
  suas baixas → estornadas. O saldo da OS volta.

### R3 — Baixa de títulos
- `POST /financeiro/titulos/:id/baixas` com valor (padrão = valor em aberto) e data de pagamento
  (padrão hoje). Baixa parcial ou total; valor > em aberto → 422; título pago/cancelado → 422.
- Status do título (derivado): `PAGO` | `CANCELADO` | `ATRASADO` (aberto e vencimento < hoje) | `A_VENCER`.
- `GET /financeiro/titulos` com filtros `status`, `clienteId`, `ordemServicoId`, período de vencimento
  (`de`, `ate`), paginação e resumo (a vencer / atrasado / pago em R$).

### R4 — Inadimplência
- `GET /financeiro/inadimplentes`: clientes com ao menos um título atrasado, valor em atraso,
  nº de títulos, vencimento mais antigo, limite e se estão bloqueados.
- Cliente ganha `bloqueioInadimplencia` (bool, padrão false) e `limiteInadimplencia` (R$, padrão 0).
- `POST /os` para cliente com bloqueio ligado e valor em atraso **acima** do limite → 422 com mensagem
  clara (valor em atraso e limite).

### R5 — Comissão na PRONTA (D-FIN-1)
- Transição para `PRONTA` (re)calcula as comissões da OS: apaga as existentes e cria uma por item de
  mão de obra com funcionário, base = total do item (desconto geral da OS não reduz). Idempotente.
- `ENTREGUE` não gera nem duplica comissão.
- `CANCELADA` remove as comissões. Nova transição `PRONTA → EM_EXECUCAO` (reabrir) remove as comissões
  e limpa `concluidoEm`.

### R6 — Integridade do total (achados do QA j-20261205-q3)
- Toda mutação que afeta o total (desconto da OS, adicionar/editar/remover item, remover grupo) trava a
  linha da OS com `SELECT … FOR UPDATE` como primeira instrução da transação; `recalcularTotais` também
  trava no início. PUT desconto concorrente com POST item termina com o total correto.
- Mudança de `desconto` ou de itens em OS `ENTREGUE` ou com pagamento ativo → **422** com mensagem clara.

### R7 — Relatório financeiro
- `GET /relatorios/financeiro` ganha `recebidoNoPeriodo` (regime de caixa: soma das baixas não estornadas
  com data de pagamento no período). Os campos existentes não mudam.
- Pagamento, baixa e estorno invalidam o cache de relatórios do tenant.

### R8 — Permissões e seed
- Novas permissões: `financeiro:read` (owner, manager, receptionist), `financeiro:write` (owner, manager,
  receptionist), `financeiro:estornar` (owner, manager), `financeiro:config` (owner, manager).
- Seed (dev e defaults do tenant), idempotente: contas "Caixa" e "Conta Corrente"; formas Dinheiro, PIX,
  Débito (baixa automática, 1×), Crédito (30/30 dias, até 12×), Boleto (30/30 dias, até 6×),
  Transferência (baixa automática, 1×).

## Critérios de aceite (testes de integração)
1. OS de R$ 900 paga em 3× no crédito → 3 títulos de 300 com vencimentos +30/+60/+90; baixar o 1º deixa
   R$ 600 em aberto.
2. R$ 100 em 3× → 33,34 + 33,33 + 33,33.
3. PIX à vista → título já pago na data; OS fica faturada.
4. Título vencido não pago → `ATRASADO`, cliente em inadimplentes; com bloqueio ligado e atraso acima do
   limite, criar OS → 422.
5. Mão de obra R$ 500 + 10% de desconto na OS: PRONTA gera comissão sobre 500; ENTREGUE não duplica;
   cancelar remove.
6. Pagamento acima do saldo → 422; estorno devolve o saldo.
6b. PUT desconto concorrente com POST item (Promise.all) → total correto; PUT desconto em OS ENTREGUE → 422.
7. Suíte Vitest verde; typecheck api + web + shared limpo.

## Assunções
- **A1** Base da comissão = `OsItem.total` (preço × qtd × (1 − desconto do item)); o desconto geral da OS
  não reduz (D-FIN-1). Desconto dado na própria linha continua reduzindo, como hoje.
- **A2** Como não existia transição para fora de `PRONTA` (exceto ENTREGUE/CANCELADA), foi criada
  `PRONTA → EM_EXECUCAO` para permitir "voltar de PRONTA" com remoção da comissão.
- **A3** Rede de segurança para OS legadas: se uma OS chega a `ENTREGUE` **sem nenhuma** comissão
  (ex.: ficou PRONTA antes do deploy), as comissões são geradas uma única vez na entrega. Se já existem,
  nada é feito (não duplica).
- **A4** Cancelar OS com pagamento ativo → 422 (estorne antes). Remover OS com pagamento ativo → 422.
- **A5** Sobrepagamento só passa com `confirmarExcedente: true` no corpo.
- **A6** "Hoje" e as datas (vencimento, efetuadoEm, data de pagamento) são datas de calendário (`date`,
  sem hora) no fuso `America/Sao_Paulo`. Atrasado = vencimento < hoje.
- **A7** Tarifa é só informativa nesta onda (não gera despesa nem reduz o título).
- **A8** Bloqueio usa "acima do limite" (estritamente maior). Limite 0 com bloqueio ligado bloqueia
  qualquer atraso.
- **A9** Edição do vencimento de título, estorno de baixa individual, juros/multa, contas a pagar,
  fluxo de caixa e envio de cobrança ficam fora (próximas ondas).
- **A10** Valores monetários das rotas novas saem como string decimal (`"300.00"`), como os demais
  `Decimal` da API; entradas são `number` com no máximo 2 casas.
- **A11** As formas/contas padrão também entram no seed de defaults do tenant (`seed.ts`), além do seed dev,
  para um tenant novo conseguir lançar pagamento.

## Rodada 2 (QA do PR #5)
- **R2-1** Baixa de título trava OS → título (mesma ordem do estorno) e relê o título depois das travas:
  baixa concorrente com estorno nunca deixa baixa ativa em título cancelado.
- **R2-2** Item adicionado/editado/removido com a OS em `PRONTA` (sem pagamento) regera as comissões da OS
  na mesma transação (mesma rotina da transição para PRONTA). A comissão do item sai antes do item (FK).
- **R2-3** Parcelas maiores que o nº de centavos do valor → 422 (cada parcela ≥ R$ 0,01).
- **A12** `recebidoNoPeriodo` compara datas de calendário em America/Sao_Paulo: `de`/`ate` só com data valem
  como o dia informado; instantes com hora (agora aceitos com fuso, ex. `T23:59:59-03:00`) viram o dia
  correspondente em São Paulo. O instante exato `AAAA-MM-DDT00:00:00.000Z` (de) / `T23:59:59.999Z` (ate)
  é tratado como "só data", porque é a forma que o schema dá a uma data pura.

## Fora de escopo
Contas a pagar, abertura/fechamento de caixa, DRE completo, conciliação, boleto/gateway, fiscal, envio real
de cobrança, limites de desconto, UI (Onda 2).
