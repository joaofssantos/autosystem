# Bugs de API — Contrato e Comportamento

> Fonte: `specs/qa/relatorio-qa.md`  
> Ambiente: API rodando em `http://localhost:3333`  
> QA: 41/48 testes passando — estas tarefas corrigem os 7 restantes do lado da API.

---

## BUG-001 — Placa duplicada retorna 500 em vez de 409

**Severidade:** 🔴 Bloqueador  
**Fluxo QA:** 1.5  
**Arquivo:** `apps/api/src/server.ts` + `apps/api/src/modules/veiculos/veiculos.service.ts`

### Contexto
Ao criar um veículo com placa já existente no tenant, o Prisma lança `PrismaClientKnownRequestError` com `code = "P2002"` (unique constraint violation). O error handler global em `server.ts` não captura esse tipo de erro, deixando vazar um 500 genérico.

### Critério de aceite
- DEVE retornar `409` com `error.code = "CONFLICT"` e mensagem `"Já existe um veículo com esta placa nesta oficina"`
- DEVE aplicar o mesmo tratamento em qualquer entidade com `@unique` que possa conflitar (ex: `Sequencia`, `Usuario.email`)
- NÃO DEVE expor stack trace ou mensagem interna do Prisma para o cliente

### Implementação sugerida
```typescript
// server.ts — dentro do setErrorHandler, antes do fallback 500
import { PrismaClientKnownRequestError } from '@prisma/client/runtime/library';

if (err instanceof PrismaClientKnownRequestError && err.code === 'P2002') {
  const campo = (err.meta?.target as string[])?.join(', ') ?? 'campo';
  return reply.status(409).send({
    error: { code: 'CONFLICT', message: `Conflito de unicidade no campo: ${campo}` },
  });
}
```

---

## BUG-002 — Transição inválida de status retorna 400 (Zod) em vez de 422 (regra de negócio)

**Severidade:** 🔴 Bloqueador  
**Fluxo QA:** 2.7  
**Arquivo:** `packages/shared/src/schemas/os.schema.ts` + `apps/api/src/modules/os/os.service.ts`

### Contexto
O schema Zod de `POST /api/v1/os/:id/status` limita `novoStatus` a um subconjunto de valores (apenas transições válidas como enum). Ao tentar uma transição inválida (ex: `EM_EXECUCAO → ABERTA`), o Zod rejeita o campo antes mesmo de chegar ao service, retornando 400 VALIDATION_ERROR com mensagem confusa sobre enum — quando o correto seria 422 BUSINESS_RULE com mensagem sobre transição proibida.

### Critério de aceite
- DEVE aceitar qualquer valor válido de `StatusOs` no schema de entrada (validação de formato apenas)
- DEVE validar a transição permitida dentro do `OsService.transitar()` lançando `BusinessRuleError`
- DEVE retornar `422` com `error.code = "BUSINESS_RULE"` e mensagem `"Transição inválida: EM_EXECUCAO → ABERTA"`

### Mapa de transições válidas (referência)
```
ABERTA              → AGUARDANDO_APROVACAO, EM_EXECUCAO, CANCELADA
AGUARDANDO_APROVACAO → APROVADA, CANCELADA
APROVADA            → EM_EXECUCAO, CANCELADA
EM_EXECUCAO         → AGUARDANDO_PECA, PRONTA, CANCELADA
AGUARDANDO_PECA     → EM_EXECUCAO, CANCELADA
PRONTA              → ENTREGUE
ENTREGUE            → (terminal)
CANCELADA           → (terminal)
```

---

## BUG-003 — Item MAO_OBRA exige tipoServicoId sem documentação clara

**Severidade:** 🟡 Importante  
**Fluxo QA:** 2.4  
**Arquivo:** `packages/shared/src/schemas/os.schema.ts` + `specs/modules/05-os/spec-completo.md`

### Contexto
Ao adicionar item do tipo `MAO_OBRA` sem `tipoServicoId`, a API retorna 400 com mensagem `"PECA requer produtoId; MAO_OBRA requer tipoServicoId"`. O roteiro de QA não fornecia `tipoServicoId`, gerando confusão sobre o fluxo de criação de OS.

### Decisão a tomar (escolher uma)
**Opção A:** Tornar `tipoServicoId` opcional para MAO_OBRA — permite item de mão de obra avulso com apenas `descricao` e `precoUnitario`. Mais flexível para oficinas que não usam o tempário.

**Opção B:** Manter `tipoServicoId` obrigatório — garante rastreabilidade do serviço no histórico. Documentar claramente no spec e melhorar a mensagem de erro.

### Critério de aceite (independente da opção)
- DEVE ter mensagem de erro de validação descritiva e acionável
- DEVE estar documentado no `specs/modules/05-os/spec-completo.md` seção api.md
- DEVE ter exemplo de request no spec

---

## BUG-004 — Relatórios rejeitam datas no formato YYYY-MM-DD

**Severidade:** 🟡 Importante  
**Fluxo QA:** 6.3 e 6.4  
**Arquivo:** `apps/api/src/modules/relatorios/relatorios.schema.ts`

### Contexto
Os parâmetros `de` e `ate` nos relatórios usam `z.string().datetime()`, que exige formato ISO 8601 completo com horário (`2024-01-01T00:00:00Z`). O roteiro de QA e uso natural da UI enviam apenas `YYYY-MM-DD`, causando 400 VALIDATION_ERROR.

### Critério de aceite
- DEVE aceitar `YYYY-MM-DD` nos parâmetros `de` e `ate`
- DEVE interpretar `de` como início do dia (`T00:00:00.000Z`) e `ate` como fim do dia (`T23:59:59.999Z`)
- NÃO DEVE quebrar relatórios que já passam ISO completo

### Implementação sugerida
```typescript
const DateParam = z.string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use o formato YYYY-MM-DD')
  .transform(v => new Date(v));

// ou aceitar ambos:
const DateParam = z.union([
  z.string().regex(/^\d{4}-\d{2}-\d{2}$/).transform(v => new Date(v + 'T00:00:00Z')),
  z.string().datetime().transform(v => new Date(v)),
]);
```

---

## BUG-005 — Campo estoque ignorado silenciosamente na criação de Produto

**Severidade:** 🟡 Importante  
**Fluxo QA:** 1.7 e 2.9  
**Arquivo:** `apps/api/src/modules/estoque/estoque.service.ts` + `packages/shared/src/schemas/estoque.schema.ts`

### Contexto
O roteiro de QA cria produto com `"estoque": 10`. O backend aceita o campo sem erro mas o ignora, criando o produto com `estoque = 0`. Ao tentar fechar uma OS que usa essa peça, o sistema retorna 422 por "estoque insuficiente" — mas o tester esperava que houvesse estoque.

A spec do MOD-03 é clara: estoque só muda via `MovimentacaoEstoque`. O problema é o campo ser aceito silenciosamente.

### Critério de aceite
- DEVE remover o campo `estoque` do schema de criação de produto (`ProdutoCreateSchema`)
- PODE oferecer uma opção de `entradaInicial` no mesmo request de criação que cria uma `MovimentacaoEstoque` do tipo `ENTRADA` automaticamente
- DEVE retornar 400 se o campo `estoque` for enviado diretamente (ou ignorá-lo com aviso no log)
- DEVE documentar o fluxo correto no `specs/modules/03-estoque/spec-completo.md`
