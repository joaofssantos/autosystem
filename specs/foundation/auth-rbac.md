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
