# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: 01-layout.spec.ts >> Layout e Navegação >> sidebar exibe todos os itens de menu
- Location: e2e/01-layout.spec.ts:9:3

# Error details

```
Error: expect(locator).toBeVisible() failed

Locator: getByText('Dashboard')
Expected: visible
Error: strict mode violation: getByText('Dashboard') resolved to 2 elements:
    1) <span class="MuiTypography-root MuiTypography-body1 MuiListItemText-primary css-rizt0-MuiTypography-root">Dashboard</span> aka getByRole('link', { name: 'Dashboard' })
    2) <span class="MuiTypography-root MuiTypography-body1 MuiListItemText-primary css-rizt0-MuiTypography-root">Dashboard</span> aka getByText('Dashboard').nth(1)

Call log:
  - Expect "toBeVisible" with timeout 5000ms
  - waiting for getByText('Dashboard')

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
          - text: /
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
          - heading "Dashboard" [level=5] [ref=e110]
          - generic [ref=e112]: Operacional
        - tablist [ref=e115]:
          - tab "Operacional" [selected] [ref=e116] [cursor=pointer]
          - tab "Gerencial" [ref=e117] [cursor=pointer]
        - generic [ref=e120]:
          - generic [ref=e124]:
            - img [ref=e125]
            - generic [ref=e128]:
              - generic [ref=e129]: OS ativas
              - heading "—" [level=6] [ref=e130]
          - generic [ref=e134]:
            - img [ref=e135]
            - generic [ref=e137]:
              - generic [ref=e138]: Em execução
              - heading "—" [level=6] [ref=e139]
          - generic [ref=e143]:
            - img [ref=e144]
            - generic [ref=e146]:
              - generic [ref=e147]: Estoque crítico
              - heading "—" [level=6] [ref=e148]
          - generic [ref=e152]:
            - img [ref=e153]
            - generic [ref=e155]:
              - generic [ref=e156]: Técnicos em serviço
              - heading "— / —" [level=6] [ref=e157]
          - generic [ref=e160]:
            - heading "Alertas" [level=6] [ref=e161]
            - alert [ref=e162]:
              - img [ref=e164]
              - generic [ref=e166]: Nenhum alerta ativo.
            - list
          - generic [ref=e168]:
            - heading "Pátio (compacto)" [level=6] [ref=e169]
            - generic [ref=e170]: Atualiza a cada 30s
```

# Test source

```ts
  1  | import { test, expect } from '@playwright/test';
  2  | import { loginMock } from './helpers/auth';
  3  | 
  4  | test.describe('Layout e Navegação', () => {
  5  |   test.beforeEach(async ({ page }) => {
  6  |     await loginMock(page);
  7  |   });
  8  | 
  9  |   test('sidebar exibe todos os itens de menu', async ({ page }) => {
  10 |     await page.goto('/');
  11 |     const itensEsperados = [
  12 |       'Dashboard',
  13 |       'Pátio',
  14 |       'Clientes',
  15 |       'Veículos',
  16 |       'Funcionários',
  17 |       'Estoque',
  18 |       'Serviços',
  19 |       'Ordens de Serviço',
  20 |       'Pesquisa Técnica',
  21 |       'CRM',
  22 |       'Relatórios',
  23 |       'Configurações',
  24 |     ];
  25 |     for (const item of itensEsperados) {
> 26 |       await expect(page.getByText(item)).toBeVisible();
     |                                          ^ Error: expect(locator).toBeVisible() failed
  27 |     }
  28 |   });
  29 | 
  30 |   test('navegação entre páginas funciona', async ({ page }) => {
  31 |     await page.goto('/');
  32 |     await page.getByText('Clientes').click();
  33 |     await expect(page).toHaveURL(/\/clientes/);
  34 | 
  35 |     await page.getByText('Estoque').click();
  36 |     await expect(page).toHaveURL(/\/estoque/);
  37 | 
  38 |     await page.getByText('Dashboard').click();
  39 |     await expect(page).toHaveURL(/\/dashboard/);
  40 |   });
  41 | 
  42 |   test('topbar exibe nome da oficina', async ({ page }) => {
  43 |     await page.goto('/');
  44 |     const topbar = page.locator('header');
  45 |     await expect(topbar).toBeVisible();
  46 |   });
  47 | 
  48 |   test('página 404 para rota inexistente', async ({ page }) => {
  49 |     await page.goto('/rota-que-nao-existe');
  50 |     await expect(page.getByText(/não encontrad|404|not found/i)).toBeVisible();
  51 |   });
  52 | 
  53 |   test('sidebar colapsa em tela pequena', async ({ page }) => {
  54 |     await page.setViewportSize({ width: 375, height: 812 });
  55 |     await page.goto('/');
  56 |     await page.screenshot({ path: 'e2e/screenshots/sidebar-mobile.png', fullPage: true });
  57 |   });
  58 | });
  59 | 
  60 | 
```