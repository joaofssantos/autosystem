# Bugs de Frontend — Navegação e Componentes

> Fonte: `specs/qa/relatorio-qa-visual.md`  
> Ambiente: Playwright + Chromium, base URL `http://localhost:5174`  
> QA: 24/50 testes passando — estas tarefas atacam os 26 restantes.

---

## VIS-001 — Ação "Novo Cliente" ausente na lista de clientes

**Severidade:** 🔴 Bloqueador  
**Arquivo:** `apps/web/src/pages/clientes/ClientesPage.tsx` + `apps/web/src/router.tsx`

### Contexto
O teste `02-clientes.spec.ts` não consegue navegar para `/clientes/novo`. A página `ClienteFormPage.tsx` existe em disco mas aparentemente não está linkada na UI (sem botão de ação primária) e pode não estar registrada no router.

### Critério de aceite
- DEVE exibir botão "Novo Cliente" no header da página `/clientes` (canto superior direito, variante `contained`, ícone `AddIcon`)
- DEVE navegar para `/clientes/novo` ao clicar
- DEVE ter `data-testid="btn-novo-cliente"` no botão
- DEVE estar registrada a rota `/clientes/novo` em `router.tsx`

---

## VIS-002 — Rotas de formulário inacessíveis em Veículos, Funcionários e Fornecedores

**Severidade:** 🔴 Bloqueador  
**Arquivos:**
- `apps/web/src/pages/veiculos/VeiculosPage.tsx`
- `apps/web/src/pages/funcionarios/FuncionariosPage.tsx`
- `apps/web/src/pages/fornecedores/` (verificar se existe)
- `apps/web/src/router.tsx`

### Contexto
Testes de Playwright apresentam timeouts ao interagir com formulários de veículos, funcionários e fornecedores. Os arquivos de formulário existem para clientes e funcionários, mas a navegação até eles via UI não funciona.

### Critério de aceite
- DEVE ter botão "Novo Veículo" em `/veiculos` com `data-testid="btn-novo-veiculo"`
- DEVE ter botão "Novo Funcionário" em `/funcionarios` com `data-testid="btn-novo-funcionario"`
- DEVE ter botão "Novo Fornecedor" em `/fornecedores` com `data-testid="btn-novo-fornecedor"`
- DEVE verificar se `FornecedorFormPage.tsx` existe — se não, criar
- DEVE verificar rotas no `router.tsx` para todos os formulários

---

## VIS-003 — Seletores frágeis causam flakiness (ausência de data-testid)

**Severidade:** 🟡 Importante  
**Arquivo:** Todos os componentes listados abaixo + specs E2E em `apps/web/e2e/`

### Contexto
O strict mode do Playwright falha quando `getByText()` encontra múltiplos elementos com o mesmo texto (ex: "Dashboard" aparece no sidebar E no heading da página). Sem `data-testid`, os seletores são frágeis e quebram ao menor refator de copy.

### Critério de aceite — data-testid obrigatórios

**Sidebar / Navegação**
```
data-testid="nav-dashboard"
data-testid="nav-clientes"
data-testid="nav-veiculos"
data-testid="nav-funcionarios"
data-testid="nav-os"
data-testid="nav-estoque"
data-testid="nav-patio"
data-testid="nav-relatorios"
data-testid="nav-configuracoes"
```

**Ações primárias (padrão: btn-novo-{entidade})**
```
data-testid="btn-novo-cliente"
data-testid="btn-novo-veiculo"
data-testid="btn-novo-funcionario"
data-testid="btn-novo-fornecedor"
data-testid="btn-nova-os"
data-testid="btn-novo-produto"
```

**Componentes de feedback**
```
data-testid="snackbar-sucesso"
data-testid="snackbar-erro"
data-testid="dialog-confirmar-exclusao"
data-testid="btn-confirmar-exclusao"
data-testid="btn-cancelar-exclusao"
data-testid="skeleton-loading"
data-testid="empty-state"
data-testid="error-state"
```

**DataGrids**
```
data-testid="grid-clientes"
data-testid="grid-veiculos"
data-testid="grid-funcionarios"
data-testid="grid-os"
data-testid="grid-estoque"
```

- DEVE atualizar os specs E2E para usar `getByTestId()` em vez de `getByText()` para elementos de navegação e ações

---

## VIS-004 — Estados de feedback inconsistentes entre páginas

**Severidade:** 🟡 Importante  
**Arquivo:** `apps/web/src/components/ConfirmDialog.tsx`, `EmptyState.tsx`, `ErrorState.tsx` + todas as páginas

### Contexto
O teste `09-formularios.spec.ts` falha porque:
1. Snackbar de sucesso não aparece após operações de create/update/delete em alguns módulos
2. ConfirmDialog de exclusão não tem `aria-label` — inacessível para o Playwright
3. Skeleton não aparece durante estado de loading inicial
4. Alert de erro não é exibido quando a API falha

### Critério de aceite
- DEVE exibir `Snackbar` de sucesso (variant `success`) após toda operação de create/update/delete bem-sucedida
- DEVE exibir `Snackbar` de erro (variant `error`) quando a API retornar erro
- DEVE exibir `ConfirmDialog` com `aria-label="Confirmar exclusão"` antes de qualquer delete
- DEVE exibir skeleton rows no DataGrid durante o estado de loading inicial (`isFetching = true`)
- DEVE exibir o componente `<ErrorState />` quando a query React Query retornar erro
- DEVE aplicar comportamento consistente em TODAS as páginas de listagem (clientes, veículos, funcionários, fornecedores, OS, estoque, pátio)

---

## VIS-005 — Página 404 com texto diferente do esperado

**Severidade:** 🟢 Melhoria  
**Arquivo:** `apps/web/src/pages/NotFoundPage.tsx` + `apps/web/src/router.tsx`

### Contexto
O teste `01-layout.spec.ts` busca texto específico na página 404 que não corresponde ao que `NotFoundPage.tsx` exibe. Pode ser problema de copy ou rota catch-all não configurada.

### Critério de aceite
- DEVE exibir `data-testid="not-found-page"` na raiz da página 404
- DEVE exibir heading "Página não encontrada" (H1)
- DEVE exibir botão "Voltar para o início" navegando para `/`
- DEVE estar registrada a rota `path="*"` como último elemento no router
