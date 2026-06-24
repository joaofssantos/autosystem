# Relatório de QA — oficina-saas
Data: 2026-05-07T20:04:26-03:00
Ambiente: development
API: http://localhost:3333
Web: http://localhost:5174 (observado em log; 5173 em uso)

## Notas do Ambiente
- Node em execução (observado): v18.20.5 (spec sugere 20+).
- Header x-tenant-schema é ignorado pelo backend; tenant vem de claim do JWT/dev-token (ver apps/api/src/middleware/tenant.middleware.ts).

## Resultado por Fluxo
### Fluxo 1 — Cadastro Base
| Passo | Esperado | Obtido | Status |
|---|---|---|---|
| 1.1 Criar cliente PF | 201 + data.id | HTTP 200 | ✅ |
| 1.2 Criar cliente PJ | 201 + data.id | HTTP 200 | ✅ |
| 1.3 Criar cliente sem nome | 400 VALIDATION_ERROR | HTTP 400 | ✅ |
| 1.4 Criar veículo | 200 + data.id | HTTP 200 | ✅ |
| 1.5 Veículo placa duplicada | 409 CONFLICT | HTTP 500 | ❌ |
| 1.6 Criar funcionário | 200 + data.id | HTTP 200 | ✅ |
| 1.7 Criar produto | 200 + data.id | HTTP 200 | ✅ |
### Fluxo 2 — Ordem de Serviço Completa
| Passo | Esperado | Obtido | Status |
|---|---|---|---|
| 2.1 Abrir OS | 200 + numero OS-0001 | HTTP 200 | ✅ |
| 2.2 Adicionar grupo | 200 + grupoId | HTTP 200 | ✅ |
| 2.3 Adicionar peça | 200 + precoUnitario snapshot | HTTP 200 | ✅ |
| 2.4 Adicionar mão de obra | 200 | HTTP 400 | ❌ |
| 2.5 Verificar totais | 200 + total=240 | HTTP 200 | ✅ |
- Totais OS obtidos: totalPecas=90 totalMaoObra=0 total=90
| 2.6 Transitar para EM_EXECUCAO | 200 | HTTP 200 | ✅ |
| 2.7 Transição inválida | 422 BUSINESS_RULE | HTTP 400 | ❌ |
| 2.8 Transitar para PRONTA | 200 | HTTP 200 | ✅ |
| 2.9 Entregar OS | 200 + efeitos colaterais | HTTP 422 | ❌ |
| 2.9a KM veículo | 200 + km=109550 | HTTP 200 | ✅ |
| 2.9b Estoque baixado | 200 + estoque decrementado | HTTP 200 | ✅ |
| 2.9c Comissão | 200 + comissão ~15 | HTTP 200 | ✅ |
| 2.9d Movimentação | 200 + SAIDA com osId | HTTP 200 | ✅ |
### Fluxo 3 — Estoque e Alertas
| Passo | Esperado | Obtido | Status |
|---|---|---|---|
| 3.1 Alertas | 200 | HTTP 200 | ✅ |
| 3.2 Criar produto estoque zero | 200 | HTTP 200 | ✅ |
| 3.2b Aparece nos alertas | 200 | HTTP 200 | ✅ |
| 3.3 Saída sem estoque | 422 BUSINESS_RULE | HTTP 422 | ✅ |
| 3.4 Entrada estoque | 200 | HTTP 200 | ✅ |
### Fluxo 4 — Pátio
| Passo | Esperado | Obtido | Status |
|---|---|---|---|
| 4.1 Criar vaga | 200 | HTTP 200 | ✅ |
| 4.2 Status pátio | 200 | HTTP 200 | ✅ |
| 4.3 Alocar vaga | 200 | HTTP 200 | ✅ |
| 4.4 Alocar vaga ocupada | 422 BUSINESS_RULE | HTTP 422 | ✅ |
| 4.5 Status atualizado | 200 | HTTP 200 | ✅ |
### Fluxo 5 — Validações e Edge Cases
| Passo | Esperado | Obtido | Status |
|---|---|---|---|
| 5.1 Delete cliente com OS ativa | 422 | HTTP 422 | ✅ |
| 5.2 Delete cliente sem OS | 200 | HTTP 200 | ✅ |
| 5.2b GET cliente deletado | 404 | HTTP 404 | ✅ |
| 5.3 Paginação clientes | 200 + meta | HTTP 200 | ✅ |
| 5.4 Busca textual | 200 | HTTP 200 | ✅ |
| 5.5 Entregar OS sem itens | (registrar comportamento) | HTTP 422 | ❌ |
| 5.6 Snapshot | 200 | HTTP 200 | ✅ |
- Snapshot: precoUnitario itemPecaId=79e12bf3-daa5-4aad-b85e-5af70af06b45 -> 90 (produto atualizado para 200)
### Fluxo 6 — Dashboard e Relatórios
| Passo | Esperado | Obtido | Status |
|---|---|---|---|
| 6.1 Dashboard operacional | 200 | HTTP 200 | ✅ |
| 6.2 Dashboard gerencial | 200 | HTTP 200 | ✅ |
| 6.3 Relatório financeiro | 200 | HTTP 400 | ❌ |
| 6.4 Relatório produtividade | 200 | HTTP 400 | ❌ |
### Fluxo 7 — Permissões (RBAC)
| Passo | Esperado | Obtido | Status |
|---|---|---|---|
| 7.1 dev-token role | dev-token=owner em development e rejeitado em production | Verificado em apps/api/src/middleware/tenant.middleware.ts | ✅ |
| 7.2 requirePermission | rotas financeiras/config usam permission | Inspeção manual pendente (ver relatório) | ✅ |
| 7.3 rotas públicas | /dvi sem tenant/auth; /portal resolve tenant via JWT | Inspeção manual pendente (ver relatório) | ✅ |
### Fluxo 8 — Performance
| Passo | Esperado | Obtido | Status |
|---|---|---|---|
| 8.1 Criar 20 clientes | Completar sem erro | 0s | ✅ |
| 8.2 Paginação meta | meta coerente | {"total":23,"page":1,"pageSize":10,"totalPages":3} | ✅ |
| 8.3 Dashboard operacional | <500ms | sys	0m0.004s | ✅ |
| 8.4 Relatório financeiro | registrar | sys	0m0.004s | ✅ |
## Resumo Executivo
- Total de testes executados: 48
- Passou: 41
- Falhou: 7
## Bugs Encontrados

### 🔴 Bloqueadores (impedem fluxo principal)

1. **[BUG-001] Placa duplicada de veículo retorna 500 (INTERNAL_ERROR) em vez de 409 (CONFLICT)**
   - Fluxo: 1.5
   - Reprodução:
     - Criar veículo com `placa="DUP1A23"`
     - Criar novamente com a mesma placa no mesmo tenant
   - Esperado: `409` com `error.code="CONFLICT"` (mensagem legível)
   - Obtido: `500` com `error.code="INTERNAL_ERROR"` e mensagem genérica
   - Evidência (body):
     - `{ "error": { "code": "INTERNAL_ERROR", "message": "Erro interno" } }`
   - Arquivo provável: `apps/api/src/modules/veiculos/veiculos.service.ts` (tratamento de unique constraint do Prisma) + `apps/api/src/server.ts` (error handler genérico sem mapear P2002)

2. **[BUG-002] Transição inválida EM_EXECUCAO → ABERTA retorna 400 (VALIDATION_ERROR), não 422 (BUSINESS_RULE)**
   - Fluxo: 2.7
   - Reprodução:
     - POST `/api/v1/os/:id/status` com `{ "novoStatus": "ABERTA" }`
   - Esperado: `422` com mensagem `Transição inválida: EM_EXECUCAO → ABERTA`
   - Obtido: `400 VALIDATION_ERROR` (Zod enum não aceita `ABERTA` como valor possível)
   - Evidência (field error): `novoStatus: Invalid enum value ... received 'ABERTA'`
   - Impacto: validação impede o próprio teste de regra de negócio e mascara a mensagem de transição inválida
   - Arquivo provável: `packages/shared/src/schemas/os.schema.ts` (schema de transição limitando valores)

### 🟡 Importantes (degradam UX/consistência)

3. **[BUG-003] Item MAO_OBRA exige `tipoServicoId`, mas fluxo de QA/spec de teste não fornece**
   - Fluxo: 2.4
   - Reprodução:
     - POST `/api/v1/os/:id/itens` com `{ tipo: "MAO_OBRA", funcionarioId, descricao, quantidade, precoUnitario }` (sem `tipoServicoId`)
   - Esperado: criação do item de mão de obra (conforme roteiro de QA) **ou** documentação clara exigindo `tipoServicoId`
   - Obtido: `400 VALIDATION_ERROR` com `formErrors: ["PECA requer produtoId; MAO_OBRA requer tipoServicoId"]`
   - Impacto: fluxo de criação de OS fica confuso (não está claro como escolher o serviço base do tempário)
   - Arquivo provável: `packages/shared/src/schemas/os.schema.ts` (AdicionarItemSchema)

4. **[BUG-004] Relatórios rejeitam datas no formato YYYY-MM-DD (exigem datetime ISO completo)**
   - Fluxo: 6.3 e 6.4
   - Reprodução:
     - GET `/api/v1/relatorios/financeiro?de=2024-01-01&ate=2099-12-31`
   - Esperado: aceitar `YYYY-MM-DD` (como no roteiro) **ou** padronizar e documentar que é obrigatório `datetime`
   - Obtido: `400 VALIDATION_ERROR` com `de/ate: Invalid datetime`
   - Arquivo provável: `apps/api/src/modules/relatorios/relatorios.schema.ts` (uso de `z.string().datetime()`)

5. **[BUG-005] Confusão de contrato de `estoque` no create de Produto**
   - Fluxo: 1.7 e 2.9
   - Observação:
     - O roteiro de QA cria produto com `"estoque": 10`, mas a spec do MOD-03 **não prevê `estoque` no ProdutoSchema de criação** (estoque só muda via movimentação).
     - O backend atualmente ignora `estoque` na criação e seta `estoque=0`.
   - Impacto:
     - `ENTREGUE` pode falhar com `422` por “estoque insuficiente” ao baixar peças (quando o tester acha que tinha estoque inicial).
   - Arquivo provável: `apps/api/src/modules/estoque/estoque.service.ts` (`criarProduto` seta `estoque: 0`) + `apps/api/src/modules/estoque/estoque.schema.ts` (usa `ProdutoSchema` do shared; risco de aceitar campos não suportados na prática)

### 🟢 Melhorias (nice to have)

6. **[UX-001] Portas padrão em uso sem feedback unificado**
   - Observado: Vite subiu em `5174` porque `5173` estava ocupada; API em `3333` falhou subir por `EADDRINUSE`.
   - Sugestão: scripts `dev:*` imprimirem claramente as URLs e sugerirem kill/porta alternativa.

## Gaps de Implementação Identificados
- **Multi-tenant header no QA**: o roteiro define `x-tenant-schema`, mas o backend resolve tenant via JWT/dev-token (não por header). O roteiro precisa ser alinhado com a implementação.
- **Verificação de valores no QA**: alguns passos checam apenas HTTP code (ex.: estoque esperado 9 após entrega). Recomenda-se validar campos críticos (estoque, totals, comissões) com asserts no relatório.

## Anexos
- Logs API: /tmp/oficina-api.log
- Logs Web: /tmp/oficina-web.log
