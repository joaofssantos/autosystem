# README — Como Usar Este Repositório de Specs

## Estrutura

```
/specs
  MASTER_SPEC.md              ← Visão geral, stack, decisões (leia sempre primeiro)
  README.md                   ← Este arquivo

  /foundation                 ← Base do sistema — implementar antes de qualquer módulo
    multitenancy.md           ← Padrão de schema por tenant + provisioning
    auth-rbac.md              ← Clerk, roles, matriz de permissões, middleware
    api-conventions.md        ← Request/response, erros, paginação, Zod
    data-model.md             ← Schema Prisma completo do tenant

  /modules                    ← Um diretório por módulo, na ordem de implementação
    /01-core-cadastros
      spec-completo.md        ← Regras de negócio + API + UI + dados de seed
    /02-patio/
    /03-estoque/
    /04-servicos/
    /05-os/
    /06-checklist/
    /07-dashboard/
    /08-relatorios/
    /09-pesquisa-veiculo/
    /10-diagnostico-ia/
    /11-crm/
    /12-fiscal/               ← TBD
    /13-financeiro/           ← TBD

  /skills                     ← Skills para consumo pelo agente (Claude Code / Codex)
    GLOBAL_SKILL.md           ← Skill raiz — regras que nunca violam
    MODULE_SKILL.md           ← Template + stubs de todos os módulos
```

---

## Fluxo de trabalho com agente

### Iniciando uma nova sessão de implementação

Cole isso no início de cada sessão com o agente:

```
Você é um engenheiro sênior implementando um sistema SaaS de gestão de oficina mecânica.

Antes de escrever qualquer código, leia obrigatoriamente:
1. /specs/MASTER_SPEC.md
2. /specs/skills/GLOBAL_SKILL.md
3. /specs/foundation/multitenancy.md
4. /specs/foundation/auth-rbac.md
5. /specs/foundation/api-conventions.md
6. /specs/foundation/data-model.md

Em seguida, leia o spec do módulo que iremos implementar:
7. /specs/modules/[XX-nome-modulo]/spec-completo.md

Confirme que leu todos os arquivos e liste as 3 principais regras da GLOBAL_SKILL 
antes de começar qualquer implementação.
```

### Implementando um módulo

Após a leitura, defina a tarefa de forma atômica:

```
Tarefa desta sessão: Implementar apenas o endpoint POST /api/v1/clientes
com validação Zod, service e rota Fastify. Não implementar frontend ainda.
Ao finalizar, execute o checklist da GLOBAL_SKILL.
```

**Sessões atômicas = menos erros, menos tokens desperdiçados.**

### Quando atualizar as specs

- Sempre que uma decisão arquitetural mudar → atualizar `MASTER_SPEC.md` seção "Decisões Registradas"
- Quando um módulo for concluído → marcar como `[IMPLEMENTADO]` no stub do MODULE_SKILL
- Quando uma regra de negócio for descoberta em produção → adicionar ao `spec.md` do módulo correspondente

---

## Ordem de implementação recomendada

```
Semana 1-2:   Foundation (auth, multitenancy, estrutura de projeto)
Semana 2-3:   MOD-01 Core Cadastros
Semana 3-4:   MOD-02 Pátio + MOD-03 Estoque (paralelos)
Semana 4-5:   MOD-04 Serviços + início MOD-05 OS
Semana 5-7:   MOD-05 OS (complexo — maior módulo)
Semana 7-8:   MOD-06 Checklist/DVI
Semana 8-9:   MOD-07 Dashboard + MOD-08 Relatórios
Semana 9-10:  MOD-09 Pesquisa Veículo
Semana 10-12: MOD-10 Diagnóstico IA
Semana 12+:   MOD-11 CRM, MOD-12 Fiscal, MOD-13 Financeiro
```

---

## Convenções de nomenclatura nos specs

- `DEVE` — obrigatório, o agente não pode ignorar
- `PODE` — opcional, decisão do agente se fizer sentido
- `NÃO DEVE` — proibido neste contexto
- `TBD` — a definir, não implementar ainda
- `[IMPLEMENTADO]` — módulo concluído, pode referenciar sem reler o spec completo

---

## Adicionando um novo módulo

1. Criar `/specs/modules/[XX-nome]/spec-completo.md` usando o template abaixo
2. Adicionar stub em `MODULE_SKILL.md`
3. Atualizar ordem de dependências no `MASTER_SPEC.md` se necessário

### Template de spec-completo.md

```markdown
# MOD-XX — Nome do Módulo

> **Dependências:** [listar módulos que precisa]
> **Bloqueado por:** [módulo que precisa estar pronto antes]
> **Bloqueia:** [módulos que dependem deste]

## spec.md — Regras de Negócio
[Descrever as regras, validações, edge cases]

## api.md — Rotas
[Listar endpoints, Zod schemas]

## ui.md — Interface
[Listar páginas, componentes, estados]

## data.md — Seed / Dados iniciais
[Se houver dados padrão para novos tenants]

## Instrução para o agente
[Copiar o template de instrução e preencher]
```

---

---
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
# foundation/multitenancy.md

## Estratégia: Schema por Tenant no PostgreSQL

### Provisioning de novo tenant

Quando uma oficina se cadastra na plataforma, executar:

```typescript
// platform/services/tenant-provisioner.ts
import { platformPrisma } from '@/lib/prisma-platform';
import { execSync } from 'child_process';

export async function provisionTenant(data: {
  nome: string;
  slug: string;          // ex: "oficina-do-joao"
  planoId: string;
  ownerEmail: string;
}) {
  const schema = `oficina_${data.slug.replace(/-/g, '_')}`;

  // 1. Criar registro na tabela platform.tenants
  const tenant = await platformPrisma.tenant.create({
    data: {
      nome: data.nome,
      slug: data.slug,
      schemaName: schema,
      planoId: data.planoId,
      status: 'ACTIVE',
    },
  });

  // 2. Criar schema no PostgreSQL
  await platformPrisma.$executeRawUnsafe(`CREATE SCHEMA IF NOT EXISTS "${schema}"`);

  // 3. Rodar migrations Prisma no novo schema
  // (via script shell que seta search_path antes)
  execSync(`DATABASE_SCHEMA=${schema} npx prisma migrate deploy`, {
    env: { ...process.env, DATABASE_SCHEMA: schema },
  });

  // 4. Seed de dados iniciais (tipos de serviço padrão, etc)
  const tenantPrisma = getPrismaClient(schema);
  await seedTenantDefaults(tenantPrisma);

  return tenant;
}
```

### Schema platform (dados da plataforma — nunca mixar com dados de negócio)

```prisma
// Roda no schema "platform"
model Tenant {
  id          String   @id @default(uuid())
  nome        String
  slug        String   @unique
  schemaName  String   @unique @map("schema_name")
  planoId     String   @map("plano_id")
  status      TenantStatus @default(ACTIVE)
  createdAt   DateTime @default(now()) @map("created_at")
  
  plano       Plano    @relation(fields: [planoId], references: [id])
}

model Plano {
  id          String   @id @default(uuid())
  nome        String   // "Básico", "Pro", "Enterprise"
  limiteOs    Int      @map("limite_os")        // OS por mês
  limiteUsers Int      @map("limite_users")
  preco       Decimal
  tenants     Tenant[]
}

enum TenantStatus {
  ACTIVE
  SUSPENDED
  CANCELLED
}
```

### Resolução de tenant por subdomínio

```typescript
// Estratégia: oficina-do-joao.sistema.com.br → schema oficina_do_joao
export function resolveSchemaFromHost(host: string): string | null {
  const subdomain = host.split('.')[0];
  if (!subdomain || subdomain === 'www' || subdomain === 'app') return null;
  return `oficina_${subdomain.replace(/-/g, '_')}`;
}
```

---

---
# foundation/auth-rbac.md

## Autenticação e Autorização

### Tecnologia: Clerk

O Clerk gerencia login, sessão e JWT. O token JWT do Clerk é estendido com claims customizados:

```typescript
// Claims adicionados via Clerk JWT template
{
  "sub": "user_clerk_id",
  "tenantSchema": "oficina_joao",   // schema do tenant
  "tenantId": "uuid-do-tenant",
  "role": "mechanic",               // role no tenant
  "email": "mecanico@oficina.com"
}
```

### Roles

```typescript
// packages/shared/types/roles.ts
export const ROLES = {
  OWNER: 'owner',
  MANAGER: 'manager',
  RECEPTIONIST: 'receptionist',
  MECHANIC: 'mechanic',
  CUSTOMER: 'customer',
} as const;

export type Role = typeof ROLES[keyof typeof ROLES];
```

### Matriz de Permissões

```typescript
// packages/shared/permissions.ts
export const PERMISSIONS = {
  // Clientes
  'cliente:read':   ['owner', 'manager', 'receptionist', 'mechanic'],
  'cliente:write':  ['owner', 'manager', 'receptionist'],
  'cliente:delete': ['owner', 'manager'],

  // Veículos
  'veiculo:read':   ['owner', 'manager', 'receptionist', 'mechanic'],
  'veiculo:write':  ['owner', 'manager', 'receptionist'],

  // OS
  'os:read':        ['owner', 'manager', 'receptionist', 'mechanic'],
  'os:write':       ['owner', 'manager', 'receptionist', 'mechanic'],
  'os:delete':      ['owner', 'manager'],
  'os:fechar':      ['owner', 'manager', 'receptionist'],
  'os:cancelar':    ['owner', 'manager'],

  // Estoque
  'estoque:read':   ['owner', 'manager', 'receptionist', 'mechanic'],
  'estoque:write':  ['owner', 'manager'],
  'estoque:delete': ['owner'],

  // Pátio
  'patio:read':     ['owner', 'manager', 'receptionist', 'mechanic'],
  'patio:write':    ['owner', 'manager', 'receptionist'],

  // Funcionários
  'funcionario:read':   ['owner', 'manager'],
  'funcionario:write':  ['owner', 'manager'],
  'funcionario:delete': ['owner'],

  // Relatórios
  'relatorio:operacional': ['owner', 'manager', 'receptionist'],
  'relatorio:financeiro':  ['owner', 'manager'],

  // Dashboard
  'dashboard:operacional': ['owner', 'manager', 'receptionist', 'mechanic'],
  'dashboard:gerencial':   ['owner', 'manager'],

  // Diagnóstico IA
  'diagnostico:use': ['owner', 'manager', 'mechanic'],

  // Configurações
  'config:read':  ['owner', 'manager'],
  'config:write': ['owner'],
  'config:billing': ['owner'],
} as const;

export type Permission = keyof typeof PERMISSIONS;

export function hasPermission(role: Role, permission: Permission): boolean {
  return (PERMISSIONS[permission] as readonly string[]).includes(role);
}
```

### Middleware de Auth no Fastify

```typescript
// middleware/auth.middleware.ts
import { clerkClient } from '@clerk/fastify';
import { hasPermission, Permission } from '@shared/permissions';

export const authMiddleware = async (req: FastifyRequest, reply: FastifyReply) => {
  const token = req.headers.authorization?.replace('Bearer ', '');
  if (!token) return reply.status(401).send({ error: { code: 'UNAUTHORIZED', message: 'Token ausente' } });

  const payload = await clerkClient.verifyToken(token);
  req.user = {
    id: payload.sub,
    role: payload.role as Role,
    tenantSchema: payload.tenantSchema as string,
    tenantId: payload.tenantId as string,
  };
};

// Factory para checagem de permissão específica
export const requirePermission = (permission: Permission) => {
  return async (req: FastifyRequest, reply: FastifyReply) => {
    if (!hasPermission(req.user.role, permission)) {
      return reply.status(403).send({
        error: { code: 'FORBIDDEN', message: 'Sem permissão para esta ação' }
      });
    }
  };
};

// Uso nas rotas:
// preHandler: [tenantMiddleware, authMiddleware, requirePermission('os:fechar')]
```

### Tabela de usuários no schema do tenant

```prisma
// Dentro do schema do tenant (não platform)
model Usuario {
  id           String    @id @default(uuid())
  clerkId      String    @unique @map("clerk_id")
  nome         String
  email        String    @unique
  role         Role
  funcionarioId String?  @map("funcionario_id") // link para Funcionario se mechanic
  ativo        Boolean   @default(true)
  createdAt    DateTime  @default(now()) @map("created_at")
  updatedAt    DateTime  @updatedAt @map("updated_at")

  funcionario  Funcionario? @relation(fields: [funcionarioId], references: [id])
}

enum Role {
  OWNER
  MANAGER
  RECEPTIONIST
  MECHANIC
  CUSTOMER
}
```

---

---
# foundation/api-conventions.md

## Padrão de API — Fastify + Zod

### URL Structure
```
/api/v1/{recurso}           GET (list), POST (create)
/api/v1/{recurso}/:id       GET (one), PUT (update), DELETE (soft delete)
/api/v1/{recurso}/:id/{acao} POST (ações: fechar, cancelar, aprovar)
```

### Paginação (obrigatória em todas as listagens)
```
GET /api/v1/os?page=1&pageSize=20&search=joao&status=ABERTA&orderBy=createdAt&orderDir=desc
```

Response:
```json
{
  "data": [...],
  "meta": {
    "total": 145,
    "page": 1,
    "pageSize": 20,
    "totalPages": 8
  }
}
```

### Filtros e Search
- `search`: busca textual (nome, placa, número OS)
- Filtros específicos por módulo como query params
- Ordenação: `orderBy` + `orderDir` (asc/desc)

### Códigos de Erro Padronizados
```typescript
// Usar sempre estes codes
'VALIDATION_ERROR'     // 400 — Zod falhou
'UNAUTHORIZED'         // 401 — sem token
'FORBIDDEN'            // 403 — sem permissão
'NOT_FOUND'            // 404 — recurso não existe
'CONFLICT'             // 409 — duplicidade
'BUSINESS_RULE'        // 422 — regra de negócio violada (ex: fechar OS sem itens)
'INTERNAL_ERROR'       // 500 — erro não tratado
```

### Plugin de erro global no Fastify
```typescript
fastify.setErrorHandler((error, req, reply) => {
  if (error.validation) {
    return reply.status(400).send({
      error: { code: 'VALIDATION_ERROR', message: 'Dados inválidos', details: error.validation }
    });
  }
  if (error instanceof BusinessRuleError) {
    return reply.status(422).send({
      error: { code: 'BUSINESS_RULE', message: error.message }
    });
  }
  fastify.log.error(error);
  return reply.status(500).send({
    error: { code: 'INTERNAL_ERROR', message: 'Erro interno do servidor' }
  });
});

export class BusinessRuleError extends Error {
  constructor(message: string) { super(message); this.name = 'BusinessRuleError'; }
}
```

### Padrão de Service
```typescript
// Sempre: service recebe prisma como injeção (vem do req.prisma)
export class OsService {
  constructor(private prisma: PrismaClient) {}

  async listar(params: ListarOsParams) { ... }
  async criar(data: CriarOsData, userId: string) { ... }
  async fechar(id: string, userId: string) { ... }
}

// Na rota:
const service = new OsService(req.prisma);
const result = await service.listar(params);
```

---

# foundation/data-model.md

## Schema Prisma Completo — Tenant

> Este arquivo define o schema base que será replicado para cada tenant.
> Rodar dentro do schema do tenant, nunca no schema platform.

```prisma
// schema.prisma — Tenant Schema

generator client {
  provider = "prisma-client-js"
}

datasource db {
  provider = "postgresql"
  url      = env("DATABASE_URL")
}

// ============================================
// CADASTROS BASE
// ============================================

model Cliente {
  id          String    @id @default(uuid())
  tipo        TipoCliente @default(PF)
  nome        String
  documento   String?   // CPF ou CNPJ
  email       String?
  telefone    String?
  whatsapp    String?
  endereco    Json?     // { logradouro, numero, bairro, cidade, uf, cep }
  observacoes String?
  ativo       Boolean   @default(true)
  createdAt   DateTime  @default(now()) @map("created_at")
  updatedAt   DateTime  @updatedAt @map("updated_at")
  createdBy   String?   @map("created_by")
  updatedBy   String?   @map("updated_by")
  deletedAt   DateTime? @map("deleted_at")

  veiculos    Veiculo[]
  ordensServico OrdemServico[]

  @@map("clientes")
}

enum TipoCliente { PF PJ }

model Veiculo {
  id            String    @id @default(uuid())
  clienteId     String    @map("cliente_id")
  placa         String    @unique
  chassi        String?
  renavam       String?
  marca         String
  modelo        String
  ano           Int
  cor           String?
  km            Int       @default(0)
  combustivel   String?
  // Dados enriquecidos cacheados da API de pesquisa
  dadosTecnicos Json?     @map("dados_tecnicos")
  // { motor, cilindradas, potencia, torque, oleo, capacidadeOleo,
  //   tabelaFipe, planoRevisao, torqueApertos }
  createdAt     DateTime  @default(now()) @map("created_at")
  updatedAt     DateTime  @updatedAt @map("updated_at")
  createdBy     String?   @map("created_by")
  updatedBy     String?   @map("updated_by")
  deletedAt     DateTime? @map("deleted_at")

  cliente       Cliente   @relation(fields: [clienteId], references: [id])
  ordensServico OrdemServico[]

  @@map("veiculos")
}

model Funcionario {
  id            String    @id @default(uuid())
  nome          String
  documento     String?   // CPF
  email         String?
  telefone      String?
  especialidades String[]  // ['freios', 'motor', 'eletrica', 'suspensao']
  tipoComissao  TipoComissao @default(PERCENTUAL) @map("tipo_comissao")
  percentualComissao Decimal? @map("percentual_comissao") // ex: 0.10 = 10%
  valorHora     Decimal?  @map("valor_hora")
  ativo         Boolean   @default(true)
  createdAt     DateTime  @default(now()) @map("created_at")
  updatedAt     DateTime  @updatedAt @map("updated_at")
  deletedAt     DateTime? @map("deleted_at")

  usuario       Usuario?
  alocacoes     Alocacao[]
  osItems       OsItem[]  // itens de mão de obra executados por ele

  @@map("funcionarios")
}

enum TipoComissao { PERCENTUAL VALOR_FIXO }

model Fornecedor {
  id        String    @id @default(uuid())
  nome      String
  documento String?
  email     String?
  telefone  String?
  contato   String?
  ativo     Boolean   @default(true)
  createdAt DateTime  @default(now()) @map("created_at")
  updatedAt DateTime  @updatedAt @map("updated_at")
  deletedAt DateTime? @map("deleted_at")

  produtos  ProdutoFornecedor[]
  pedidos   PedidoCompra[]

  @@map("fornecedores")
}

// ============================================
// PÁTIO
// ============================================

model Vaga {
  id          String    @id @default(uuid())
  codigo      String    // ex: "A1", "ELEV-2"
  nome        String    // ex: "Elevador 1", "Baia Externa 3"
  tipo        TipoVaga
  status      StatusVaga @default(LIVRE)
  capacidade  Int       @default(1)
  observacoes String?
  ativo       Boolean   @default(true)
  createdAt   DateTime  @default(now()) @map("created_at")
  updatedAt   DateTime  @updatedAt @map("updated_at")

  alocacoes   Alocacao[]

  @@map("vagas")
}

enum TipoVaga {
  ELEVADOR
  BAIA_INTERNA
  BAIA_EXTERNA
  AREA_LAVAGEM
  AREA_FUNILARIA
  ESTACIONAMENTO
}

enum StatusVaga { LIVRE OCUPADA RESERVADA MANUTENCAO }

model Alocacao {
  id            String    @id @default(uuid())
  vagaId        String    @map("vaga_id")
  ordemServicoId String   @map("ordem_servico_id")
  funcionarioId String?   @map("funcionario_id")
  inicio        DateTime  @default(now())
  fim           DateTime?
  ativa         Boolean   @default(true)

  vaga          Vaga      @relation(fields: [vagaId], references: [id])
  ordemServico  OrdemServico @relation(fields: [ordemServicoId], references: [id])
  funcionario   Funcionario? @relation(fields: [funcionarioId], references: [id])

  @@map("alocacoes")
}

// ============================================
// ESTOQUE
// ============================================

model Produto {
  id              String    @id @default(uuid())
  codigo          String?   @unique  // código interno
  partNumber      String?   @map("part_number")
  nome            String
  descricao       String?
  categoria       CategoriaProduto
  unidade         String    @default("UN") // UN, L, KG, M
  precoCompra     Decimal   @default(0) @map("preco_compra")
  precoVenda      Decimal   @default(0) @map("preco_venda")
  estoque         Decimal   @default(0)
  estoqueMinimo   Decimal   @default(0) @map("estoque_minimo")
  localizacao     String?   // prateleira/gaveta
  ativo           Boolean   @default(true)
  createdAt       DateTime  @default(now()) @map("created_at")
  updatedAt       DateTime  @updatedAt @map("updated_at")
  deletedAt       DateTime? @map("deleted_at")

  movimentacoes   MovimentacaoEstoque[]
  fornecedores    ProdutoFornecedor[]
  osItems         OsItem[]

  @@map("produtos")
}

enum CategoriaProduto {
  PECA
  FLUIDO
  FILTRO
  FERRAMENTA
  CONSUMIVEL
  OUTROS
}

model MovimentacaoEstoque {
  id          String    @id @default(uuid())
  produtoId   String    @map("produto_id")
  tipo        TipoMovimentacao
  quantidade  Decimal
  custo       Decimal?  // custo unitário nesta movimentação
  motivo      String?
  osId        String?   @map("os_id")  // se saída por OS
  pedidoId    String?   @map("pedido_id") // se entrada por pedido de compra
  userId      String    @map("user_id")
  createdAt   DateTime  @default(now()) @map("created_at")

  produto     Produto   @relation(fields: [produtoId], references: [id])

  @@map("movimentacoes_estoque")
}

enum TipoMovimentacao { ENTRADA SAIDA AJUSTE_POSITIVO AJUSTE_NEGATIVO }

model ProdutoFornecedor {
  produtoId    String  @map("produto_id")
  fornecedorId String  @map("fornecedor_id")
  codigoFornecedor String? @map("codigo_fornecedor")
  precoUltimo  Decimal? @map("preco_ultimo")

  produto      Produto    @relation(fields: [produtoId], references: [id])
  fornecedor   Fornecedor @relation(fields: [fornecedorId], references: [id])

  @@id([produtoId, fornecedorId])
  @@map("produto_fornecedores")
}

model PedidoCompra {
  id           String    @id @default(uuid())
  fornecedorId String    @map("fornecedor_id")
  status       StatusPedido @default(RASCUNHO)
  total        Decimal   @default(0)
  observacoes  String?
  createdAt    DateTime  @default(now()) @map("created_at")
  updatedAt    DateTime  @updatedAt @map("updated_at")
  createdBy    String?   @map("created_by")

  fornecedor   Fornecedor @relation(fields: [fornecedorId], references: [id])
  itens        PedidoCompraItem[]

  @@map("pedidos_compra")
}

enum StatusPedido { RASCUNHO ENVIADO RECEBIDO CANCELADO }

model PedidoCompraItem {
  id          String  @id @default(uuid())
  pedidoId    String  @map("pedido_id")
  produtoId   String  @map("produto_id")
  quantidade  Decimal
  precoUnitario Decimal @map("preco_unitario")

  pedido      PedidoCompra @relation(fields: [pedidoId], references: [id])

  @@map("pedidos_compra_itens")
}

// ============================================
// SERVIÇOS E TEMPÁRIO
// ============================================

model TipoServico {
  id          String    @id @default(uuid())
  nome        String
  categoria   CategoriaServico
  descricao   String?
  ativo       Boolean   @default(true)
  createdAt   DateTime  @default(now()) @map("created_at")

  tempario    Tempario[]

  @@map("tipos_servico")
}

enum CategoriaServico {
  FREIOS
  SUSPENSAO
  MOTOR
  CAMBIO
  ELETRICA
  AR_CONDICIONADO
  FUNILARIA
  LUBRIFICACAO
  REVISAO
  OUTROS
}

model Tempario {
  id            String  @id @default(uuid())
  tipoServicoId String  @map("tipo_servico_id")
  marca         String?
  modelo        String?
  anoInicio     Int?    @map("ano_inicio")
  anoFim        Int?    @map("ano_fim")
  tempoHoras    Decimal @map("tempo_horas") // horas de mão de obra padrão

  tipoServico   TipoServico @relation(fields: [tipoServicoId], references: [id])

  @@map("tempario")
}

// ============================================
// ORDEM DE SERVIÇO
// ============================================

model OrdemServico {
  id            String    @id @default(uuid())
  numero        String    @unique // OS-0001, OS-0002 — gerado na app
  clienteId     String    @map("cliente_id")
  veiculoId     String    @map("veiculo_id")
  status        StatusOs  @default(ABERTA)
  kmEntrada     Int       @map("km_entrada")
  kmSaida       Int?      @map("km_saida")
  previsaoEntrega DateTime? @map("previsao_entrega")
  descricaoCliente String? @map("descricao_cliente") // problema relatado
  observacoes   String?
  desconto      Decimal   @default(0)
  totalPecas    Decimal   @default(0) @map("total_pecas")
  totalMaoObra  Decimal   @default(0) @map("total_mao_obra")
  total         Decimal   @default(0)
  aprovadoEm    DateTime? @map("aprovado_em")
  iniciadoEm    DateTime? @map("iniciado_em")
  concluidoEm   DateTime? @map("concluido_em")
  entregueEm    DateTime? @map("entregue_em")
  createdAt     DateTime  @default(now()) @map("created_at")
  updatedAt     DateTime  @updatedAt @map("updated_at")
  createdBy     String?   @map("created_by")
  updatedBy     String?   @map("updated_by")
  deletedAt     DateTime? @map("deleted_at")

  cliente       Cliente   @relation(fields: [clienteId], references: [id])
  veiculo       Veiculo   @relation(fields: [veiculoId], references: [id])
  itens         OsItem[]
  grupos        OsGrupo[]
  checklist     Checklist?
  alocacoes     Alocacao[]
  diagnosticos  DiagnosticoIa[]

  @@map("ordens_servico")
}

enum StatusOs {
  ABERTA
  AGUARDANDO_APROVACAO
  APROVADA
  EM_EXECUCAO
  AGUARDANDO_PECA
  PRONTA
  ENTREGUE
  CANCELADA
}

// Agrupamentos dentro da OS (espelhando OS de referência: FREIOS ABS, EMBREAGEM, etc)
model OsGrupo {
  id            String  @id @default(uuid())
  ordemServicoId String @map("ordem_servico_id")
  nome          String  // ex: "FREIOS ABS", "SINCRONISMO DO MOTOR"
  ordem         Int     @default(0)
  subtotal      Decimal @default(0)

  ordemServico  OrdemServico @relation(fields: [ordemServicoId], references: [id])
  itens         OsItem[]

  @@map("os_grupos")
}

model OsItem {
  id              String    @id @default(uuid())
  ordemServicoId  String    @map("ordem_servico_id")
  grupoId         String?   @map("grupo_id")
  tipo            TipoOsItem
  produtoId       String?   @map("produto_id")       // se PECA
  tipoServicoId   String?   @map("tipo_servico_id")  // se MAO_OBRA
  funcionarioId   String?   @map("funcionario_id")   // técnico responsável
  descricao       String    // SNAPSHOT do nome
  quantidade      Decimal   @default(1)
  precoUnitario   Decimal   @map("preco_unitario")   // SNAPSHOT do preço
  desconto        Decimal   @default(0)
  total           Decimal
  fornecidoPeloCliente Boolean @default(false) @map("fornecido_pelo_cliente")
  observacoes     String?
  createdAt       DateTime  @default(now()) @map("created_at")

  ordemServico    OrdemServico  @relation(fields: [ordemServicoId], references: [id])
  grupo           OsGrupo?      @relation(fields: [grupoId], references: [id])
  produto         Produto?      @relation(fields: [produtoId], references: [id])
  funcionario     Funcionario?  @relation(fields: [funcionarioId], references: [id])

  @@map("os_itens")
}

enum TipoOsItem { PECA MAO_OBRA }

// ============================================
// CHECKLIST / DVI
// ============================================

model ChecklistTemplate {
  id        String    @id @default(uuid())
  nome      String    // "Entrada Padrão", "Saída", "Inspeção Completa"
  tipo      TipoChecklist
  ativo     Boolean   @default(true)
  createdAt DateTime  @default(now()) @map("created_at")

  itens     ChecklistTemplateItem[]
  instancias Checklist[]

  @@map("checklist_templates")
}

enum TipoChecklist { ENTRADA SAIDA DVI INSPECAO }

model ChecklistTemplateItem {
  id          String  @id @default(uuid())
  templateId  String  @map("template_id")
  categoria   String  // "Freios", "Pneus", "Fluidos", "Iluminação"
  descricao   String  // "Espessura do disco dianteiro", "Nível do óleo"
  tipo        TipoItemChecklist @default(SEMAFORO)
  obrigatorio Boolean @default(false)
  ordem       Int     @default(0)

  template    ChecklistTemplate @relation(fields: [templateId], references: [id])

  @@map("checklist_template_itens")
}

enum TipoItemChecklist { SEMAFORO TEXTO NUMERO FOTO ASSINATURA }

model Checklist {
  id            String    @id @default(uuid())
  ordemServicoId String   @unique @map("ordem_servico_id")
  templateId    String    @map("template_id")
  tipo          TipoChecklist
  assinaturaUrl String?   @map("assinatura_url") // URL no R2
  concluidoEm  DateTime? @map("concluido_em")
  createdAt     DateTime  @default(now()) @map("created_at")
  createdBy     String?   @map("created_by")

  ordemServico  OrdemServico @relation(fields: [ordemServicoId], references: [id])
  template      ChecklistTemplate @relation(fields: [templateId], references: [id])
  respostas     ChecklistResposta[]

  @@map("checklists")
}

model ChecklistResposta {
  id            String  @id @default(uuid())
  checklistId   String  @map("checklist_id")
  itemDescricao String  @map("item_descricao") // snapshot do template
  categoria     String
  status        StatusSemaforo? // para tipo SEMAFORO
  valor         String?         // para tipo TEXTO/NUMERO
  observacao    String?
  fotos         String[]        // URLs no R2

  checklist     Checklist @relation(fields: [checklistId], references: [id])

  @@map("checklist_respostas")
}

enum StatusSemaforo { OK ATENCAO CRITICO }

// ============================================
// DIAGNÓSTICO IA
// ============================================

model DiagnosticoIa {
  id              String    @id @default(uuid())
  ordemServicoId  String    @map("ordem_servico_id")
  dtcs            String[]  // códigos DTC informados
  sintomas        String?
  historico       Json      // array de mensagens { role, content, timestamp }
  status          StatusDiagnostico @default(EM_ANDAMENTO)
  createdAt       DateTime  @default(now()) @map("created_at")
  updatedAt       DateTime  @updatedAt @map("updated_at")
  createdBy       String    @map("created_by")

  ordemServico    OrdemServico @relation(fields: [ordemServicoId], references: [id])

  @@map("diagnosticos_ia")
}

enum StatusDiagnostico { EM_ANDAMENTO CONCLUIDO }

// ============================================
// USUÁRIOS (dentro do tenant)
// ============================================

model Usuario {
  id            String    @id @default(uuid())
  clerkId       String    @unique @map("clerk_id")
  nome          String
  email         String    @unique
  role          Role
  funcionarioId String?   @unique @map("funcionario_id")
  ativo         Boolean   @default(true)
  createdAt     DateTime  @default(now()) @map("created_at")
  updatedAt     DateTime  @updatedAt @map("updated_at")

  funcionario   Funcionario? @relation(fields: [funcionarioId], references: [id])

  @@map("usuarios")
}

enum Role { OWNER MANAGER RECEPTIONIST MECHANIC CUSTOMER }

// ============================================
// CONFIGURAÇÕES DO TENANT
// ============================================

model Configuracao {
  id              String  @id @default(uuid())
  nomeOficina     String  @map("nome_oficina")
  cnpj            String?
  telefone        String?
  email           String?
  endereco        Json?
  logoUrl         String? @map("logo_url")
  valorHoraPadrao Decimal? @map("valor_hora_padrao")
  whatsappToken   String? @map("whatsapp_token")
  updatedAt       DateTime @updatedAt @map("updated_at")
  updatedBy       String?  @map("updated_by")

  @@map("configuracoes")
}
```

---

## Diagrama de Relações (resumido)

```
Cliente ──< Veiculo ──< OrdemServico >── OsGrupo ──< OsItem >── Produto
                              │                                └── Funcionario
                              │
                              ├── Checklist ──< ChecklistResposta
                              ├── Alocacao >── Vaga
                              │               └── Funcionario
                              └── DiagnosticoIa

Estoque: Produto ──< MovimentacaoEstoque
         Produto >── Fornecedor (via ProdutoFornecedor)
         PedidoCompra >── Fornecedor
         PedidoCompra ──< PedidoCompraItem >── Produto

Serviços: TipoServico ──< Tempario
          TipoServico ──< OsItem (via snapshot)
```

---

---
# MOD-01 — Core Cadastros

> **Dependências:** Foundation (auth, multitenancy, convenções)  
> **Bloqueado por:** Nenhum — primeiro módulo a implementar  
> **Bloqueia:** Todos os outros módulos

---

## spec.md — Regras de Negócio

### Cliente
- Cliente pode ser PF (CPF) ou PJ (CNPJ)
- Um cliente pode ter N veículos
- Documento (CPF/CNPJ) deve ser validado em formato, não em unicidade (cliente pode ter cadastro duplicado por erro — alertar mas não bloquear)
- Deletar cliente: soft delete apenas se não houver OS ativa vinculada. Se houver, retornar `BUSINESS_RULE` com mensagem explicativa
- Busca: por nome, documento, telefone, e-mail, placa de qualquer veículo vinculado

### Veículo
- Placa deve ser única no tenant (formato brasileiro: ABC-1234 ou Mercosul ABC1D23)
- KM deve ser atualizado a cada OS: ao abrir OS informar km atual; ao fechar OS o km do veículo é atualizado
- `dadosTecnicos` (JSON) é populado pelo MOD-09 (Pesquisa Veículo) via job assíncrono — não é obrigatório no cadastro
- Um veículo sem cliente é inválido — sempre vinculado

### Funcionário
- Especialidades são tags livres do enum definido (mas podem adicionar custom)
- `tipoComissao`: PERCENTUAL (% sobre mão de obra que executou) ou VALOR_FIXO (por OS concluída)
- Funcionário inativo não pode ser alocado a novas OS
- Funcionário com `role = MECHANIC` no sistema de usuários deve ter um `funcionario` vinculado obrigatoriamente

### Fornecedor
- Cadastro simples, sem validações críticas além de nome obrigatório
- Um fornecedor pode fornecer N produtos (via ProdutoFornecedor)

---

## api.md — Rotas

### Clientes

```
GET    /api/v1/clientes              → lista paginada
POST   /api/v1/clientes              → criar
GET    /api/v1/clientes/:id          → detalhes + veículos
PUT    /api/v1/clientes/:id          → atualizar
DELETE /api/v1/clientes/:id          → soft delete (verificar OS ativas)
GET    /api/v1/clientes/:id/historico → OS históricas do cliente
```

### Veículos

```
GET    /api/v1/veiculos              → lista paginada (filtro: clienteId, placa)
POST   /api/v1/veiculos              → criar (requer clienteId)
GET    /api/v1/veiculos/:id          → detalhes + histórico OS
PUT    /api/v1/veiculos/:id          → atualizar
DELETE /api/v1/veiculos/:id          → soft delete (verificar OS ativas)
POST   /api/v1/veiculos/:id/pesquisar → trigger pesquisa placa (BullMQ) → { jobId }
```

### Funcionários

```
GET    /api/v1/funcionarios          → lista paginada (filtro: ativo, especialidade)
POST   /api/v1/funcionarios          → criar
GET    /api/v1/funcionarios/:id      → detalhes + produtividade resumida
PUT    /api/v1/funcionarios/:id      → atualizar
DELETE /api/v1/funcionarios/:id      → soft delete (verificar OS ativas)
GET    /api/v1/funcionarios/:id/comissoes?mes=2024-12 → comissões do período
```

### Fornecedores

```
GET    /api/v1/fornecedores          → lista paginada
POST   /api/v1/fornecedores          → criar
GET    /api/v1/fornecedores/:id      → detalhes
PUT    /api/v1/fornecedores/:id      → atualizar
DELETE /api/v1/fornecedores/:id      → soft delete
```

### Zod Schemas (em /packages/shared/schemas/cadastros.schema.ts)

```typescript
import { z } from 'zod';

export const ClienteSchema = z.object({
  tipo: z.enum(['PF', 'PJ']).default('PF'),
  nome: z.string().min(2).max(150),
  documento: z.string().optional(),
  email: z.string().email().optional().or(z.literal('')),
  telefone: z.string().optional(),
  whatsapp: z.string().optional(),
  endereco: z.object({
    logradouro: z.string().optional(),
    numero: z.string().optional(),
    bairro: z.string().optional(),
    cidade: z.string().optional(),
    uf: z.string().length(2).optional(),
    cep: z.string().optional(),
  }).optional(),
  observacoes: z.string().optional(),
});

export const VeiculoSchema = z.object({
  clienteId: z.string().uuid(),
  placa: z.string().regex(/^[A-Z]{3}[0-9]{1}[A-Z0-9]{1}[0-9]{2}$|^[A-Z]{3}-[0-9]{4}$/, 'Placa inválida'),
  chassi: z.string().optional(),
  renavam: z.string().optional(),
  marca: z.string().min(1),
  modelo: z.string().min(1),
  ano: z.number().int().min(1900).max(new Date().getFullYear() + 1),
  cor: z.string().optional(),
  km: z.number().int().min(0).default(0),
  combustivel: z.string().optional(),
});

export const FuncionarioSchema = z.object({
  nome: z.string().min(2).max(150),
  documento: z.string().optional(),
  email: z.string().email().optional().or(z.literal('')),
  telefone: z.string().optional(),
  especialidades: z.array(z.string()).default([]),
  tipoComissao: z.enum(['PERCENTUAL', 'VALOR_FIXO']).default('PERCENTUAL'),
  percentualComissao: z.number().min(0).max(1).optional(),
  valorHora: z.number().positive().optional(),
});

export const FornecedorSchema = z.object({
  nome: z.string().min(2).max(150),
  documento: z.string().optional(),
  email: z.string().email().optional().or(z.literal('')),
  telefone: z.string().optional(),
  contato: z.string().optional(),
});
```

---

## ui.md — Interface

### Páginas

**`/clientes`** — DataGrid com colunas: Nome, Documento, Telefone, Qtd Veículos, Ações  
**`/clientes/novo`** — Formulário cliente + opção de já adicionar veículo  
**`/clientes/:id`** — Perfil do cliente: dados + lista de veículos + últimas OS (timeline)  
**`/veiculos`** — DataGrid com colunas: Placa, Marca/Modelo, Ano, Cliente, KM, Ações  
**`/veiculos/:id`** — Perfil do veículo: dados técnicos (se pesquisado) + histórico de OS  
**`/funcionarios`** — DataGrid com status ativo/inativo, especialidades como chips  
**`/funcionarios/:id`** — Perfil com gráfico de produtividade mensal e comissões  
**`/fornecedores`** — DataGrid simples  

### Componentes específicos

**`<VeiculoCard />`** — card compacto usado em busca rápida e seleção em OS (placa em destaque, marca/modelo/ano abaixo)  
**`<ClienteSearch />`** — autocomplete que busca por nome, documento ou placa do veículo  
**`<EspecialidadeChip />`** — chip colorido por categoria de especialidade  
**`<StatusFuncionario />`** — badge ativo/inativo com cor  

### Estados de UI obrigatórios

Todo DataGrid deve ter:
- Estado de loading (Skeleton rows)
- Estado vazio (ilustração + CTA "Cadastrar primeiro X")
- Estado de erro (Alert com botão retry)
- Busca com debounce 300ms
- Confirmação de exclusão (Dialog com aviso sobre soft delete)

---

## data.md — Dados de Seed para Desenvolvimento

```typescript
// seed/tenant-defaults.ts
export async function seedTenantDefaults(prisma: PrismaClient) {
  // Tipos de serviço padrão para nova oficina
  const tiposServico = [
    { nome: 'Troca de Óleo e Filtro', categoria: 'LUBRIFICACAO' },
    { nome: 'Revisão de Freios', categoria: 'FREIOS' },
    { nome: 'Alinhamento', categoria: 'SUSPENSAO' },
    { nome: 'Balanceamento', categoria: 'SUSPENSAO' },
    { nome: 'Troca de Correia Dentada', categoria: 'MOTOR' },
    { nome: 'Diagnóstico Eletrônico (Scanner)', categoria: 'OUTROS' },
    { nome: 'Revisão Completa', categoria: 'REVISAO' },
  ];

  await prisma.tipoServico.createMany({ data: tiposServico, skipDuplicates: true });

  // Template de checklist de entrada padrão
  const template = await prisma.checklistTemplate.create({
    data: {
      nome: 'Checklist de Entrada Padrão',
      tipo: 'ENTRADA',
    },
  });

  const itensChecklist = [
    { categoria: 'Documentação', descricao: 'CRV/CRLV presente', tipo: 'SEMAFORO', ordem: 1 },
    { categoria: 'Carroceria', descricao: 'Amassados/Arranhões laterais', tipo: 'SEMAFORO', ordem: 2 },
    { categoria: 'Carroceria', descricao: 'Para-choques dianteiro', tipo: 'SEMAFORO', ordem: 3 },
    { categoria: 'Pneus', descricao: 'Calibragem dianteira', tipo: 'NUMERO', ordem: 4 },
    { categoria: 'Pneus', descricao: 'Calibragem traseira', tipo: 'NUMERO', ordem: 5 },
    { categoria: 'Fluidos', descricao: 'Nível de óleo do motor', tipo: 'SEMAFORO', ordem: 6 },
    { categoria: 'Fluidos', descricao: 'Nível do líquido de arrefecimento', tipo: 'SEMAFORO', ordem: 7 },
    { categoria: 'Combustível', descricao: 'Nível de combustível', tipo: 'TEXTO', ordem: 8 },
    { categoria: 'Itens do Cliente', descricao: 'Objetos de valor no interior', tipo: 'TEXTO', ordem: 9 },
    { categoria: 'Fotos', descricao: 'Fotos gerais de entrada', tipo: 'FOTO', ordem: 10 },
  ];

  await prisma.checklistTemplateItem.createMany({
    data: itensChecklist.map(i => ({ ...i, templateId: template.id })),
  });
}
```

---

## Instrução para o agente ao iniciar este módulo

```
Leia na seguinte ordem:
1. /specs/MASTER_SPEC.md
2. /specs/skills/GLOBAL_SKILL.md
3. /specs/foundation/multitenancy.md
4. /specs/foundation/auth-rbac.md
5. /specs/foundation/api-conventions.md
6. /specs/foundation/data-model.md
7. /specs/modules/01-core-cadastros/ (todos os arquivos)

Tarefa: Implementar o MOD-01 completo.
Ordem de execução:
1. Gerar schema.prisma com as entidades deste módulo
2. Gerar schemas Zod em /packages/shared/schemas/cadastros.schema.ts
3. Implementar ClienteService, VeiculoService, FuncionarioService, FornecedorService
4. Implementar rotas Fastify para cada entidade
5. Implementar hooks React Query (useClientes, useVeiculo, etc.)
6. Implementar páginas e componentes MUI conforme ui.md
7. Implementar seed de dados padrão

Não implementar nada relacionado a OS, Estoque, Pátio ou outros módulos.
Ao terminar, rodar o checklist da GLOBAL_SKILL.md antes de considerar concluído.
```

---

---
# GLOBAL_SKILL.md — Skill Raiz do Agente

> **Leitura obrigatória** antes de qualquer geração de código neste projeto.  
> Esta skill define as regras que nunca devem ser violadas, independentemente do módulo em execução.

---

## Identidade do Projeto

Sistema SaaS de gestão de oficina mecânica.  
Stack: React 18 + Vite + TypeScript + MUI v6 + Fastify + Prisma + PostgreSQL + Redis.  
Multi-tenant: schema por tenant. Nunca usar `tenant_id` em tabelas de negócio.  
Leia `MASTER_SPEC.md` para contexto completo antes de iniciar qualquer tarefa.

---

## Regra #1 — Resolução de Tenant (NUNCA VIOLAR)

Toda rota de API que acessa dados de negócio DEVE resolver o tenant antes de qualquer query.

```typescript
// fastify/middleware/tenant.middleware.ts
import { FastifyRequest, FastifyReply } from 'fastify';
import { getPrismaClient } from '@/lib/prisma-tenant';

declare module 'fastify' {
  interface FastifyRequest {
    tenantSchema: string;
    prisma: ReturnType<typeof getPrismaClient>;
  }
}

export async function tenantMiddleware(req: FastifyRequest, reply: FastifyReply) {
  // Tenant resolvido via JWT claim ou subdomínio
  const tenantSchema = req.user?.tenantSchema;
  if (!tenantSchema) {
    return reply.status(401).send({ error: 'Tenant não identificado' });
  }
  req.tenantSchema = tenantSchema;
  req.prisma = getPrismaClient(tenantSchema);
}
```

```typescript
// lib/prisma-tenant.ts
import { PrismaClient } from '@prisma/client';

const clientCache = new Map<string, PrismaClient>();

export function getPrismaClient(schema: string): PrismaClient {
  if (clientCache.has(schema)) return clientCache.get(schema)!;

  const client = new PrismaClient({
    datasourceUrl: process.env.DATABASE_URL,
  });

  // Executa SET search_path antes de toda query
  const proxied = client.$extends({
    query: {
      $allOperations: async ({ args, query }) => {
        await client.$executeRawUnsafe(`SET search_path TO "${schema}"`);
        return query(args);
      },
    },
  }) as unknown as PrismaClient;

  clientCache.set(schema, proxied);
  return proxied;
}
```

**Uso nas rotas:**
```typescript
// O prisma já está resolvido no req após o middleware
fastify.get('/os', { preHandler: [tenantMiddleware, authMiddleware] }, async (req) => {
  const ordens = await req.prisma.ordemServico.findMany();
  return ordens;
});
```

---

## Regra #2 — Estrutura de Pastas

```
/
├── apps/
│   ├── web/                    # Frontend React + Vite
│   │   ├── src/
│   │   │   ├── pages/          # Uma pasta por módulo
│   │   │   ├── components/     # Componentes reutilizáveis
│   │   │   ├── hooks/          # Custom hooks (useOs, useEstoque...)
│   │   │   ├── services/       # Chamadas de API (axios)
│   │   │   └── store/          # Estado global mínimo (Zustand se necessário)
│   └── api/                    # Backend Fastify
│       ├── src/
│       │   ├── modules/        # Um diretório por módulo
│       │   │   └── os/
│       │   │       ├── os.routes.ts
│       │   │       ├── os.service.ts
│       │   │       ├── os.schema.ts   # Zod schemas
│       │   │       └── os.types.ts
│       │   ├── middleware/
│       │   ├── lib/            # prisma-tenant, redis, r2, bullmq
│       │   └── plugins/        # Fastify plugins
├── packages/
│   └── shared/
│       └── schemas/            # Zod schemas compartilhados (front + back)
│           ├── os.schema.ts
│           ├── cliente.schema.ts
│           └── index.ts
└── specs/                      # Este diretório de specs
```

---

## Regra #3 — Padrão de API (Request / Response)

### Sucesso
```typescript
// Lista com paginação
{
  data: T[],
  meta: {
    total: number,
    page: number,
    pageSize: number,
    totalPages: number
  }
}

// Item único
{ data: T }

// Mutação (create/update/delete)
{ data: T, message: string }
```

### Erro
```typescript
{
  error: {
    code: string,          // ex: 'OS_NOT_FOUND', 'VALIDATION_ERROR'
    message: string,       // mensagem legível
    details?: unknown      // Zod errors ou contexto adicional
  }
}
```

### Validação com Zod (obrigatório em toda rota)
```typescript
import { z } from 'zod';

const CreateOsSchema = z.object({
  clienteId: z.string().uuid(),
  veiculoId: z.string().uuid(),
  descricao: z.string().min(1).max(500),
  // ...
});

fastify.post('/os', {
  schema: { body: CreateOsSchema },
  preHandler: [tenantMiddleware, authMiddleware],
}, async (req) => {
  const body = CreateOsSchema.parse(req.body);
  // ...
});
```

---

## Regra #4 — Padrão de Campos em Toda Tabela

```prisma
// Toda entidade principal deve ter estes campos
model ExemploEntidade {
  id         String    @id @default(uuid())
  createdAt  DateTime  @default(now()) @map("created_at")
  updatedAt  DateTime  @updatedAt @map("updated_at")
  createdBy  String?   @map("created_by") // UUID do usuário
  updatedBy  String?   @map("updated_by")
  deletedAt  DateTime? @map("deleted_at") // soft delete
}
```

**Soft delete:** Nunca usar DELETE físico em entidades de negócio. Sempre setar `deletedAt`.  
Toda query de listagem deve incluir `where: { deletedAt: null }`.

---

## Regra #5 — IDs

- Sempre UUID v4: `@id @default(uuid())`
- Nunca auto-increment numérico em entidades de negócio
- Números sequenciais de OS (OS-0001, OS-0002) são campos separados gerados na aplicação, não o PK

---

## Regra #6 — Datas e Fuso Horário

- Banco sempre em UTC
- Frontend recebe ISO 8601 string com timezone
- Conversão para horário local do tenant feita no frontend
- Usar `date-fns` ou `dayjs` no frontend (não moment.js)

---

## Regra #7 — Componentes MUI

- Usar `Box`, `Stack`, `Grid2` para layout (não divs com CSS manual)
- Formulários com `React Hook Form` + `Controller` para integrar com MUI
- Tabelas com `DataGrid` do `@mui/x-data-grid` (já inclui paginação, sorting, filtering)
- Feedback de loading: `CircularProgress` ou skeleton (`Skeleton`)
- Feedback de erro: `Alert` ou `Snackbar`
- Nunca misturar CSS modules com MUI sx prop — usar apenas `sx` ou `styled()`

---

## Regra #8 — Preço Snapshot em OS

Ao adicionar um item (peça ou serviço) a uma OS, o preço deve ser copiado como snapshot:

```typescript
// CORRETO — preço copiado no momento da adição
await prisma.osItem.create({
  data: {
    ordemServicoId: osId,
    produtoId: produto.id,
    descricao: produto.nome,        // snapshot
    precoUnitario: produto.preco,   // snapshot — não referência
    quantidade: 2,
    tipo: 'PECA',
  }
});

// NUNCA fazer join com produto para pegar preço atual ao exibir OS histórica
```

---

## Regra #9 — Jobs Assíncronos

Operações que dependem de APIs externas (pesquisa de veículo, diagnóstico IA) devem ser enfileiradas:

```typescript
import { Queue } from 'bullmq';
import { redis } from '@/lib/redis';

export const veiculoQueue = new Queue('veiculo-pesquisa', { connection: redis });

// Na rota: enfileira e retorna jobId imediatamente
const job = await veiculoQueue.add('consultar-placa', { placa, tenantSchema });
return reply.status(202).send({ jobId: job.id });

// Frontend faz polling em GET /jobs/:id/status
```

---

## Regra #10 — Estrutura de um Módulo Completo

Ao implementar qualquer módulo, o agente deve sempre gerar nesta ordem:

1. **Schema Prisma** — modelo de dados do módulo
2. **Migration** — `prisma migrate dev --name modulo_nome`
3. **Zod schemas** — em `/packages/shared/schemas/`
4. **Service** — lógica de negócio pura (sem HTTP)
5. **Routes** — Fastify routes consumindo o service
6. **Frontend hooks** — React Query hooks (`useQuery`, `useMutation`)
7. **Frontend pages/components** — MUI components

Não pular etapas. Não gerar frontend antes do contrato de API estar definido.

---

## Checklist pré-commit (agente deve verificar)

- [ ] Toda rota tem `tenantMiddleware` no `preHandler`
- [ ] Toda rota tem `authMiddleware` no `preHandler`
- [ ] Toda rota valida input com Zod
- [ ] Queries de listagem incluem `where: { deletedAt: null }`
- [ ] Nenhuma tabela nova tem coluna `tenant_id`
- [ ] IDs são UUID, não auto-increment
- [ ] Campos `createdAt`, `updatedAt`, `createdBy`, `updatedBy`, `deletedAt` presentes
- [ ] Preços em OS são snapshots, não referências
- [ ] Operações externas estão em BullMQ, não síncronas

---

---
# skills/MODULE_SKILL.md — Template de Skill por Módulo

> Copiar este arquivo para cada novo módulo como ponto de partida.
> Substituir os placeholders por conteúdo específico do módulo.

---

## Como usar este template

Cada módulo tem sua própria skill que instrui o agente sobre o contexto específico.
A skill do módulo SEMPRE referencia a GLOBAL_SKILL antes de qualquer instrução.

```markdown
# SKILL_[NOME_MODULO].md

## Contexto
Você está implementando o [NOME_MODULO] do sistema de gestão de oficina mecânica.

## Leitura obrigatória antes de começar
1. /specs/MASTER_SPEC.md
2. /specs/skills/GLOBAL_SKILL.md
3. /specs/foundation/data-model.md
4. /specs/modules/[numero-modulo]/spec-completo.md

## Dependências já implementadas
- [Listar módulos que este depende e assumir que estão prontos]

## O que NÃO implementar nesta sessão
- [Listar módulos futuros para não antecipar código]

## Foco desta sessão
- [Descrever a tarefa específica: uma rota, uma tela, uma entidade]

## Restrições específicas deste módulo
- [Regras de negócio críticas para este módulo]

## Entregáveis esperados
- [ ] Schema Prisma (se novo modelo)
- [ ] Zod schemas
- [ ] Service
- [ ] Rotas Fastify
- [ ] React Query hooks
- [ ] Páginas/componentes MUI
```

---

# skills/SKILL_DASHBOARD.md

## Contexto
Implementação do MOD-07 — Dashboard Operacional e Gerencial.

## Leitura obrigatória
1. /specs/MASTER_SPEC.md
2. /specs/skills/GLOBAL_SKILL.md
3. /specs/foundation/data-model.md
4. /specs/modules/07-dashboard/spec-completo.md

## Dependências já implementadas
MOD-01 (cadastros), MOD-02 (pátio), MOD-03 (estoque), MOD-04 (serviços), MOD-05 (OS), MOD-06 (checklist)

## Não há novas tabelas neste módulo
O dashboard é 100% read — usa queries agregadas nas tabelas existentes.
Não criar nenhuma nova tabela ou migration.

## Foco
Endpoints de agregação + componentes Recharts no frontend.

## Restrições
- Todas as queries devem ter índice ou ser eficientes (usar CTEs no Postgres)
- Dados do dashboard gerencial só para roles: owner, manager
- Dados do dashboard operacional para: owner, manager, receptionist, mechanic (view limitada)
- Cache de 1 minuto no Redis para KPIs financeiros pesados

## KPIs — Dashboard Operacional (tempo real, sem cache)
```typescript
// GET /api/v1/dashboard/operacional
{
  patioStatus: {
    totalVagas: number,
    ocupadas: number,
    livres: number,
    reservadas: number,
    vagas: VagaComOs[]  // estado atual de cada vaga
  },
  osAtivas: {
    total: number,
    abertas: number,
    emExecucao: number,
    aguardandoPeca: number,
    prontas: number,     // prontas para entrega
  },
  alertasEstoque: {
    itensCriticos: number,  // abaixo do estoque mínimo
    produtos: ProdutoAlerta[]
  },
  tecnicosAtivos: {
    total: number,
    emServico: number,
    tecnicos: FuncionarioStatus[]
  }
}
```

## KPIs — Dashboard Gerencial (cache 1min)
```typescript
// GET /api/v1/dashboard/gerencial?periodo=hoje|semana|mes|personalizado&de=&ate=
{
  faturamento: {
    total: number,
    pecas: number,
    maoObra: number,
    variacaoPercentual: number  // vs período anterior
  },
  ticketMedio: number,
  totalOs: {
    abertas: number,
    concluidas: number,
    canceladas: number
  },
  topServicos: { nome: string, quantidade: number, receita: number }[],
  receitaPorDia: { data: string, valor: number }[],  // para gráfico de linha
  osConcluidasPorTecnico: { nome: string, quantidade: number, receita: number }[]
}
```

## Componentes Frontend
- `<DashboardOperacional />` — grid de cards em tempo real (polling 30s via React Query)
- `<PatioVisual />` — kanban visual das vagas com status colorido
- `<DashboardGerencial />` — KPIs financeiros + gráficos Recharts
- `<KpiCard />` — card reutilizável (valor, label, variação percentual, ícone)
- `<OsStatusBadge />` — badge colorido por status da OS

---

# Stubs dos demais módulos (expandir conforme implementação)

## MOD-02 — Pátio (stub)
Ver /specs/modules/02-patio/ quando for implementar.
Foco: CRUD de Vagas + Alocação em tempo real + visão Kanban do pátio.
Depende de: MOD-01

## MOD-03 — Estoque (stub)
Ver /specs/modules/03-estoque/ quando for implementar.
Foco: Produto, MovimentacaoEstoque, PontoDeReposicao, PedidoCompra.
Alerta automático quando estoque < estoqueMinimo.
Depende de: MOD-01 (Fornecedor)

## MOD-04 — Serviços (stub)
Ver /specs/modules/04-servicos/ quando for implementar.
Foco: TipoServico por categoria + Tempario por marca/modelo/ano.
Depende de: MOD-01

## MOD-05 — Ordem de Serviço (stub)
Ver /specs/modules/05-os/ quando for implementar.
MÓDULO CRÍTICO — maior complexidade do sistema.
Foco: OS com grupos, itens snapshot, status machine, geração de PDF, cálculo de comissão.
Depende de: MOD-01, MOD-02, MOD-03, MOD-04

## MOD-06 — Checklist / DVI (stub)
Ver /specs/modules/06-checklist/ quando for implementar.
Foco: Templates configuráveis + instância por OS + fotos no R2 + assinatura digital.
Depende de: MOD-05

## MOD-08 — Relatórios (stub)
Ver /specs/modules/08-relatorios/ quando for implementar.
Foco: Queries agregadas PostgreSQL (CTEs) + exportação PDF e CSV.
Sem novas tabelas — apenas leitura.
Relatórios: produtividade técnico, faturamento, estoque, clientes inativos.
Depende de: Todos os módulos anteriores

## MOD-09 — Pesquisa de Veículo (stub)
Ver /specs/modules/09-pesquisa-veiculo/ quando for implementar.
Foco: Job BullMQ que consulta API (FIPE, Detran) e popula dadosTecnicos no Veículo.
Retorna: tabela FIPE, chassi, motor, cilindradas, óleo, plano de revisão, torque.
Independente — pode ser implementado em paralelo com MOD-06+.

## MOD-10 — Diagnóstico IA (stub)
Ver /specs/modules/10-diagnostico-ia/ quando for implementar.
Foco: Chat contextualizado com Claude claude-sonnet-4-20250514 + input de DTCs e fotos.
Sistema prompt inclui dados completos do veículo + histórico de OS + dadosTecnicos.
BullMQ para análises longas. Streaming de resposta via SSE.
Depende de: MOD-05, MOD-09

## MOD-11 — CRM & Retenção (stub)
Ver /specs/modules/11-crm/ quando for implementar.
Foco: Portal cliente (Next.js separado ou rota pública), lembretes automáticos, WhatsApp API.
Jobs BullMQ para envio de mensagens agendadas.
Depende de: MOD-05 (histórico OS), MOD-01 (cliente/veículo)

## MOD-12 — Fiscal (TBD)
Emissão NF-e. Tecnologia a definir (Nuvem Fiscal ou eNotas).
Não iniciar sem definição da tecnologia de emissor.

## MOD-13 — Financeiro (TBD)
Conciliação bancária, DRE, fluxo de caixa.
Não iniciar sem definição do escopo financeiro completo.

---