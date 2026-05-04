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
