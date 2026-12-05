import { test, expect } from '@playwright/test';
import { SHOTS } from './helpers/shots';
import { loginMock } from './helpers/auth';

test.describe('Clientes', () => {
  test.beforeEach(async ({ page }) => {
    await loginMock(page);
  });

  test('exibe lista de clientes com DataGrid', async ({ page }) => {
    await page.goto('/clientes');
    await expect(page.locator('.MuiDataGrid-root')).toBeVisible({ timeout: 10000 });
  });

  test('abre formulário de novo cliente', async ({ page }) => {
    await page.goto('/clientes');
    // O botão navega via react-router Link (renderiza <a>, não <button>), então o seletor
    // por role="button" nunca resolvia — usamos o data-testid estável (VIS-001).
    await page.getByTestId('btn-novo-cliente').click();
    await expect(page).toHaveURL(/\/clientes\/novo/);
    await expect(page.getByLabel(/nome/i)).toBeVisible();
  });

  // VIS-001: botão "Novo Cliente" deve ter data-testid estável e navegar para /clientes/novo.
  test('botão Novo Cliente tem data-testid e navega para /clientes/novo', async ({ page }) => {
    await page.goto('/clientes');
    const btn = page.getByTestId('btn-novo-cliente');
    await expect(btn).toBeVisible();
    await btn.click();
    await expect(page).toHaveURL(/\/clientes\/novo/);
  });

  test('cria cliente PF com sucesso', async ({ page }) => {
    await page.goto('/clientes/novo');

    await page.getByLabel(/nome/i).fill('Maria Playwright Teste');
    await page.getByLabel(/telefone/i).fill('34999990002');
    await page.getByLabel(/email/i).fill('maria.playwright@teste.com');

    await page.getByRole('button', { name: /salvar/i }).click();

    await expect(
      page.getByText(/salvo|sucesso|criado/i).or(page.getByText('Maria Playwright Teste')),
    ).toBeVisible({ timeout: 8000 });
  });

  test('valida campos obrigatórios no formulário', async ({ page }) => {
    await page.goto('/clientes/novo');
    await page.getByRole('button', { name: /salvar/i }).click();
    // Sem "nome" na alternação: o label do campo ("Nome*") também contém a palavra e causava
    // strict-mode violation — "obrigatório"/"required" já identifica a mensagem de erro real.
    await expect(page.getByText(/obrigatório|required/i)).toBeVisible();
  });

  test('busca filtra clientes em tempo real', async ({ page }) => {
    await page.goto('/clientes');
    await page.waitForSelector('.MuiDataGrid-root');

    // O campo de busca é um MUI TextField com label flutuante "Buscar" (não usa placeholder),
    // por isso getByLabel entra no fallback junto com o getByPlaceholder original.
    const searchInput = page
      .getByPlaceholder(/buscar|pesquisar/i)
      .or(page.locator('input[type=\"search\"]'))
      .or(page.getByLabel(/buscar|pesquisar/i));

    await searchInput.fill('Maria');
    await page.waitForTimeout(500);
    await page.screenshot({ path: `${SHOTS}/clientes-busca.png`, fullPage: true });
  });

  test('exibe estado vazio quando não há clientes', async ({ page }) => {
    await page.goto('/clientes');
    // O campo de busca é um MUI TextField com label flutuante "Buscar" (não usa placeholder),
    // por isso getByLabel entra no fallback junto com o getByPlaceholder original.
    const searchInput = page
      .getByPlaceholder(/buscar|pesquisar/i)
      .or(page.locator('input[type=\"search\"]'))
      .or(page.getByLabel(/buscar|pesquisar/i));
    await searchInput.fill('zzz cliente que nao existe xyz 999');
    await page.waitForTimeout(500);
    await expect(page.getByText(/nenhum|vazio|não encontrado/i)).toBeVisible();
  });

  test('abre detalhe do cliente ao clicar', async ({ page }) => {
    await page.goto('/clientes');
    await page.waitForSelector('.MuiDataGrid-row');
    await page.locator('.MuiDataGrid-row').first().click();
    await page.screenshot({ path: `${SHOTS}/cliente-detalhe.png`, fullPage: true });
  });

  test('confirma antes de excluir cliente', async ({ page }) => {
    await page.goto('/clientes');
    await page.waitForSelector('.MuiDataGrid-row');

    const deleteBtn = page
      .locator('.MuiDataGrid-row')
      .first()
      .getByRole('button', { name: /excluir|deletar|delete/i });

    if (await deleteBtn.isVisible().catch(() => false)) {
      await deleteBtn.click();
      await expect(page.getByRole('dialog')).toBeVisible();
      await expect(page.getByText(/confirmar|tem certeza/i)).toBeVisible();
      await page.getByRole('button', { name: /cancelar|não/i }).click();
      await expect(page.getByRole('dialog')).not.toBeVisible();
    }
  });
});

