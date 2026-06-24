# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: 04-funcionarios.spec.ts >> Funcionários >> abre formulário de novo funcionário
- Location: e2e/04-funcionarios.spec.ts:14:3

# Error details

```
Test timeout of 30000ms exceeded.
```

```
Error: locator.click: Test timeout of 30000ms exceeded.
Call log:
  - waiting for getByRole('button', { name: /novo|adicionar/i })

```

# Page snapshot

```yaml
- generic [active] [ref=e1]:
  - text: in
  - generic [ref=e3]:
    - banner [ref=e4]:
      - generic [ref=e5]:
        - generic [ref=e6]:
          - heading "Oficina" [level=6] [ref=e7]
          - text: /funcionarios
        - button "Notificações" [ref=e8] [cursor=pointer]:
          - img [ref=e9]
        - generic [ref=e11]: "?"
    - navigation [ref=e12]:
      - generic [ref=e14]:
        - generic [ref=e16]:
          - heading "oficina-saas" [level=6] [ref=e17]
          - paragraph [ref=e18]: Oficina
        - separator [ref=e19]
        - list [ref=e21]:
          - link "Dashboard" [ref=e22] [cursor=pointer]:
            - /url: /dashboard
            - img [ref=e24]
            - generic [ref=e27]: Dashboard
          - link "Pátio" [ref=e28] [cursor=pointer]:
            - /url: /patio
            - img [ref=e30]
            - generic [ref=e33]: Pátio
          - link "Clientes" [ref=e34] [cursor=pointer]:
            - /url: /clientes
            - img [ref=e36]
            - generic [ref=e39]: Clientes
          - link "Veículos" [ref=e40] [cursor=pointer]:
            - /url: /veiculos
            - img [ref=e42]
            - generic [ref=e45]: Veículos
          - link "Funcionários" [ref=e46] [cursor=pointer]:
            - /url: /funcionarios
            - img [ref=e48]
            - generic [ref=e51]: Funcionários
          - link "Fornecedores" [ref=e52] [cursor=pointer]:
            - /url: /fornecedores
            - img [ref=e54]
            - generic [ref=e57]: Fornecedores
          - link "Estoque" [ref=e58] [cursor=pointer]:
            - /url: /estoque
            - img [ref=e60]
            - generic [ref=e63]: Estoque
          - link "Serviços" [ref=e64] [cursor=pointer]:
            - /url: /servicos
            - img [ref=e66]
            - generic [ref=e70]: Serviços
          - link "Ordens de Serviço" [ref=e71] [cursor=pointer]:
            - /url: /os
            - img [ref=e73]
            - generic [ref=e77]: Ordens de Serviço
          - link "Pesquisa Técnica" [ref=e78] [cursor=pointer]:
            - /url: /pesquisa
            - img [ref=e80]
            - generic [ref=e83]: Pesquisa Técnica
          - link "CRM" [ref=e84] [cursor=pointer]:
            - /url: /crm
            - img [ref=e86]
            - generic [ref=e89]: CRM
          - link "Relatórios" [ref=e90] [cursor=pointer]:
            - /url: /relatorios
            - img [ref=e92]
            - generic [ref=e95]: Relatórios
          - link "Configurações" [ref=e96] [cursor=pointer]:
            - /url: /configuracoes
            - img [ref=e98]
            - generic [ref=e101]: Configurações
        - separator [ref=e102]
        - generic [ref=e103]: v0.1
    - main [ref=e104]:
      - generic [ref=e106]:
        - generic [ref=e107]:
          - heading "Funcionários" [level=5] [ref=e108]
          - generic [ref=e109]:
            - generic [ref=e110]:
              - generic: Especialidade
              - generic [ref=e111]:
                - textbox "Especialidade" [ref=e112]
                - group:
                  - generic: Especialidade
            - generic [ref=e113]:
              - generic [ref=e114]: Ativo
              - generic [ref=e115]:
                - combobox "Ativo" [ref=e116] [cursor=pointer]:
                  - option "Todos" [selected]
                  - option "Ativos"
                  - option "Inativos"
                - img
                - group:
                  - generic: Ativo
            - link "Novo Funcionário" [ref=e117] [cursor=pointer]:
              - /url: /funcionarios/novo
              - img [ref=e119]
              - text: Novo Funcionário
        - alert [ref=e121]:
          - img [ref=e123]
          - generic [ref=e125]: Erro ao carregar funcionários.
        - generic [ref=e127]:
          - grid [ref=e128]:
            - row "Nome Especialidades Valor/Hora Ativo Ações" [ref=e129]:
              - columnheader "Nome" [ref=e130] [cursor=pointer]:
                - generic [ref=e132]: Nome
                - generic [ref=e133]:
                  - img
              - columnheader "Especialidades" [ref=e134] [cursor=pointer]:
                - generic [ref=e136]: Especialidades
                - generic [ref=e137]:
                  - img
              - columnheader "Valor/Hora" [ref=e138] [cursor=pointer]:
                - generic [ref=e140]: Valor/Hora
                - generic [ref=e141]:
                  - img
              - columnheader "Ativo" [ref=e142] [cursor=pointer]:
                - generic [ref=e144]: Ativo
                - generic [ref=e145]:
                  - img
              - columnheader "Ações" [ref=e146]:
                - generic [ref=e148]: Ações
                - generic [ref=e149]:
                  - img
            - generic [ref=e151]: No rows
            - rowgroup
          - generic [ref=e155]:
            - paragraph [ref=e156]: "Rows per page:"
            - generic [ref=e157]:
              - 'combobox "Rows per page: 20" [ref=e158] [cursor=pointer]': "20"
              - textbox: "20"
              - img
            - paragraph [ref=e159]: 0–0 of 0
            - generic [ref=e160]:
              - button "Go to previous page" [disabled]:
                - img
              - button "Go to next page" [disabled]:
                - img
```

# Test source

```ts
  1  | import { test, expect } from '@playwright/test';
  2  | import { loginMock } from './helpers/auth';
  3  | 
  4  | test.describe('Funcionários', () => {
  5  |   test.beforeEach(async ({ page }) => {
  6  |     await loginMock(page);
  7  |   });
  8  | 
  9  |   test('lista funcionários com DataGrid', async ({ page }) => {
  10 |     await page.goto('/funcionarios');
  11 |     await expect(page.locator('.MuiDataGrid-root')).toBeVisible({ timeout: 10000 });
  12 |   });
  13 | 
  14 |   test('abre formulário de novo funcionário', async ({ page }) => {
  15 |     await page.goto('/funcionarios');
  16 |     const btn = page.getByRole('button', { name: /novo|adicionar/i });
> 17 |     await btn.click();
     |               ^ Error: locator.click: Test timeout of 30000ms exceeded.
  18 |     await expect(page).toHaveURL(/\/funcionarios\/novo/);
  19 |   });
  20 | 
  21 |   test('chips de especialidades aparecem no formulário', async ({ page }) => {
  22 |     await page.goto('/funcionarios/novo');
  23 |     const esp = page.getByLabel(/especialidades/i).or(page.getByPlaceholder(/especialidade/i));
  24 |     await esp.click();
  25 |     await esp.fill('freios');
  26 |     await page.keyboard.press('Enter');
  27 |     await expect(page.getByText(/freios/i)).toBeVisible();
  28 |   });
  29 | });
  30 | 
  31 | 
```