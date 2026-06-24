# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: 02-clientes.spec.ts >> Clientes >> cria cliente PF com sucesso
- Location: e2e/02-clientes.spec.ts:21:3

# Error details

```
Error: expect(locator).toBeVisible() failed

Locator: getByText(/salvo|sucesso|criado/i).or(getByText('Maria Playwright Teste'))
Expected: visible
Timeout: 8000ms
Error: element(s) not found

Call log:
  - Expect "toBeVisible" with timeout 8000ms
  - waiting for getByText(/salvo|sucesso|criado/i).or(getByText('Maria Playwright Teste'))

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
          - text: /clientes/novo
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
          - heading "Novo cliente" [level=5] [ref=e112]
        - generic [ref=e113]:
          - group [ref=e114]:
            - button "PF" [pressed] [ref=e115] [cursor=pointer]
            - button "PJ" [ref=e116] [cursor=pointer]
          - generic [ref=e117]:
            - generic [ref=e118]: Nome*
            - generic [ref=e119]:
              - textbox "Nome*" [ref=e120]: Maria Playwright Teste
              - group:
                - generic: Nome*
          - generic [ref=e121]:
            - generic: Documento
            - generic [ref=e122]:
              - textbox "Documento" [ref=e123]
              - group:
                - generic: Documento
          - generic [ref=e124]:
            - generic [ref=e125]:
              - generic [ref=e126]: Email
              - generic [ref=e127]:
                - textbox "Email" [ref=e128]: maria.playwright@teste.com
                - group:
                  - generic: Email
            - generic [ref=e129]:
              - generic [ref=e130]: Telefone
              - generic [ref=e131]:
                - textbox "Telefone" [ref=e132]: "34999990002"
                - group:
                  - generic: Telefone
            - generic [ref=e133]:
              - generic: WhatsApp
              - generic [ref=e134]:
                - textbox "WhatsApp" [ref=e135]
                - group:
                  - generic: WhatsApp
          - generic [ref=e136]:
            - generic: Data de nascimento
            - generic [ref=e137]:
              - textbox "Data de nascimento" [ref=e138]:
                - /placeholder: DD/MM/YYYY
              - button "Choose date" [ref=e140] [cursor=pointer]:
                - img [ref=e141]
              - group:
                - generic: Data de nascimento
          - generic [ref=e143]:
            - heading "Endereço" [level=3] [ref=e144]:
              - button "Endereço" [ref=e145] [cursor=pointer]:
                - generic [ref=e146]: Endereço
                - img [ref=e148]
            - generic: Logradouro
            - generic: Número
            - generic: Bairro
            - generic: Cidade
            - generic: UF
            - generic: CEP
          - generic [ref=e150]:
            - generic: Observações
            - generic [ref=e151]:
              - textbox "Observações" [ref=e152]
              - group:
                - generic: Observações
          - generic [ref=e153]:
            - button "Cancelar" [ref=e154] [cursor=pointer]
            - button "Salvar" [active] [ref=e155] [cursor=pointer]: Salvar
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
> 32 |     ).toBeVisible({ timeout: 8000 });
     |       ^ Error: expect(locator).toBeVisible() failed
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
  59 |     await searchInput.fill('zzz cliente que nao existe xyz 999');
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