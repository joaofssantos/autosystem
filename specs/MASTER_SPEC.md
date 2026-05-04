# MASTER_SPEC.md — Sistema de Gestão de Oficina Mecânica

> **Versão:** 1.0  
> **Status:** Living Document — atualizar a cada decisão arquitetural relevante  
> **Leitura obrigatória:** Este arquivo deve ser lido pelo agente no início de toda sessão de trabalho, seguido dos arquivos em `/foundation`.

---

## 1. Visão do Produto

Sistema web SaaS multi-tenant para gestão completa de oficinas mecânicas, cobrindo operação (pátio, OS, checklist), estoque, pesquisa técnica de veículos, diagnóstico assistido por IA, CRM e relatórios gerenciais.

**Público-alvo:** Oficinas mecânicas de pequeno e médio porte no Brasil.  
**Modelo de distribuição:** SaaS — cada oficina é um tenant isolado por schema PostgreSQL.  
**Referência de OS real:** Ver `/assets/os-exemplo.png` para entender agrupamento por categoria, subtotais e estrutura de dados reais.

---

## 2. Stack Tecnológica — IMUTÁVEL

Estas decisões não devem ser questionadas ou substituídas pelo agente sem instrução explícita do desenvolvedor.

### Frontend
| Tecnologia | Versão alvo | Papel |
|---|---|---|
| React | 18+ | Framework UI |
| Vite | 5+ | Build tool |
| TypeScript | 5+ | Tipagem estática |
| MUI (Material UI) | 6+ | Design system e componentes |
| React Router | 6+ | Roteamento |
| React Query (TanStack) | 5+ | Server state, cache, loading states |
| React Hook Form | 7+ | Formulários |
| Zod | 3+ | Validação de schema (compartilhado com backend) |
| Recharts | 2+ | Gráficos e dashboards |
| @react-pdf/renderer | — | Geração de PDF client-side (OS, contratos) |
| Axios | — | HTTP client |

### Backend
| Tecnologia | Versão alvo | Papel |
|---|---|---|
| Node.js | 20+ LTS | Runtime |
| Fastify | 4+ | HTTP framework |
| TypeScript | 5+ | Tipagem estática |
| Prisma | 5+ | ORM e migrations |
| PostgreSQL | 15+ | Banco de dados principal |
| Redis | 7+ | Cache, filas (BullMQ), sessões |
| BullMQ | — | Fila de jobs assíncronos |
| Zod | 3+ | Validação de entrada (schemas compartilhados com frontend) |
| Clerk | — | Autenticação e gestão de sessão |

### Infraestrutura
| Tecnologia | Papel |
|---|---|
| Cloudflare R2 | Object storage (fotos de checklist, DVI, anexos) |
| Supabase (Postgres host) ou Railway | Hospedagem do banco |
| Vercel | Frontend |
| Railway ou Render | Backend + Redis |

---

## 3. Arquitetura Multi-Tenant

**Estratégia:** Schema por tenant no PostgreSQL.

- Cada oficina cadastrada recebe um schema isolado: `oficina_{slug}`
- O schema `platform` contém dados da plataforma (tenants, planos, billing)
- **Não existe `tenant_id` nas tabelas de negócio** — o isolamento é garantido pelo schema
- O agente NUNCA deve adicionar `tenant_id` em tabelas dentro de schemas de tenant
- Ver `/foundation/multitenancy.md` para implementação completa

---

## 4. Módulos do Sistema

### Ordem de implementação (sequencial por dependência)

```
[FOUNDATION]  Auth + Multitenancy + Convenções de API
      ↓
[MOD-01]  Core Cadastros      — Cliente, Veículo, Funcionário, Fornecedor
      ↓
[MOD-02]  Pátio               — Vagas, Alocação
[MOD-03]  Estoque             — Produto, Movimentação, Ponto de Pedido
[MOD-04]  Serviços            — Tipos de Serviço, Tempário
      ↓  (paralelos entre si, dependem de MOD-01)
[MOD-05]  Ordem de Serviço    — OS, Itens, Mão de Obra, Agrupamentos
      ↓
[MOD-06]  Checklist/DVI       — Templates, Instâncias, Fotos, Assinatura
      ↓
[MOD-07]  Dashboard           — Operacional e Gerencial
[MOD-08]  Relatórios          — Financeiro, Estoque, Produtividade, CRM
      ↓  (paralelos entre si)
[MOD-09]  Pesquisa Veículo    — Placa, FIPE, Ficha Técnica, Torque, Revisão
[MOD-10]  Diagnóstico IA      — Chat Mecânico, DTCs, Step-by-step
[MOD-11]  CRM & Retenção      — Portal Cliente, WhatsApp, Lembretes
[MOD-12]  Fiscal              — NF-e (TBD)
[MOD-13]  Financeiro          — Conciliação, DRE (TBD)
```

### Descrição de cada módulo

**FOUNDATION**
Auth com RBAC (roles: owner, manager, mechanic, receptionist, customer), resolução de tenant por middleware, convenções de API.

**MOD-01 — Core Cadastros**
CRUD completo de Cliente (PF/PJ), Veículo (com dados enriquecidos cacheados), Funcionário (com role, especialidade, comissão configurada), Fornecedor.

**MOD-02 — Pátio**
Cadastro de vagas/baias (tipo: elevador, baia, área externa, lavagem). Status em tempo real (livre, ocupada, reservada). Alocação de veículo + funcionário responsável por vaga. Visão kanban do pátio.

**MOD-03 — Estoque**
Cadastro de produtos (peça, fluido, filtro, ferramenta). Movimentação (entrada, saída, ajuste). Ponto de pedido com alerta. Histórico de custo médio. Integração com OS (baixa automática ao fechar OS).

**MOD-04 — Serviços**
Tipos de serviço com categoria (freios, suspensão, motor, elétrico etc). Tempário: tempo padrão por serviço + modelo de veículo. Precificação de mão de obra por hora configurável por funcionário/categoria.

**MOD-05 — Ordem de Serviço**
Criação de OS com agrupamento de itens por categoria (espelhando OS real de referência). Itens de mão de obra e peças com preço snapshot. Status de OS (aberta, em execução, aguardando peça, pronta, entregue, cancelada). Geração de PDF. Envio por WhatsApp. Contrato de prestação de serviço editável. Cálculo de comissão por técnico.

**MOD-06 — Checklist / DVI**
Templates configuráveis de checklist de entrada e saída. Itens com status semáforo (ok/atenção/crítico). Input de fotos por item (upload para R2). Assinatura digital do cliente. DVI (Digital Vehicle Inspection) para inspeção técnica com envio ao cliente para aprovação de orçamento.

**MOD-07 — Dashboard**
Visão operacional: OS abertas, pátio em tempo real, alertas de estoque, técnicos em atividade.
Visão gerencial: faturamento do dia/semana/mês, ticket médio, OS por status, peças vs mão de obra.

**MOD-08 — Relatórios**
Operacionais (produtividade por técnico, tempo médio por serviço, ocupação do pátio).
Financeiros (faturamento, margem, contas a receber, DRE simplificado).
Estoque (giro, itens críticos, custo médio).
CRM (clientes inativos, serviços mais frequentes, histórico por veículo).
Exportação em PDF e CSV.

**MOD-09 — Pesquisa de Veículo**
Consulta por placa (API FIPE/Detran ou webscraping com BullMQ).
Retorno: dados do veículo, tabela FIPE, chassi, motor, cilindradas.
Ficha técnica: desempenho, dimensões, óleo recomendado, câmbio.
Plano de revisão por KM.
Tabela de torque de apertos.
Busca de peças por part number.
Dados cacheados no registro do Veículo.

**MOD-10 — Diagnóstico IA**
Interface de chat contextualizada com dados do veículo em tratamento.
Input: DTCs lidos pelo scanner, sintomas descritos pelo mecânico, fotos.
Output: passo a passo de diagnóstico, questionamentos estruturados, testes sugeridos, referências a literatura técnica.
Modelo: Claude claude-sonnet-4-20250514 via API Anthropic.
Jobs assíncronos via BullMQ para análises longas.

**MOD-11 — CRM & Retenção**
Portal do cliente: acompanhamento de OS em tempo real, aprovação de orçamento online.
Lembretes automáticos: revisão por KM, troca de óleo, verificação de freios.
Integração WhatsApp: envio de OS, orçamento, notificação de status, link de pagamento.
Histórico completo de interações por cliente.
Segmentação: clientes inativos, aniversariantes, frequência de visita.

**MOD-12 — Fiscal (TBD)**
Emissão de NF-e integrada à OS. A definir tecnologia (Nuvem Fiscal, eNotas ou similar).

**MOD-13 — Financeiro (TBD)**
Conciliação bancária, fluxo de caixa, contas a pagar/receber. A definir.

---

## 5. Roles e Permissões (RBAC)

| Role | Descrição | Acesso |
|---|---|---|
| `owner` | Dono da oficina | Tudo, incluindo configurações e relatórios financeiros |
| `manager` | Gerente | Tudo exceto configurações de plano e billing |
| `receptionist` | Recepcionista | OS, clientes, veículos, checklist, agendamento |
| `mechanic` | Mecânico | Suas próprias OS, checklist, pesquisa veículo, diagnóstico |
| `customer` | Cliente (portal) | Suas próprias OS e aprovação de orçamento |

---

## 6. Convenções Globais

- Todo código em **TypeScript estrito** (`strict: true`)
- Schemas Zod definidos em `/packages/shared/schemas` e importados por frontend e backend
- Datas sempre em **UTC** no banco; conversão para horário do tenant no frontend
- IDs sempre **UUID v4** (não auto-increment)
- Soft delete: campos `deleted_at` em entidades principais (Cliente, Veículo, Funcionário, Produto)
- Auditoria: campos `created_at`, `updated_at`, `created_by`, `updated_by` em todas as tabelas
- Ver `/foundation/api-conventions.md` para padrão completo de request/response

---

## 7. Decisões Arquiteturais Registradas

| Data | Decisão | Justificativa |
|---|---|---|
| v1.0 | Schema por tenant (não tenant_id) | Isolamento real, LGPD, backup por cliente viável |
| v1.0 | Prisma como ORM | Type safety, migrations declarativas, ecossistema Node |
| v1.0 | BullMQ para jobs assíncronos | Pesquisa de veículo e IA não podem ser síncronos |
| v1.0 | Preço snapshot na OS | Histórico financeiro não pode referenciar preço atual |
| v1.0 | Claude Sonnet para diagnóstico | Capacidade de raciocínio multi-step, input de imagens |
| v1.0 | Recharts para gráficos | Nativo React, sem dependência pesada, suficiente para o escopo |

---

---
