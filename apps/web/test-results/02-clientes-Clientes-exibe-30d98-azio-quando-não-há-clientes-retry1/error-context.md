# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: 02-clientes.spec.ts >> Clientes >> exibe estado vazio quando não há clientes
- Location: e2e/02-clientes.spec.ts:54:3

# Error details

```
Test timeout of 30000ms exceeded.
```

```
Error: locator.fill: Test timeout of 30000ms exceeded.
Call log:
  - waiting for getByPlaceholder(/buscar|pesquisar/i).or(locator('input[type="search"]'))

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
  4  | test.describe('Clientes', () => {
  5  |   test.beforeEach(async ({ page }) => {
  6  |     await loginMock(page);
  7  |   });
  8  | 
  9  |   test('exibe lista de clientes com DataGrid', async ({ page }) => {
  10 |     await page.goto('/clientes');
  11 |     await expect(page.locator('.MuiDataGrid-root')).toBeVisible({ timeout: 10000 });
  12 |   });
  13 | 
  14 |   test('abre formulário de novo cliente', async ({ page }) => {
  15 |     await page.goto('/clientes');
  16 |     await page.getByRole('button', { name: /novo cliente|adicionar|\+ novo/i }).click();
  17 |     await expect(page).toHaveURL(/\/clientes\/novo/);
  18 |     await expect(page.getByLabel(/nome/i)).toBeVisible();
  19 |   });
  20 | 
  21 |   test('cria cliente PF com sucesso', async ({ page }) => {
  22 |     await page.goto('/clientes/novo');
  23 | 
  24 |     await page.getByLabel(/nome/i).fill('Maria Playwright Teste');
  25 |     await page.getByLabel(/telefone/i).fill('34999990002');
  26 |     await page.getByLabel(/email/i).fill('maria.playwright@teste.com');
  27 | 
  28 |     await page.getByRole('button', { name: /salvar/i }).click();
  29 | 
  30 |     await expect(
  31 |       page.getByText(/salvo|sucesso|criado/i).or(page.getByText('Maria Playwright Teste')),
  32 |     ).toBeVisible({ timeout: 8000 });
  33 |   });
  34 | 
  35 |   test('valida campos obrigatórios no formulário', async ({ page }) => {
  36 |     await page.goto('/clientes/novo');
  37 |     await page.getByRole('button', { name: /salvar/i }).click();
  38 |     await expect(page.getByText(/obrigatório|required|nome/i)).toBeVisible();
  39 |   });
  40 | 
  41 |   test('busca filtra clientes em tempo real', async ({ page }) => {
  42 |     await page.goto('/clientes');
  43 |     await page.waitForSelector('.MuiDataGrid-root');
  44 | 
  45 |     const searchInput = page
  46 |       .getByPlaceholder(/buscar|pesquisar/i)
  47 |       .or(page.locator('input[type=\"search\"]'));
  48 | 
  49 |     await searchInput.fill('Maria');
  50 |     await page.waitForTimeout(500);
  51 |     await page.screenshot({ path: 'e2e/screenshots/clientes-busca.png', fullPage: true });
  52 |   });
  53 | 
  54 |   test('exibe estado vazio quando não há clientes', async ({ page }) => {
  55 |     await page.goto('/clientes');
  56 |     const searchInput = page
  57 |       .getByPlaceholder(/buscar|pesquisar/i)
  58 |       .or(page.locator('input[type=\"search\"]'));
> 59 |     await searchInput.fill('zzz cliente que nao existe xyz 999');
     |                       ^ Error: locator.fill: Test timeout of 30000ms exceeded.
  60 |     await page.waitForTimeout(500);
  61 |     await expect(page.getByText(/nenhum|vazio|não encontrado/i)).toBeVisible();
  62 |   });
  63 | 
  64 |   test('abre detalhe do cliente ao clicar', async ({ page }) => {
  65 |     await page.goto('/clientes');
  66 |     await page.waitForSelector('.MuiDataGrid-row');
  67 |     await page.locator('.MuiDataGrid-row').first().click();
  68 |     await page.screenshot({ path: 'e2e/screenshots/cliente-detalhe.png', fullPage: true });
  69 |   });
  70 | 
  71 |   test('confirma antes de excluir cliente', async ({ page }) => {
  72 |     await page.goto('/clientes');
  73 |     await page.waitForSelector('.MuiDataGrid-row');
  74 | 
  75 |     const deleteBtn = page
  76 |       .locator('.MuiDataGrid-row')
  77 |       .first()
  78 |       .getByRole('button', { name: /excluir|deletar|delete/i });
  79 | 
  80 |     if (await deleteBtn.isVisible().catch(() => false)) {
  81 |       await deleteBtn.click();
  82 |       await expect(page.getByRole('dialog')).toBeVisible();
  83 |       await expect(page.getByText(/confirmar|tem certeza/i)).toBeVisible();
  84 |       await page.getByRole('button', { name: /cancelar|não/i }).click();
  85 |       await expect(page.getByRole('dialog')).not.toBeVisible();
  86 |     }
  87 |   });
  88 | });
  89 | 
  90 | 
```