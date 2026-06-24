# Infraestrutura e Resiliência

> Estas tarefas não adicionam funcionalidades visíveis ao usuário mas são pré-requisito  
> para que o sistema funcione corretamente em produção com múltiplos tenants.

---

## INFRA-001 — Health Check e Readiness Probe

**Arquivo:** `apps/api/src/modules/health/` (criar) + `apps/api/src/server.ts`  
**Prioridade:** Alta — necessário para deploy em Railway/Render

### Contexto
A API não tem endpoint de saúde. Railway e Render usam health checks para reiniciar instâncias com falha e garantir que novas deploys só recebam tráfego quando prontas.

### Critério de aceite

**GET /health** (liveness probe — sempre responde rapidamente)
```json
{
  "status": "ok",
  "version": "1.0.0",
  "uptime": 3600,
  "timestamp": "2026-06-23T00:00:00Z"
}
```

**GET /ready** (readiness probe — verifica dependências)
```json
{
  "status": "ok" | "degraded",
  "checks": {
    "database": "ok" | "error",
    "redis": "ok" | "error"
  }
}
```
- DEVE retornar 200 quando tudo ok, 503 quando degraded
- NÃO DEVE requerer autenticação (rotas públicas)
- DEVE ter timeout máximo de 2s por check

---

## INFRA-002 — Structured Logging com Correlation ID

**Arquivo:** `apps/api/src/plugins/request-context.plugin.ts` (criar)  
**Prioridade:** Alta — debug impossível em produção sem isso

### Contexto
Os logs atuais do Fastify (pino) não incluem um identificador de request. Em produção com múltiplos tenants fazendo requests simultâneos, é impossível correlacionar logs de uma mesma requisição.

### Critério de aceite
- DEVE gerar `requestId` (UUID v4) para cada request
- DEVE incluir no log de cada request: `requestId`, `tenantSchema`, `userId`, `method`, `url`, `statusCode`, `durationMs`
- DEVE retornar `X-Request-Id: <uuid>` no header de toda resposta
- DEVE ser o primeiro plugin registrado após o error handler

### Implementação sugerida
```typescript
// plugins/request-context.plugin.ts
fastify.addHook('onRequest', async (req, reply) => {
  const requestId = crypto.randomUUID();
  req.log = req.log.child({ requestId });
  reply.header('X-Request-Id', requestId);
});
```

---

## INFRA-003 — LRU Cache com Limite no getPrismaClient

**Arquivo:** `apps/api/src/lib/prisma-tenant.ts`  
**Prioridade:** Alta — risco de vazamento de conexões em produção

### Contexto
O `clientCache` atual é um `Map` sem limite. Com centenas de tenants ativos, cada um com seu próprio `PrismaClient` (que mantém um pool de conexões), o servidor vai esgotar conexões do PostgreSQL e memória.

### Critério de aceite
- DEVE limitar o cache a no máximo 50 clientes simultâneos (configurável via env `PRISMA_TENANT_CACHE_SIZE`)
- DEVE chamar `prisma.$disconnect()` ao evictar uma entrada do cache
- DEVE usar estratégia LRU (Least Recently Used)
- NÃO DEVE usar biblioteca externa pesada — implementação simples de Map com controle de ordem é suficiente

### Implementação sugerida
```typescript
// Usar o pacote 'lru-cache' (já comum em projetos Node) ou implementar LRU com Map nativo
import { LRUCache } from 'lru-cache';

const clientCache = new LRUCache<string, PrismaClient>({
  max: Number(process.env.PRISMA_TENANT_CACHE_SIZE ?? 50),
  dispose: (client) => { client.$disconnect(); },
});
```

---

## INFRA-004 — Enforcement de Limites de Plano por Tenant

**Arquivo:** `apps/api/src/middleware/plan-limits.middleware.ts` (criar)  
**Prioridade:** Média — pré-requisito para monetização

### Contexto
O schema `platform.Plano` define `limiteOs` (OS por mês) e `limiteUsers`, mas nenhuma rota verifica esses limites. Um tenant pode criar OS e usuários ilimitadamente independente do plano contratado.

### Critério de aceite
- DEVE verificar `limiteOs` antes de `POST /api/v1/os` — contar OS abertas no mês corrente
- DEVE verificar `limiteUsers` antes de criar novo usuário no tenant
- DEVE retornar `422 BUSINESS_RULE` com `code: "PLAN_LIMIT_REACHED"` e mensagem indicando o plano atual e o limite
- DEVE cachear o resultado da verificação no Redis por 5 minutos (evitar query ao platform DB em todo create de OS)
- DEVE ser um middleware reutilizável: `requirePlanLimit('os')` | `requirePlanLimit('users')`

---

## INFRA-005 — Rate Limit de Diagnóstico IA por Tenant

**Arquivo:** `apps/api/src/modules/diagnostico/diagnostico.routes.ts`  
**Prioridade:** Média — risco de custo descontrolado

### Contexto
Cada chamada ao endpoint de diagnóstico IA faz uma requisição à API Anthropic com custo por token. Não há limite por tenant além do global de 300 req/min. Um único tenant pode gerar custos desproporcionais.

### Critério de aceite
- DEVE limitar a 50 diagnósticos por tenant por dia (configurável via env `IA_DAILY_LIMIT`)
- DEVE usar Redis para contagem: chave `ia:limit:{tenantSchema}:{date}` com TTL de 24h
- DEVE retornar `429 Too Many Requests` com `error.code = "IA_LIMIT_REACHED"` e `Retry-After` header
- DEVE incluir o consumo atual no response do endpoint: `{ jobId, consumoHoje: 12, limiteHoje: 50 }`
- DEVE expor endpoint `GET /api/v1/diagnostico/uso` para o dashboard gerencial

---

## INFRA-006 — provisionTenant Assíncrono via BullMQ

**Arquivo:** `apps/api/src/lib/tenant-provisioner.ts` + novo job  
**Prioridade:** Média — o fluxo atual bloqueia e não tem retry

### Contexto
O `provisionTenant` usa `execSync('prisma migrate deploy')`, que: (1) bloqueia o event loop da API durante toda a execução, (2) não tem retry em caso de falha, (3) pode deixar o tenant em estado inconsistente se falhar no meio.

### Critério de aceite
- DEVE mover o provisionamento para um job BullMQ (`tenant-provisioning` queue)
- DEVE ter endpoint `GET /platform/tenants/:id/status` retornando `PENDING | RUNNING | READY | FAILED`
- DEVE ter retry automático em caso de falha (máximo 3 tentativas com backoff exponencial)
- DEVE enviar webhook ou notificação quando provisionamento concluir
- DEVE executar as etapas em ordem: criar schema → migrate → seed → marcar READY

---

## INFRA-007 — Seed de Dados de Desenvolvimento

**Arquivo:** `apps/api/src/database/seed-dev.ts` (criar)  
**Prioridade:** Alta — testes E2E dependem de dados existentes

### Contexto
Não há dados consistentes de desenvolvimento. Os testes Playwright falham em parte porque a listagem está vazia. O seed de produção (`seedTenantDefaults`) cria apenas tipos de serviço e template de checklist — não cria entidades de negócio.

### Critério de aceite
- DEVE criar os seguintes dados no schema de desenvolvimento (`oficina_dev`):
  - 5 clientes (mix de PF e PJ)
  - 3 veículos (vinculados a clientes diferentes)
  - 2 funcionários (um mecânico, um recepcionista)
  - 10 produtos em estoque (com `estoque > estoqueMinimo` e 2 abaixo do mínimo para testar alertas)
  - 3 OS em diferentes status: `ABERTA`, `EM_EXECUCAO`, `ENTREGUE`
  - 1 vaga de pátio ocupada, 2 livres
- DEVE ser idempotente (rodar múltiplas vezes sem duplicar dados)
- DEVE registrar script no `package.json` como `"db:seed:dev": "tsx src/database/seed-dev.ts"`

---

## INFRA-008 — Índices de Banco para Queries de Listagem

**Arquivo:** `apps/api/prisma/schema.prisma` + nova migration  
**Prioridade:** Média — performance em produção com centenas de OS por tenant

### Contexto
As queries de listagem incluem filtros frequentes (status, deleted_at, cliente_id) sem índices declarados além das PKs. Em um tenant com 10.000+ OS, essas queries farão full table scan.

### Índices a adicionar
```prisma
model OrdemServico {
  @@index([status, deletedAt])        // filtrar por status ativo
  @@index([clienteId])                // listar OS de um cliente
  @@index([veiculoId])                // listar OS de um veículo
  @@index([createdAt])                // ordenação padrão
}

model Produto {
  @@index([estoque, estoqueMinimo])   // alertas de estoque baixo
  @@index([deletedAt])                // excluir soft-deleted
}

model Cliente {
  @@index([nome])                     // busca textual por nome
  @@index([deletedAt])
}

model MovimentacaoEstoque {
  @@index([produtoId, createdAt])     // histórico por produto
}

model OsItem {
  @@index([ordemServicoId])           // itens de uma OS
}
```

- DEVE gerar migration com `prisma migrate dev --name add_performance_indexes`
- DEVE verificar se índices de texto (nome, busca) beneficiam de `GIN` index com `pg_trgm` para busca parcial

---

## INFRA-009 — Resolução Dual de Tenant (JWT Claim + Subdomínio)

**Arquivo:** `apps/api/src/middleware/tenant.middleware.ts`  
**Prioridade:** Baixa — necessário para deploy em produção com subdomínios reais

### Contexto
O `tenant.middleware.ts` resolve tenant apenas via `req.user?.tenantSchema` (claim do JWT). A spec de multitenancy define subdomínio como estratégia (`oficina-do-joao.sistema.com.br → schema oficina_do_joao`). O `tenant-host.ts` já tem `resolveSchemaFromHost()` implementado mas não está integrado ao middleware.

### Critério de aceite
- DEVE tentar resolver tenant via JWT claim primeiro
- DEVE fazer fallback para resolução por subdomínio se o claim estiver ausente
- DEVE validar que o schema resolvido existe no banco antes de prosseguir (consulta rápida ao `platform.tenants`)
- DEVE cachear o resultado da validação no Redis por 5 minutos
- NÃO DEVE permitir que um token com `tenantSchema = X` acesse dados do schema `Y` resolvido por subdomínio
