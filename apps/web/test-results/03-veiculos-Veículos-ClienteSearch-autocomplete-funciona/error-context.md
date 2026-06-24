# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: 03-veiculos.spec.ts >> Veículos >> ClienteSearch autocomplete funciona
- Location: e2e/03-veiculos.spec.ts:33:3

# Error details

```
Error: expect(locator).toBeVisible() failed

Locator: locator('.MuiAutocomplete-listbox')
Expected: visible
Timeout: 5000ms
Error: element(s) not found

Call log:
  - Expect "toBeVisible" with timeout 5000ms
  - waiting for locator('.MuiAutocomplete-listbox')

```

# Page snapshot

```yaml
- generic [ref=e1]:
  - text: in
  - generic [ref=e3]:
    - banner [ref=e4]:
      - generic [ref=e5]:
        - generic [ref=e6]:
          - heading "Oficina" [level=6] [ref=e7]
          - text: /veiculos/novo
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
          - button "Voltar" [ref=e108] [cursor=pointer]:
            - img [ref=e110]
            - text: Voltar
          - heading "Novo veículo" [level=5] [ref=e112]
        - generic [ref=e113]:
          - generic [ref=e115]:
            - generic [ref=e116]: Cliente*
            - generic [ref=e117]:
              - combobox "Cliente*" [active] [ref=e118]: Maria
              - button "Close" [ref=e120] [cursor=pointer]:
                - img [ref=e121]
              - group:
                - generic: Cliente*
          - generic [ref=e123]:
            - generic: Placa*
            - generic [ref=e124]:
              - textbox "Placa*" [ref=e125]
              - group:
                - generic: Placa*
          - generic [ref=e126]:
            - generic [ref=e127]:
              - generic: Marca*
              - generic [ref=e128]:
                - textbox "Marca*" [ref=e129]
                - group:
                  - generic: Marca*
            - generic [ref=e130]:
              - generic: Modelo*
              - generic [ref=e131]:
                - textbox "Modelo*" [ref=e132]
                - group:
                  - generic: Modelo*
            - generic [ref=e133]:
              - generic [ref=e134]: Ano*
              - generic [ref=e135]:
                - spinbutton "Ano*" [ref=e136]: "2026"
                - group:
                  - generic: Ano*
          - generic [ref=e137]:
            - generic [ref=e138]:
              - generic: Cor
              - generic [ref=e139]:
                - textbox "Cor" [ref=e140]
                - group:
                  - generic: Cor
            - generic [ref=e141]:
              - generic [ref=e142]: KM
              - generic [ref=e143]:
                - spinbutton "KM" [ref=e144]: "0"
                - group:
                  - generic: KM
            - generic [ref=e145]:
              - generic: Combustível
              - generic [ref=e146]:
                - textbox "Combustível" [ref=e147]
                - group:
                  - generic: Combustível
          - generic [ref=e148]:
            - generic [ref=e149]:
              - generic: Chassi
              - generic [ref=e150]:
                - textbox "Chassi" [ref=e151]
                - group:
                  - generic: Chassi
            - generic [ref=e152]:
              - generic: Renavam
              - generic [ref=e153]:
                - textbox "Renavam" [ref=e154]
                - group:
                  - generic: Renavam
          - generic [ref=e155]:
            - button "Cancelar" [ref=e156] [cursor=pointer]
            - button "Salvar" [ref=e157] [cursor=pointer]
  - generic [ref=e158]: No options
```

# Test source

```ts
  1  | import { test, expect } from '@playwright/test';
  2  | import { loginMock } from './helpers/auth';
  3  | 
  4  | test.describe('Veículos', () => {
  5  |   test.beforeEach(async ({ page }) => {
  6  |     await loginMock(page);
  7  |   });
  8  | 
  9  |   test('lista veículos com placa em destaque', async ({ page }) => {
  10 |     await page.goto('/veiculos');
  11 |     await expect(page.locator('.MuiDataGrid-root')).toBeVisible({ timeout: 10000 });
  12 |     await page.screenshot({ path: 'e2e/screenshots/veiculos-lista.png', fullPage: true });
  13 |   });
  14 | 
  15 |   test('campo placa aceita apenas formato válido', async ({ page }) => {
  16 |     await page.goto('/veiculos/novo');
  17 | 
  18 |     const placaInput = page.getByLabel(/placa/i);
  19 |     await placaInput.fill('invalido123');
  20 |     await page.getByRole('button', { name: /salvar/i }).click();
  21 | 
  22 |     await expect(page.getByText(/placa inválida|formato/i)).toBeVisible();
  23 |   });
  24 | 
  25 |   test('placa é convertida para maiúsculas automaticamente', async ({ page }) => {
  26 |     await page.goto('/veiculos/novo');
  27 |     const placaInput = page.getByLabel(/placa/i);
  28 |     await placaInput.fill('abc1234');
  29 |     await placaInput.blur();
  30 |     await expect(placaInput).toHaveValue('ABC1234');
  31 |   });
  32 | 
  33 |   test('ClienteSearch autocomplete funciona', async ({ page }) => {
  34 |     await page.goto('/veiculos/novo');
  35 |     const clienteSearch = page.getByLabel(/cliente/i).or(page.getByPlaceholder(/buscar cliente/i));
  36 |     await clienteSearch.fill('Maria');
  37 |     await page.waitForTimeout(700);
> 38 |     await expect(page.locator('.MuiAutocomplete-listbox')).toBeVisible();
     |                                                            ^ Error: expect(locator).toBeVisible() failed
  39 |   });
  40 | });
  41 | 
  42 | 
```