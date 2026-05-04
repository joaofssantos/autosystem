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
