# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: 05-estoque.spec.ts >> Estoque >> abre dialog de movimentação
- Location: e2e/05-estoque.spec.ts:28:3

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
          - text: /estoque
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
          - img [ref=e108]
          - heading "Estoque" [level=5] [ref=e110]
        - tablist [ref=e113]:
          - tab "Produtos" [selected] [ref=e114] [cursor=pointer]
          - tab "Movimentações" [ref=e115] [cursor=pointer]
          - tab "Pedidos de Compra" [ref=e116] [cursor=pointer]
        - generic [ref=e119]:
          - generic [ref=e120]:
            - heading "Produtos" [level=6] [ref=e121]
            - generic [ref=e122]:
              - generic: Buscar
              - generic [ref=e123]:
                - textbox "Buscar" [ref=e124]
                - group:
                  - generic: Buscar
            - generic [ref=e125]:
              - generic: Categoria
              - generic [ref=e126]:
                - combobox "Categoria" [ref=e127] [cursor=pointer]:
                  - option "Todas" [selected]
                  - option "PECA"
                  - option "FLUIDO"
                  - option "FILTRO"
                  - option "FERRAMENTA"
                  - option "CONSUMIVEL"
                  - option "OUTROS"
                - img
                - group:
                  - generic: Categoria
            - generic [ref=e128] [cursor=pointer]:
              - checkbox "Apenas alertas" [ref=e131]
              - generic [ref=e134]: Apenas alertas
            - button "Novo" [ref=e135] [cursor=pointer]:
              - img [ref=e137]
              - text: Novo
          - alert [ref=e139]:
            - img [ref=e141]
            - generic [ref=e143]: Network Error
          - generic [ref=e145]:
            - grid [ref=e146]:
              - row "Código Nome Categoria Estoque Mínimo Preço venda Ações" [ref=e147]:
                - columnheader "Código" [ref=e148] [cursor=pointer]:
                  - generic [ref=e150]: Código
                  - generic [ref=e151]:
                    - img
                - columnheader "Nome" [ref=e152] [cursor=pointer]:
                  - generic [ref=e154]: Nome
                  - generic [ref=e155]:
                    - img
                - columnheader "Categoria" [ref=e156] [cursor=pointer]:
                  - generic [ref=e158]: Categoria
                  - generic [ref=e159]:
                    - img
                - columnheader "Estoque" [ref=e160]:
                  - generic [ref=e162]: Estoque
                  - generic [ref=e163]:
                    - img
                - columnheader "Mínimo" [ref=e164] [cursor=pointer]:
                  - generic [ref=e166]: Mínimo
                  - generic [ref=e167]:
                    - img
                - columnheader "Preço venda" [ref=e168] [cursor=pointer]:
                  - generic [ref=e170]: Preço venda
                  - generic [ref=e171]:
                    - img
                - columnheader "Ações" [ref=e172]:
                  - generic [ref=e174]: Ações
                  - generic [ref=e175]:
                    - img
              - alert [ref=e178]:
                - img [ref=e180]
                - generic [ref=e182]: Nenhum produto encontrado.
              - rowgroup
            - generic [ref=e186]:
              - paragraph [ref=e187]: 0–0 of 0
              - generic [ref=e188]:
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
  4  | test.describe('Estoque', () => {
  5  |   test.beforeEach(async ({ page }) => {
  6  |     await loginMock(page);
  7  |   });
  8  | 
  9  |   test('exibe badge de alerta em produtos abaixo do mínimo', async ({ page }) => {
  10 |     await page.goto('/estoque');
  11 |     await page.waitForSelector('.MuiDataGrid-root');
  12 |     await page.screenshot({ path: 'e2e/screenshots/estoque-alertas.png', fullPage: true });
  13 |   });
  14 | 
  15 |   test('filtro "apenas alertas" funciona', async ({ page }) => {
  16 |     await page.goto('/estoque');
  17 |     const filtroAlerta = page
  18 |       .getByRole('button', { name: /alertas|crítico/i })
  19 |       .or(page.getByLabel(/apenas alertas/i));
  20 | 
  21 |     if (await filtroAlerta.isVisible().catch(() => false)) {
  22 |       await filtroAlerta.click();
  23 |       await page.waitForTimeout(300);
  24 |       await page.screenshot({ path: 'e2e/screenshots/estoque-apenas-alertas.png', fullPage: true });
  25 |     }
  26 |   });
  27 | 
  28 |   test('abre dialog de movimentação', async ({ page }) => {
  29 |     await page.goto('/estoque');
> 30 |     await page.waitForSelector('.MuiDataGrid-row');
     |                ^ Error: page.waitForSelector: Test timeout of 30000ms exceeded.
  31 | 
  32 |     const btnMovimentar = page.getByRole('button', { name: /movimentar|entrada|saída/i });
  33 |     if (await btnMovimentar.isVisible().catch(() => false)) {
  34 |       await btnMovimentar.click();
  35 |       await expect(page.getByRole('dialog')).toBeVisible();
  36 |     }
  37 |   });
  38 | 
  39 |   test('tabs de estoque navegam corretamente', async ({ page }) => {
  40 |     await page.goto('/estoque');
  41 |     const tabs = ['Produtos', 'Movimentações', 'Pedidos de Compra'];
  42 |     for (const tab of tabs) {
  43 |       const tabEl = page.getByRole('tab', { name: tab });
  44 |       if (await tabEl.isVisible().catch(() => false)) {
  45 |         await tabEl.click();
  46 |         await expect(tabEl).toHaveAttribute('aria-selected', 'true');
  47 |       }
  48 |     }
  49 |   });
  50 | });
  51 | 
  52 | 
```