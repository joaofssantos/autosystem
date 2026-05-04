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

