# Decisões Arquiteturais Pendentes

> Estas tarefas bloqueiam o roadmap de produto. Não há código a escrever até que  
> a decisão esteja registrada no MASTER_SPEC.md e o spec do módulo criado.  
> Formato: análise de opções → decisão → registro → spec.

---

## DEC-001 — Tecnologia para MOD-12 Fiscal (NF-e / NFS-e)

**Bloqueia:** MOD-12 inteiro  
**Urgência:** Alta — NF-e é obrigação legal para ir a mercado no Brasil  
**Arquivo a atualizar:** `specs/MASTER_SPEC.md` seção 7 + criar `specs/modules/12-fiscal/spec-completo.md`

### Contexto
Oficinas mecânicas emitem NFS-e (Nota Fiscal de Serviços Eletrônica) para serviços de mão de obra e NF-e (Nota Fiscal Eletrônica, modelo 55) para venda de peças. A legislação varia por município para NFS-e. A decisão de tecnologia impacta custo operacional (por emissão), complexidade de integração e tempo de desenvolvimento.

### Opções a avaliar

| Opção | Prós | Contras | Custo aprox. |
|---|---|---|---|
| **Nuvem Fiscal** | API REST moderna, sandbox gratuito, suporta NF-e + NFS-e, documentação excelente | Menor cobertura de municípios para NFS-e | ~R$0,10/nota |
| **eNotas** | Grande cobertura de municípios (NFS-e), usado por muitos SaaS BR | API menos moderna, documentação mais complexa | ~R$0,15/nota |
| **Plugnotas** | Boa cobertura, preço competitivo | Menor nome no mercado | ~R$0,08/nota |
| **Próprio (SEFAZ direto)** | Custo zero por nota | Altíssima complexidade (certificado digital A1/A3, XML assinado, contingência SCAN) | Alto custo de dev |

### Critério para a decisão
- Cobertura de NFS-e nos municípios do público-alvo (SP, SC, RS, MG — onde há mais oficinas)
- Qualidade do sandbox para desenvolvimento e testes automatizados
- Suporte a multitenancy (cada tenant com seu certificado / credencial própria)
- Custo mensal para 500 notas/mês por tenant

### Entregável desta tarefa
1. Registrar a decisão no `MASTER_SPEC.md` seção "Decisões Arquiteturais Registradas"
2. Criar `specs/modules/12-fiscal/spec-completo.md` com:
   - Regras de negócio (quando emitir, cancelar, inutilizar)
   - Modelo de dados adicional (tabela `notas_fiscais`)
   - Endpoints da API (`POST /api/v1/notas`, `GET /api/v1/notas/:id/status`)
   - Fluxo de configuração por tenant (upload de certificado A1, senha)
   - Critérios de aceite e edge cases (nota rejeitada, contingência, cancelamento)

---

## DEC-002 — Escopo do MOD-13 Financeiro

**Bloqueia:** MOD-13 inteiro  
**Urgência:** Média — não bloqueia go-to-market inicial  
**Arquivo a atualizar:** `specs/MASTER_SPEC.md` + criar `specs/modules/13-financeiro/spec-completo.md`

### Contexto
O sistema já gera dados financeiros implicitamente (OS com totais, comissões, movimentações de estoque). O MOD-13 deve estruturar esses dados em visões de gestão financeira. A dúvida é: até onde vai o escopo?

### Escopo mínimo viável (recomendado para v1)
- **Contas a Receber:** OS entregues com saldo em aberto → registro de pagamentos (dinheiro, cartão, PIX, boleto) → baixa parcial ou total
- **Fluxo de Caixa:** entradas (pagamentos de OS) vs saídas (compras de estoque, pedidos de compra) por período
- **DRE Simplificado:** receita bruta, CMV (custo das peças), margem bruta, despesas operacionais (manual), resultado líquido

### Fora do escopo v1 (evitar)
- Integração bancária / Open Finance
- Conciliação bancária automatizada
- Contas a pagar (para fornecedores) além dos pedidos de compra já existentes
- Boleto bancário / link de pagamento (pertence ao CRM/portal)

### Modelo de dados adicional necessário
```prisma
model Pagamento {
  id             String   @id @default(uuid())
  ordemServicoId String   @map("ordem_servico_id")
  valor          Decimal
  formaPagamento FormaPagamento
  pagoEm         DateTime @default(now()) @map("pago_em")
  observacoes    String?
  createdBy      String   @map("created_by")
  createdAt      DateTime @default(now()) @map("created_at")
}

enum FormaPagamento { DINHEIRO CARTAO_CREDITO CARTAO_DEBITO PIX BOLETO TRANSFERENCIA }
```

### Entregável desta tarefa
1. Validar o escopo acima com o stakeholder
2. Criar `specs/modules/13-financeiro/spec-completo.md`
3. Atualizar dependências no `MASTER_SPEC.md` (MOD-13 depende de MOD-05 e MOD-12)

---

## DEC-003 — Provider de WhatsApp

**Bloqueia:** CRM + Portal + envio de OS/notificações via WhatsApp  
**Urgência:** Média — backend implementado com abstração mas sem provider real  
**Arquivo a atualizar:** `specs/MASTER_SPEC.md` + `apps/api/src/lib/whatsapp.ts`

### Contexto
O job `whatsapp.job.ts` e o módulo CRM já enviam mensagens via WhatsApp, mas `apps/api/src/lib/whatsapp.ts` provavelmente tem uma implementação placeholder ou abstração sem provider concreto. A escolha do provider impacta: custo por mensagem, aprovação de templates, estabilidade e compliance com Meta ToS.

### Opções

| Provider | Tipo | Prós | Contras | Custo |
|---|---|---|---|---|
| **Meta Cloud API (oficial)** | Oficial | Sem risco de ban, templates aprovados pela Meta, gratuito até 1.000 conversas/mês | Processo de aprovação de conta Business, templates precisam de aprovação | Gratuito até 1k/mês |
| **Z-API** | Não oficial (bridge) | Setup imediato, sem aprovação | Risco de ban, não funciona em produção séria | ~R$99/mês |
| **Twilio (WhatsApp Business API)** | Oficial via parceiro | Confiável, boa documentação | Mais caro, configuração complexa | ~$0,0085/msg |
| **WPPConnect / Baileys** | Não oficial (automação) | Gratuito | Instável, risco alto de ban | Gratuito (hospedagem própria) |

### Recomendação
**Meta Cloud API** para produção séria. Permite conversas iniciadas pelo negócio (com template aprovado) e pelo cliente. O processo de aprovação leva ~1 semana.

### Critério para implementação
- Cada tenant DEVE ter suas próprias credenciais WhatsApp (número próprio da oficina)
- A configuração do token DEVE estar em `Configuracao.whatsappToken` (já existe no schema)
- O envio DEVE ser assíncrono via BullMQ (já implementado)
- Fallback de erro: logar falha e não bloquear o fluxo principal

### Entregável desta tarefa
1. Registrar o provider escolhido no `MASTER_SPEC.md`
2. Implementar `apps/api/src/lib/whatsapp.ts` com o SDK do provider escolhido
3. Documentar processo de onboarding do tenant (como configurar o número de WhatsApp)
4. Criar template de mensagem padrão para: OS pronta, lembrete de revisão, link de DVI
