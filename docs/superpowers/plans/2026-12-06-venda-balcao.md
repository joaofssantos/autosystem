# Venda de balcão (W1-11) + E1–E2 — Plano

> Execução: nativa (Teresa Lisbon, modo autônomo). TDD por item.

**Goal:** vender peças no balcão sem OS: rascunho → finalizar (estoque, títulos, comissão) → cancelar.

**Architecture:** novo módulo `apps/api/src/modules/balcao`. As tabelas financeiras compartilhadas passam a aceitar
"OS **ou** venda" (`venda_id` nullable + CHECK). Pagamento/títulos da venda nascem no FINALIZAR, reaproveitando o
mesmo código de criação de pagamento+parcelas da OS (helper extraído, comportamento da OS idêntico).

**Spec:** `.aipe/journeys/j-20261205-w3/orientation.md` (D-W111-1..10, E1–E2).

## Modelo de dados (uma migration aditiva `20261211120000_venda_balcao`)

- `vendas`: id, numero (único, `VD-0001`, sequência `venda_numero`), data_venda (default now), cliente_id?,
  responsavel_id? (usuário), funcionario_id? (gravado no FINALIZAR a partir do responsável), observacoes,
  desconto (fração geral 0–1), total_bruto, total, situacao `SituacaoVenda` (RASCUNHO|FINALIZADA|CANCELADA),
  finalizada_em/por, cancelada_em/por, motivo_cancelamento, created/updated/deleted (auditoria + exclusão lógica).
- `venda_itens`: venda_id, produto_id (obrigatório), descricao, quantidade, preco_unitario (snapshot do PV),
  desconto (fração), total.
- `pagamentos_os`: `ordem_servico_id` → nullable, `+ venda_id`; CHECK `num_nonnulls(ordem_servico_id, venda_id) = 1`.
- `titulos_receber`: idem + `cliente_id` nullable; CHECK dono único e
  CHECK `cliente_id IS NOT NULL OR (venda_id IS NOT NULL AND situacao <> 'ABERTO')` (sem título aberto sem devedor).
- `comissoes`: `ordem_servico_id` → nullable, `+ venda_id`; CHECK dono único.
- `movimentacoes_estoque`: `+ venda_id`; CHECK `NOT (os_id IS NOT NULL AND venda_id IS NOT NULL)` (manual = nenhum).
- Sem backfill: linhas existentes já satisfazem os CHECKs.

## Regras-chave
- Finalizar: `SELECT … FOR UPDATE` na venda primeiro; só RASCUNHO (senão 422) → corrida gera um único conjunto.
- Soma dos pagamentos ≠ total → 422. Sem cliente + parcelas > 1 → 400; sem cliente força baixa imediata.
- Baixas criadas no FINALIZAR recebem `created_at = finalizada_em`; cancelar só é bloqueado (422) por baixa
  posterior (feita pelo fluxo de contas a receber). Cancelar estorna pagamentos/baixas, cancela títulos, devolve
  estoque (ENTRADA com venda_id e custo), apaga comissão.
- Desconto: `limitesEfetivos(db, quem, clienteId | null)`; item = limite de peças; geral = limite geral; teto efetivo.
- Comissão: base = total da venda; PERCENTUAL × percentual, VALOR_FIXO = valor; funcionário do responsável.
- DRE: `brutoVendas` (vendas FINALIZADA por `finalizada_em`) soma na receita; CMV soma saídas com venda_id de venda
  FINALIZADA. OS intocada.

## Consultas a ajustar (varredura D-W111-5)
financeiro.service (DTOs, baixarTitulo trava venda quando não há OS, inadimplentes com cliente nulo, listarTitulos
com `vendaId`), visao.service (descrição sem cliente/OS), relatorios.service (DRE), funcionarios.comissoes (venda),
os.lock (`travarVenda`), estoque.service (vendaId interno), limites.service (cliente nulo), shared DTOs
(`ordemServicoId`/`clienteId` nulos, `vendaId`, `venda`), web: contas a receber, comissões, visão financeira.

## Tasks
1. Migration + Prisma schema + shared (permissões `balcao:read|write|cancelar`, schemas/DTOs). Teste: migração em
   tenant com OS + pagamento existentes; CHECKs recusam linha sem dono.
2. API venda rascunho (CRUD, itens, limites). Testes: criar/editar/excluir rascunho, limites usuário/cliente/dono, 403.
3. Finalizar. Testes: aceite com 2 peças/3 parcelas (estoque+custo, 3 títulos em contas a receber e visão, comissão,
   baixa de 1 título), sem cliente à vista/parcelado 400, soma 422, estoque insuficiente 422, corrida, tenants.
4. Cancelar. Testes: devolve estoque, cancela títulos e comissão; título baixado 422; recepção 403.
5. DRE/CMV com venda finalizada e sem cancelada.
6. E1 (`.max(1e12)` → 400) e E2 (rótulo do filtro).
7. Web: menu Balcão, lista, tela de venda; ajustes em contas a receber/comissões. e2e Playwright do aceite.
8. CI local completo, Playwright completo, um push, PR.

## Review Focus
- Venda sem cliente na lista de contas a receber / visão (nome nulo) — renderiza "Consumidor".
- Comissão de funcionário com OS e venda na mesma lista (`ordemServico` nulo).
- Finalizar venda sem itens / total zero → 422.
- Item com produto removido/inativo → 404/422 ao adicionar.
- Cancelar rascunho via cancelar → 422 (rascunho se exclui).
