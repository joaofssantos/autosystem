
---

# MOD-13 — Financeiro

> **Status:** TBD — implementar após MOD-12 e estabilização da OS
> **Dependências:** MOD-05, MOD-12
> **Bloqueado por:** Definição do escopo financeiro completo

---

## spec.md — Escopo planejado

### Contas a Receber
- Geradas automaticamente ao entregar uma OS (status: ABERTA)
- Baixa manual ao registrar pagamento (dinheiro, cartão, PIX, boleto)
- Parcelamento: OS pode gerar múltiplas parcelas
- Vencimento padrão: configurável (ex: à vista, 30 dias)
- Integração futura: gateway de pagamento para link de cobrança

### Contas a Pagar
- Cadastro manual (aluguel, luz, fornecedores)
- Vinculação opcional a PedidoCompra (MOD-03)
- Vencimento e categoria (fixo/variável)

### Fluxo de Caixa
- Entradas: recebimentos de OS, outras receitas
- Saídas: pagamentos de contas, comissões pagas
- Visão diária/semanal/mensal
- Projeção baseada em contas a vencer

### Conciliação Bancária
- Import de extrato bancário (OFX ou CSV do banco)
- Match automático entre lançamentos e pagamentos registrados
- Lançamentos não conciliados para revisão manual
- Suporte inicial: Bradesco, Itaú, Santander, Nubank (formatos OFX)

### DRE Completo
- Receita bruta (OS entregues)
- Deduções (descontos, cancelamentos)
- CMV (Custo das Mercadorias Vendidas — peças)
- Lucro bruto
- Despesas operacionais (contas a pagar)
- Comissões pagas
- Resultado líquido

### Modelo de dados (planejado)

```prisma
model ContaReceber {
  id             String    @id @default(uuid())
  ordemServicoId String?   @map("ordem_servico_id")
  clienteId      String    @map("cliente_id")
  descricao      String
  valor          Decimal
  vencimento     DateTime
  status         StatusConta @default(ABERTA)
  formaPagamento String?   @map("forma_pagamento")
  pago           Decimal   @default(0)
  pagoEm         DateTime? @map("pago_em")
  parcela        Int       @default(1)
  totalParcelas  Int       @default(1) @map("total_parcelas")
  createdAt      DateTime  @default(now()) @map("created_at")

  ordemServico   OrdemServico? @relation(fields: [ordemServicoId], references: [id])
  cliente        Cliente       @relation(fields: [clienteId], references: [id])
}

model ContaPagar {
  id          String    @id @default(uuid())
  descricao   String
  categoria   String
  valor       Decimal
  vencimento  DateTime
  status      StatusConta @default(ABERTA)
  fornecedorId String?  @map("fornecedor_id")
  pedidoId    String?   @map("pedido_id")
  pagoEm      DateTime? @map("pago_em")
  createdAt   DateTime  @default(now()) @map("created_at")
  createdBy   String    @map("created_by")
}

model LancamentoBancario {
  id            String    @id @default(uuid())
  data          DateTime
  descricao     String
  valor         Decimal
  tipo          String    // 'credito' | 'debito'
  conciliado    Boolean   @default(false)
  contaReceberId String?  @map("conta_receber_id")
  contaPagarId  String?   @map("conta_pagar_id")
  createdAt     DateTime  @default(now()) @map("created_at")
}

enum StatusConta { ABERTA PAGO PARCIAL VENCIDO CANCELADO }
```

### Rotas planejadas

```
GET  /api/v1/financeiro/contas-receber   → lista paginada com filtros
POST /api/v1/financeiro/contas-receber   → criar manual
POST /api/v1/financeiro/contas-receber/:id/pagar → registrar pagamento

GET  /api/v1/financeiro/contas-pagar     → lista paginada
POST /api/v1/financeiro/contas-pagar     → criar
POST /api/v1/financeiro/contas-pagar/:id/pagar

GET  /api/v1/financeiro/fluxo-caixa      → por período
GET  /api/v1/financeiro/dre              → DRE completo por período

POST /api/v1/financeiro/conciliacao/import  → upload OFX/CSV
GET  /api/v1/financeiro/conciliacao         → lançamentos não conciliados
POST /api/v1/financeiro/conciliacao/:id/conciliar → match manual
```

---

## Instrução para o agente

```
NÃO IMPLEMENTAR este módulo até:
1. MOD-05 (OS) estável em produção
2. MOD-12 (Fiscal) implementado ou descartado do escopo
3. Definição do gateway de pagamento (se houver)
4. Definição dos bancos suportados para conciliação

Quando iniciar, leia:
1. /specs/MASTER_SPEC.md
2. /specs/skills/GLOBAL_SKILL.md
3. /specs/modules/13-financeiro/spec-completo.md

Implementar na ordem:
1. Contas a Receber (geração automática na entrega da OS)
2. Contas a Pagar (cadastro manual)
3. Fluxo de Caixa
4. DRE completo
5. Conciliação bancária (por último — mais complexo)
```