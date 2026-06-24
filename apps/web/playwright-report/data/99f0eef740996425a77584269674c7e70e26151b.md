# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: 04-funcionarios.spec.ts >> Funcionários >> chips de especialidades aparecem no formulário
- Location: e2e/04-funcionarios.spec.ts:21:3

# Error details

```
Error: locator.fill: Error: strict mode violation: getByLabel(/especialidades/i).or(getByPlaceholder(/especialidade/i)) resolved to 2 elements:
    1) <input value="" id=":rh:" type="text" role="combobox" autocomplete="off" spellcheck="false" aria-invalid="false" aria-expanded="true" autocapitalize="none" aria-autocomplete="list" aria-controls=":rh:-listbox" class="MuiInputBase-input MuiOutlinedInput-input MuiAutocomplete-input MuiAutocomplete-inputFocused css-16wblaj-MuiInputBase-input-MuiOutlinedInput-input"/> aka getByRole('combobox', { name: 'Especialidades' })
    2) <ul role="listbox" id=":rh:-listbox" aria-labelledby=":rh:-label" class="MuiAutocomplete-listbox css-19166iz-MuiAutocomplete-listbox">…</ul> aka getByRole('listbox', { name: 'Especialidades' })

Call log:
  - waiting for getByLabel(/especialidades/i).or(getByPlaceholder(/especialidade/i))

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
          - text: /funcionarios/novo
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
          - heading "Novo funcionário" [level=5] [ref=e112]
        - generic [ref=e113]:
          - generic [ref=e114]:
            - generic: Nome*
            - generic [ref=e115]:
              - textbox "Nome*" [ref=e116]
              - group:
                - generic: Nome*
          - generic [ref=e117]:
            - generic [ref=e118]:
              - generic: Documento
              - generic [ref=e119]:
                - textbox "Documento" [ref=e120]
                - group:
                  - generic: Documento
            - generic [ref=e121]:
              - generic: Telefone
              - generic [ref=e122]:
                - textbox "Telefone" [ref=e123]
                - group:
                  - generic: Telefone
          - generic [ref=e124]:
            - generic: Email
            - generic [ref=e125]:
              - textbox "Email" [ref=e126]
              - group:
                - generic: Email
          - generic [ref=e128]:
            - generic [ref=e129]: Especialidades
            - generic [ref=e130]:
              - combobox "Especialidades" [expanded] [active] [ref=e131]
              - group:
                - generic: Especialidades
          - group [ref=e132]:
            - button "Percentual" [pressed] [ref=e133] [cursor=pointer]
            - button "Valor fixo" [ref=e134] [cursor=pointer]
          - generic [ref=e135]:
            - generic [ref=e136]:
              - generic [ref=e137]: Percentual comissão (0-1)
              - generic [ref=e138]:
                - spinbutton "Percentual comissão (0-1)" [ref=e139]: "0.1"
                - group:
                  - generic: Percentual comissão (0-1)
            - generic [ref=e140]:
              - generic [ref=e141]: Valor hora
              - generic [ref=e142]:
                - spinbutton "Valor hora" [ref=e143]: "0"
                - group:
                  - generic: Valor hora
          - generic [ref=e144]:
            - button "Cancelar" [ref=e145] [cursor=pointer]
            - button "Salvar" [ref=e146] [cursor=pointer]
  - listbox "Especialidades" [ref=e148]:
    - option "freios" [ref=e149] [cursor=pointer]
    - option "motor" [ref=e150] [cursor=pointer]
    - option "elétrica" [ref=e151] [cursor=pointer]
    - option "suspensão" [ref=e152] [cursor=pointer]
    - option "câmbio" [ref=e153] [cursor=pointer]
    - option "ar-condicionado" [ref=e154] [cursor=pointer]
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
  17 |     await btn.click();
  18 |     await expect(page).toHaveURL(/\/funcionarios\/novo/);
  19 |   });
  20 | 
  21 |   test('chips de especialidades aparecem no formulário', async ({ page }) => {
  22 |     await page.goto('/funcionarios/novo');
  23 |     const esp = page.getByLabel(/especialidades/i).or(page.getByPlaceholder(/especialidade/i));
  24 |     await esp.click();
> 25 |     await esp.fill('freios');
     |               ^ Error: locator.fill: Error: strict mode violation: getByLabel(/especialidades/i).or(getByPlaceholder(/especialidade/i)) resolved to 2 elements:
  26 |     await page.keyboard.press('Enter');
  27 |     await expect(page.getByText(/freios/i)).toBeVisible();
  28 |   });
  29 | });
  30 | 
  31 | 
```