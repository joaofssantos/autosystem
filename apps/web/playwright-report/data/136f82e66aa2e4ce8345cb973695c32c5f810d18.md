# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: 06-os.spec.ts >> Ordem de Serviço >> wizard de nova OS — etapa 1 exige cliente
- Location: e2e/06-os.spec.ts:15:3

# Error details

```
Test timeout of 30000ms exceeded.
```

```
Error: locator.click: Test timeout of 30000ms exceeded.
Call log:
  - waiting for getByRole('button', { name: /próximo|avançar|next/i })
    - locator resolved to <button disabled tabindex="-1" type="button" class="MuiButtonBase-root MuiButton-root MuiButton-contained MuiButton-containedPrimary MuiButton-sizeMedium MuiButton-containedSizeMedium MuiButton-colorPrimary Mui-disabled MuiButton-root MuiButton-contained MuiButton-containedPrimary MuiButton-sizeMedium MuiButton-containedSizeMedium MuiButton-colorPrimary css-pcby7e-MuiButtonBase-root-MuiButton-root">Próximo</button>
  - attempting click action
    2 × waiting for element to be visible, enabled and stable
      - element is not enabled
    - retrying click action
    - waiting 20ms
    2 × waiting for element to be visible, enabled and stable
      - element is not enabled
    - retrying click action
      - waiting 100ms
    58 × waiting for element to be visible, enabled and stable
       - element is not enabled
     - retrying click action
       - waiting 500ms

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
          - text: /os/nova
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
        - heading "Nova OS" [level=5] [ref=e107]
        - generic [ref=e108]:
          - generic [ref=e110]:
            - img [ref=e112]:
              - generic [ref=e114]: "1"
            - generic [ref=e116]: Cliente
          - generic [ref=e120]:
            - img [ref=e122]:
              - generic [ref=e124]: "2"
            - generic [ref=e126]: Veículo
          - generic [ref=e130]:
            - img [ref=e132]:
              - generic [ref=e134]: "3"
            - generic [ref=e136]: Dados
        - generic [ref=e137]:
          - heading "Selecionar cliente" [level=6] [ref=e138]
          - generic [ref=e140]:
            - generic: Buscar cliente (nome)
            - generic [ref=e141]:
              - combobox "Buscar cliente (nome)" [ref=e142]
              - button "Open" [ref=e144] [cursor=pointer]:
                - img [ref=e145]
              - group:
                - generic: Buscar cliente (nome)
        - generic [ref=e147]:
          - button "Voltar" [disabled]
          - button "Próximo" [disabled]
```

# Test source

```ts
  1  | import { test, expect } from '@playwright/test';
  2  | import { loginMock } from './helpers/auth';
  3  | 
  4  | test.describe('Ordem de Serviço', () => {
  5  |   test.beforeEach(async ({ page }) => {
  6  |     await loginMock(page);
  7  |   });
  8  | 
  9  |   test('lista OS com filtro por status', async ({ page }) => {
  10 |     await page.goto('/os');
  11 |     await expect(page.locator('.MuiDataGrid-root')).toBeVisible({ timeout: 10000 });
  12 |     await page.screenshot({ path: 'e2e/screenshots/os-lista.png', fullPage: true });
  13 |   });
  14 | 
  15 |   test('wizard de nova OS — etapa 1 exige cliente', async ({ page }) => {
  16 |     await page.goto('/os/nova');
> 17 |     await page.getByRole('button', { name: /próximo|avançar|next/i }).click();
     |                                                                       ^ Error: locator.click: Test timeout of 30000ms exceeded.
  18 |     await expect(page.getByText(/selecione um cliente|obrigatório/i)).toBeVisible();
  19 |   });
  20 | 
  21 |   test('wizard de nova OS — navega pelas 3 etapas (quando possível)', async ({ page }) => {
  22 |     await page.goto('/os/nova');
  23 |     await page.screenshot({ path: 'e2e/screenshots/os-wizard-etapa1.png', fullPage: true });
  24 | 
  25 |     const clienteSearch = page.getByPlaceholder(/buscar cliente/i).or(page.getByLabel(/cliente/i));
  26 |     await clienteSearch.fill('Maria');
  27 |     await page.waitForTimeout(600);
  28 | 
  29 |     const primeiraOpcao = page.locator('.MuiAutocomplete-listbox li').first();
  30 |     if (await primeiraOpcao.isVisible().catch(() => false)) {
  31 |       await primeiraOpcao.click();
  32 |       await page.getByRole('button', { name: /próximo|avançar/i }).click();
  33 |       await page.screenshot({ path: 'e2e/screenshots/os-wizard-etapa2.png', fullPage: true });
  34 | 
  35 |       const veiculoCard = page.locator('[data-testid=\"veiculo-card\"]').first();
  36 |       if (await veiculoCard.isVisible().catch(() => false)) {
  37 |         await veiculoCard.click();
  38 |         await page.getByRole('button', { name: /próximo|avançar/i }).click();
  39 |         await page.screenshot({ path: 'e2e/screenshots/os-wizard-etapa3.png', fullPage: true });
  40 |       }
  41 |     }
  42 |   });
  43 | 
  44 |   test('página de detalhe da OS exibe número e status', async ({ page }) => {
  45 |     await page.goto('/os');
  46 |     await page.waitForSelector('.MuiDataGrid-row');
  47 |     await page.locator('.MuiDataGrid-row').first().click();
  48 |     await page.waitForURL(/\/os\/.+/);
  49 | 
  50 |     await expect(page.getByText(/OS-\d+/)).toBeVisible();
  51 |     await expect(page.getByText(/ABERTA|EM_EXECUCAO|PRONTA|ENTREGUE|CANCELADA/i)).toBeVisible();
  52 | 
  53 |     await page.screenshot({ path: 'e2e/screenshots/os-detalhe.png', fullPage: true });
  54 |   });
  55 | 
  56 |   test('adicionar item abre dialog com toggle PEÇA/MÃO DE OBRA', async ({ page }) => {
  57 |     await page.goto('/os');
  58 |     await page.waitForSelector('.MuiDataGrid-row');
  59 |     await page.locator('.MuiDataGrid-row').first().click();
  60 |     await page.waitForURL(/\/os\/.+/);
  61 | 
  62 |     const btnAddItem = page.getByRole('button', { name: /adicionar item|novo item/i });
  63 |     if (await btnAddItem.isVisible().catch(() => false)) {
  64 |       await btnAddItem.click();
  65 |       await expect(page.getByRole('dialog')).toBeVisible();
  66 |       await expect(page.getByText(/peça|mão de obra/i)).toBeVisible();
  67 |       await page.screenshot({ path: 'e2e/screenshots/os-add-item-dialog.png', fullPage: true });
  68 |     }
  69 |   });
  70 | 
  71 |   test('resumo financeiro exibe totais', async ({ page }) => {
  72 |     await page.goto('/os');
  73 |     await page.waitForSelector('.MuiDataGrid-row');
  74 |     await page.locator('.MuiDataGrid-row').first().click();
  75 |     await page.waitForURL(/\/os\/.+/);
  76 | 
  77 |     await expect(page.getByText(/total peças|total mão de obra|total/i)).toBeVisible();
  78 |     await page.screenshot({ path: 'e2e/screenshots/os-resumo-financeiro.png', fullPage: true });
  79 |   });
  80 | });
  81 | 
  82 | 
```