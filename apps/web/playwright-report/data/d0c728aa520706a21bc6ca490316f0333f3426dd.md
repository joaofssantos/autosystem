# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: 09-formularios.spec.ts >> Formulários e Feedback >> mensagem de erro aparece quando API falha
- Location: e2e/09-formularios.spec.ts:38:3

# Error details

```
Error: expect(locator).toBeVisible() failed

Locator: locator('.MuiAlert-root').or(getByText(/erro|falha|tente novamente/i))
Expected: visible
Error: strict mode violation: locator('.MuiAlert-root').or(getByText(/erro|falha|tente novamente/i)) resolved to 2 elements:
    1) <div role="alert" class="MuiPaper-root MuiPaper-elevation MuiPaper-rounded MuiPaper-elevation0 MuiAlert-root MuiAlert-colorError MuiAlert-standardError MuiAlert-standard css-1yzddvk-MuiPaper-root-MuiAlert-root">…</div> aka getByRole('alert')
    2) <div class="MuiAlert-message css-zioonp-MuiAlert-message">Erro ao carregar clientes.</div> aka getByText('Erro ao carregar clientes.')

Call log:
  - Expect "toBeVisible" with timeout 8000ms
  - waiting for locator('.MuiAlert-root').or(getByText(/erro|falha|tente novamente/i))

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
          - text: /clientes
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
          - heading "Clientes" [level=5] [ref=e108]
          - generic [ref=e109]:
            - generic [ref=e110]:
              - generic: Buscar
              - generic [ref=e111]:
                - textbox "Buscar" [ref=e112]
                - group:
                  - generic: Buscar
            - generic [ref=e113]:
              - generic: Tipo
              - generic [ref=e114]:
                - combobox "Tipo" [ref=e115] [cursor=pointer]:
                  - option "Todos" [selected]
                  - option "PF"
                  - option "PJ"
                - img
                - group:
                  - generic: Tipo
            - link "Novo Cliente" [ref=e116] [cursor=pointer]:
              - /url: /clientes/novo
              - img [ref=e118]
              - text: Novo Cliente
        - generic [ref=e120]:
          - alert [ref=e121]:
            - img [ref=e123]
            - generic [ref=e125]: Erro ao carregar clientes.
          - button "Tentar novamente" [ref=e126] [cursor=pointer]
        - generic [ref=e128]:
          - grid [ref=e129]:
            - row "Nome Tipo Telefone WhatsApp Qtd Veículos Ações" [ref=e130]:
              - columnheader "Nome" [ref=e131] [cursor=pointer]:
                - generic [ref=e133]: Nome
                - generic [ref=e134]:
                  - img
              - columnheader "Tipo" [ref=e135] [cursor=pointer]:
                - generic [ref=e137]: Tipo
                - generic [ref=e138]:
                  - img
              - columnheader "Telefone" [ref=e139] [cursor=pointer]:
                - generic [ref=e141]: Telefone
                - generic [ref=e142]:
                  - img
              - columnheader "WhatsApp" [ref=e143] [cursor=pointer]:
                - generic [ref=e145]: WhatsApp
                - generic [ref=e146]:
                  - img
              - columnheader "Qtd Veículos" [ref=e147] [cursor=pointer]:
                - generic [ref=e149]: Qtd Veículos
                - generic [ref=e150]:
                  - img
              - columnheader "Ações" [ref=e151]:
                - generic [ref=e153]: Ações
                - generic [ref=e154]:
                  - img
            - generic [ref=e157]:
              - heading "Nenhum cliente" [level=6] [ref=e158]
              - paragraph [ref=e159]: Cadastre seu primeiro cliente.
              - button "Novo cliente" [ref=e160] [cursor=pointer]
            - rowgroup
          - generic [ref=e164]:
            - paragraph [ref=e165]: "Rows per page:"
            - generic [ref=e166]:
              - 'combobox "Rows per page: 20" [ref=e167] [cursor=pointer]': "20"
              - textbox: "20"
              - img
            - paragraph [ref=e168]: 0–0 of 0
            - generic [ref=e169]:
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
  19 |     await page.waitForSelector('.MuiDataGrid-row');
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
> 41 |     await expect(page.locator('.MuiAlert-root').or(page.getByText(/erro|falha|tente novamente/i))).toBeVisible({
     |                                                                                                    ^ Error: expect(locator).toBeVisible() failed
  42 |       timeout: 8000,
  43 |     });
  44 |     await page.screenshot({ path: 'e2e/screenshots/erro-api.png', fullPage: true });
  45 |   });
  46 | });
  47 | 
  48 | 
```