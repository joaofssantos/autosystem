# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: 09-formularios.spec.ts >> Formulários e Feedback >> ConfirmDialog aparece antes de excluir
- Location: e2e/09-formularios.spec.ts:17:3

# Error details

```
Test timeout of 30000ms exceeded.
```

```
Error: page.waitForSelector: Test timeout of 30000ms exceeded.
Call log:
  - waiting for locator('.MuiDataGrid-row') to be visible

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
          - text: /fornecedores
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
          - heading "Fornecedores" [level=5] [ref=e108]
          - generic [ref=e109]:
            - generic [ref=e110]:
              - generic: Buscar
              - generic [ref=e111]:
                - textbox "Buscar" [ref=e112]
                - group:
                  - generic: Buscar
            - link "Novo Fornecedor" [ref=e113] [cursor=pointer]:
              - /url: /fornecedores/novo
              - img [ref=e115]
              - text: Novo Fornecedor
        - alert [ref=e117]:
          - img [ref=e119]
          - generic [ref=e121]: Erro ao carregar fornecedores.
        - generic [ref=e123]:
          - grid [ref=e124]:
            - row "Nome Documento Telefone Contato Ações" [ref=e125]:
              - columnheader "Nome" [ref=e126] [cursor=pointer]:
                - generic [ref=e128]: Nome
                - generic [ref=e129]:
                  - img
              - columnheader "Documento" [ref=e130] [cursor=pointer]:
                - generic [ref=e132]: Documento
                - generic [ref=e133]:
                  - img
              - columnheader "Telefone" [ref=e134] [cursor=pointer]:
                - generic [ref=e136]: Telefone
                - generic [ref=e137]:
                  - img
              - columnheader "Contato" [ref=e138] [cursor=pointer]:
                - generic [ref=e140]: Contato
                - generic [ref=e141]:
                  - img
              - columnheader "Ações" [ref=e142]:
                - generic [ref=e144]: Ações
                - generic [ref=e145]:
                  - img
            - generic [ref=e147]: No rows
            - rowgroup
          - generic [ref=e151]:
            - paragraph [ref=e152]: "Rows per page:"
            - generic [ref=e153]:
              - 'combobox "Rows per page: 20" [ref=e154] [cursor=pointer]': "20"
              - textbox: "20"
              - img
            - paragraph [ref=e155]: 0–0 of 0
            - generic [ref=e156]:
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
  4  | test.describe('Formulários e Feedback', () => {
  5  |   test.beforeEach(async ({ page }) => {
  6  |     await loginMock(page);
  7  |   });
  8  | 
  9  |   test('Snackbar de sucesso aparece após criar registro (fornecedor)', async ({ page }) => {
  10 |     await page.goto('/fornecedores/novo');
  11 |     await page.getByLabel(/nome/i).fill('Fornecedor Playwright');
  12 |     await page.getByRole('button', { name: /salvar/i }).click();
  13 | 
  14 |     await expect(page.locator('.MuiSnackbar-root').or(page.getByRole('alert'))).toBeVisible({ timeout: 8000 });
  15 |   });
  16 | 
  17 |   test('ConfirmDialog aparece antes de excluir', async ({ page }) => {
  18 |     await page.goto('/fornecedores');
> 19 |     await page.waitForSelector('.MuiDataGrid-row');
     |                ^ Error: page.waitForSelector: Test timeout of 30000ms exceeded.
  20 | 
  21 |     const deleteBtn = page.locator('.MuiDataGrid-row').first().getByRole('button', { name: /excluir|deletar/i });
  22 |     if (await deleteBtn.isVisible().catch(() => false)) {
  23 |       await deleteBtn.click();
  24 |       await expect(page.getByRole('dialog')).toBeVisible();
  25 |     }
  26 |   });
  27 | 
  28 |   test('loading skeleton aparece durante carregamento', async ({ page }) => {
  29 |     await page.route('**/api/**', async (route) => {
  30 |       await new Promise((r) => setTimeout(r, 800));
  31 |       await route.continue();
  32 |     });
  33 |     await page.goto('/clientes');
  34 |     await expect(page.locator('.MuiSkeleton-root')).toBeVisible();
  35 |     await page.screenshot({ path: 'e2e/screenshots/loading-skeleton.png', fullPage: true });
  36 |   });
  37 | 
  38 |   test('mensagem de erro aparece quando API falha', async ({ page }) => {
  39 |     await page.route('**/api/v1/clientes**', (route) => route.abort());
  40 |     await page.goto('/clientes');
  41 |     await expect(page.locator('.MuiAlert-root').or(page.getByText(/erro|falha|tente novamente/i))).toBeVisible({
  42 |       timeout: 8000,
  43 |     });
  44 |     await page.screenshot({ path: 'e2e/screenshots/erro-api.png', fullPage: true });
  45 |   });
  46 | });
  47 | 
  48 | 
```