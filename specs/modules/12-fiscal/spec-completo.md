# MOD-12 — Fiscal (NF-e)

> **Status:** TBD — não iniciar sem definir o emissor de NF-e
> **Dependências:** MOD-05 (OS como base da NF-e)
> **Bloqueado por:** Decisão de tecnologia de emissor

---

## spec.md — Decisões pendentes

### Escolha do emissor (definir antes de implementar)

| Opção | Custo | Complexidade | Observação |
|---|---|---|---|
| **Nuvem Fiscal** | ~R$0,10/NF | Baixa | API REST simples, homologação rápida |
| **eNotas** | ~R$0,15/NF | Baixa | Boa documentação, suporte |
| **Focus NFe** | ~R$0,08/NF | Média | Mais barato, mais manual |
| **Emissão própria** | Infraestrutura | Alta | Não recomendado para MVP |

**Recomendação:** Nuvem Fiscal para MVP — API simples, plano gratuito para testes.

### Escopo planejado

- Geração de NF-e (Nota Fiscal Eletrônica) a partir de uma OS fechada
- NFS-e (Nota Fiscal de Serviços) para mão de obra — emitida pela prefeitura (varia por município)
- Armazenamento do XML e DANFE (PDF) vinculados à OS
- Reenvio de email com DANFE para o cliente
- Cancelamento de NF-e

### Dados necessários da oficina (Configuracao)
- CNPJ, Inscrição Estadual, Inscrição Municipal
- Regime tributário (Simples Nacional, Lucro Presumido)
- CSOSN ou CST por tipo de produto
- Alíquotas de ISS, ICMS configuráveis

### Modelo de dados (planejado)

```prisma
model NotaFiscal {
  id             String    @id @default(uuid())
  ordemServicoId String    @unique @map("ordem_servico_id")
  tipo           TipoNf    // NFE, NFSE
  numero         String?
  serie          String?
  chaveAcesso    String?   @map("chave_acesso")
  status         StatusNf  @default(PENDENTE)
  xmlUrl         String?   @map("xml_url")
  danfeUrl       String?   @map("danfe_url")
  valorTotal     Decimal   @map("valor_total")
  emitidaEm      DateTime? @map("emitida_em")
  canceladaEm    DateTime? @map("cancelada_em")
  motivoCancelamento String? @map("motivo_cancelamento")
  createdAt      DateTime  @default(now()) @map("created_at")
  createdBy      String    @map("created_by")

  ordemServico   OrdemServico @relation(fields: [ordemServicoId], references: [id])
}

enum TipoNf     { NFE NFSE }
enum StatusNf   { PENDENTE EMITIDA CANCELADA ERRO }
```

### Rotas planejadas

```
POST /api/v1/os/:osId/nfe/emitir     → emite NF-e via emissor configurado
POST /api/v1/os/:osId/nfe/cancelar   → cancela NF-e emitida
GET  /api/v1/os/:osId/nfe            → dados da NF-e + links XML e DANFE
POST /api/v1/os/:osId/nfe/reenviar   → reenvia DANFE por email/WhatsApp
```

---

## Instrução para o agente

```
NÃO IMPLEMENTAR este módulo até:
1. Decisão sobre o emissor de NF-e (Nuvem Fiscal recomendado)
2. CNPJ da oficina cadastrado e certificado digital disponível
3. Ambiente de homologação configurado no emissor escolhido

Quando iniciar, leia:
1. /specs/MASTER_SPEC.md
2. /specs/skills/GLOBAL_SKILL.md
3. /specs/modules/12-fiscal/spec-completo.md
4. Documentação oficial do emissor escolhido

Tarefa inicial: apenas configurar credenciais e testar emissão
de uma NF-e de teste em homologação antes de implementar o módulo completo.
```

---
