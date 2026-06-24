# Qualidade, Testes e DevOps

> Estas tarefas garantem que o projeto possa crescer sem acumular débito oculto.  
> A maioria não entrega feature nova — entrega confiança para mudar o código existente.

---

## QUAL-001 — Atualizar Node.js de v18 para v20+ LTS

**Arquivo:** `.nvmrc` (criar) + `package.json` (engines) + Dockerfile (se existir)  
**Urgência:** Alta — Node.js v18 entrou em End-of-Life em Abril de 2025

### Contexto
O QA identificou `v18.20.5` em execução. A MASTER_SPEC define `v20+ LTS`. Node v18 não recebe mais patches de segurança.

### Critério de aceite
- DEVE criar arquivo `.nvmrc` na raiz com conteúdo `20` (ou `22` LTS)
- DEVE adicionar `"engines": { "node": ">=20.0.0" }` no `package.json` raiz
- DEVE verificar compatibilidade: rodar `npm install` e suite de testes completa no Node 20/22
- DEVE atualizar CI/CD (quando existir) para usar `node: 20` na matrix

---

## QUAL-002 — Testes de Integração — Máquina de Estados da OS

**Arquivo:** `apps/api/src/modules/os/__tests__/os.state-machine.test.ts` (criar)  
**Framework:** Vitest + banco PostgreSQL de teste (schema isolado por test run)  
**Urgência:** Alta — módulo mais crítico do sistema sem cobertura de testes

### Contexto
O `OsService` gerencia a máquina de estados mais complexa do sistema. Side-effects ao fechar OS (baixa de estoque, cálculo de comissão, atualização de KM do veículo) não têm cobertura de testes. Um bug nessa área causa danos financeiros reais.

### Testes a implementar

**Máquina de estados (transições)**
- [ ] Todas as transições válidas passam sem erro
- [ ] Transição inválida lança `BusinessRuleError` com mensagem descritiva
- [ ] Estados terminais (ENTREGUE, CANCELADA) não aceitam nenhuma transição

**Side-effects ao entregar OS (PRONTA → ENTREGUE)**
- [ ] Estoque é baixado para cada item do tipo PECA
- [ ] Falha com `BusinessRuleError` se estoque insuficiente para qualquer peça
- [ ] KM do veículo é atualizado para `kmSaida` da OS
- [ ] `Comissao` é criada para cada técnico com itens de MAO_OBRA
- [ ] `MovimentacaoEstoque` do tipo SAIDA é criada com `osId` correto

**Snapshot de preço**
- [ ] Alterar preço de produto após adicionar à OS não altera `precoUnitario` do OsItem
- [ ] Total da OS é calculado sobre os preços snapshot, não os atuais

### Setup sugerido
```typescript
// vitest.config.ts — usar banco de teste separado
// beforeEach: criar schema de teste com nome único (schema_test_{uuid})
// afterEach: DROP SCHEMA schema_test_{uuid} CASCADE
```

---

## QUAL-003 — Testes de Integração — Provisionamento de Tenant

**Arquivo:** `apps/api/src/__tests__/tenant-provisioning.test.ts` (criar)  
**Urgência:** Média — fluxo crítico de onboarding nunca testado em integração

### Contexto
O `provisionTenant` cria um schema PostgreSQL, roda migrações e executa seed. Nunca foi testado em integração. Uma regressão aqui impede novos clientes de se cadastrar.

### Testes a implementar
- [ ] Provisionar tenant cria schema com nome correto (`oficina_{slug}`)
- [ ] Schema provisionado contém todas as tabelas esperadas (spot-check: `clientes`, `ordens_servico`, `produtos`)
- [ ] Seed cria tipos de serviço padrão e template de checklist
- [ ] Tentar provisionar slug duplicado retorna erro adequado
- [ ] Cleanup: DROP SCHEMA após cada teste

---

## QUAL-004 — Pipeline CI/CD com GitHub Actions

**Arquivo:** `.github/workflows/ci.yml` (criar) + `.github/workflows/deploy.yml` (criar)  
**Urgência:** Média — sem CI, bugs entram em main sem validação

### Jobs do CI (em todo PR e push para main)

```yaml
# ci.yml
jobs:
  typecheck:
    - runs: tsc --noEmit (api + web + shared)
  
  lint:
    - runs: eslint apps/ packages/
  
  test:
    - services: postgres:15, redis:7
    - runs: vitest run (unit + integração)
  
  build:
    - runs: vite build (web) + tsc (api)
```

### Jobs de Deploy (apenas em push para main)

```yaml
# deploy.yml
jobs:
  deploy-api:
    - trigger: CI passou
    - action: Railway deploy via CLI ou webhook
  
  deploy-web:
    - trigger: CI passou  
    - action: Vercel deploy (já integrado via GitHub)
```

### Critério de aceite
- DEVE falhar o CI se typecheck, lint ou testes falharem
- DEVE ter cache de `node_modules` para acelerar runs subsequentes
- DEVE notificar canal Slack/Discord em falha de deploy (opcional mas recomendado)
- NÃO DEVE fazer deploy se CI falhar

---

## QUAL-005 — .env.example Completo e Documentado

**Arquivo:** `apps/api/.env.example` + `apps/web/.env.example`  
**Urgência:** Alta — setup local demora por falta de documentação

### Variáveis obrigatórias para apps/api

```bash
# === BANCO DE DADOS ===
DATABASE_URL=postgresql://user:password@localhost:5432/oficina?schema=platform
# DATABASE_PLATFORM_URL separada se usar Supabase para platform e Railway para tenants

# === REDIS ===
REDIS_URL=redis://localhost:6379

# === AUTENTICAÇÃO (Clerk) ===
CLERK_SECRET_KEY=sk_test_...
CLERK_PUBLISHABLE_KEY=pk_test_...

# === ARMAZENAMENTO (Cloudflare R2) ===
R2_ACCOUNT_ID=
R2_ACCESS_KEY_ID=
R2_SECRET_ACCESS_KEY=
R2_BUCKET_NAME=oficina-uploads
R2_PUBLIC_URL=https://pub-xxxx.r2.dev

# === IA (Anthropic) ===
ANTHROPIC_API_KEY=sk-ant-...

# === WHATSAPP ===
WHATSAPP_PROVIDER=meta  # meta | zapi | twilio
WHATSAPP_API_URL=https://graph.facebook.com/v18.0
WHATSAPP_TOKEN=          # token da Meta Cloud API

# === RUNTIME ===
NODE_ENV=development
PORT=3333
LOG_LEVEL=debug
CORS_ORIGIN=http://localhost:5173,http://localhost:5174

# === LIMITES ===
PRISMA_TENANT_CACHE_SIZE=50
IA_DAILY_LIMIT=50
```

### Critério de aceite
- DEVE ter comentário explicativo em cada variável
- DEVE indicar como obter o valor (ex: "obter em dashboard.clerk.com")
- DEVE separar variáveis obrigatórias de opcionais
- NÃO DEVE ter valores reais (segredos) no arquivo

---

## QUAL-006 — Migração de dev-token para Autenticação Real com Clerk

**Arquivo:** `apps/api/src/middleware/tenant.middleware.ts` + README de setup  
**Urgência:** Alta — o fluxo real de autenticação (que vai para produção) nunca é testado em dev

### Contexto
O `tenant.middleware.ts` usa `dev-token` como bypass: se o header `authorization: Bearer dev-token` for enviado em `NODE_ENV = development`, o tenant é resolvido de forma hardcoded. Isso significa que o fluxo real com Clerk JWT (com claims `tenantSchema`, `role`, `tenantId`) nunca é testado localmente.

### Critério de aceite
- DEVE criar guia `docs/setup-clerk.md` com:
  1. Criar aplicação em dashboard.clerk.com
  2. Criar JWT template com claims customizados (`tenantSchema`, `role`, `tenantId`)
  3. Copiar `CLERK_SECRET_KEY` e `CLERK_PUBLISHABLE_KEY` para o `.env`
  4. Como criar um tenant de desenvolvimento (provisionar via endpoint ou seed)
  5. Como simular diferentes roles (criar usuários no Clerk com metadata)
- DEVE manter o `dev-token` como opção explicitamente opt-in (feature flag `ALLOW_DEV_TOKEN=true`) para testes automatizados que não precisam do Clerk
- NÃO DEVE remover o dev-token bruscamente sem alternativa para testes E2E

---

## QUAL-007 — Testes E2E Playwright com data-testid Estáveis

**Arquivo:** `apps/web/e2e/` (atualizar todos os specs)  
**Urgência:** Média — depende de VIS-003 ser concluído primeiro

### Contexto
Após adicionar `data-testid` em todos os componentes (VIS-003), os specs E2E devem ser atualizados para usar seletores estáveis. O objetivo é passar de 48% para 90%+ de aprovação.

### Critério de aceite
- DEVE substituir `getByText('Dashboard')` por `getByTestId('nav-dashboard')` onde aplicável
- DEVE usar `getByRole()` para botões com texto único (acessível e semântico)
- DEVE adicionar `beforeEach` com seed de dados via API (chamar endpoint de seed-dev) para garantir dados consistentes
- DEVE ter todos os 50 testes passando após a combinação VIS-003 + INFRA-007 + esta tarefa

---

## QUAL-008 — Atualizar Modelo Claude no MOD-10 Diagnóstico IA

**Arquivo:** `apps/api/src/modules/diagnostico/diagnostico.service.ts` + `specs/MASTER_SPEC.md`  
**Urgência:** Baixa — funcional com o modelo atual, mas há versão mais recente disponível

### Contexto
O `MASTER_SPEC.md` referencia `claude-sonnet-4-20250514` (modelo mais antigo). O modelo atual mais capaz da família Sonnet é `claude-sonnet-4-6`. Verificar se há breaking changes na API e atualizar.

### Critério de aceite
- DEVE verificar compatibilidade: streaming SSE, input de imagens (base64 + URL), tool use (se usado)
- DEVE atualizar a referência de model ID no service e no MASTER_SPEC.md
- DEVE testar uma conversa de diagnóstico end-to-end após a atualização
- DEVE registrar a decisão no MASTER_SPEC.md: `{ data: "2026-06-23", decisão: "Atualizar para claude-sonnet-4-6", justificativa: "Modelo mais recente da família Sonnet com melhor raciocínio" }`
