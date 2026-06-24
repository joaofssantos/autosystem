import { test, expect } from '@playwright/test';
import { loginMock } from './helpers/auth';

test.describe('Formulários e Feedback', () => {
  test.beforeEach(async ({ page }) => {
    await loginMock(page);
  });

  test('Snackbar de sucesso aparece após criar registro (fornecedor)', async ({ page }) => {
    await page.goto('/fornecedores/novo');
    await page.getByLabel(/nome/i).fill('Fornecedor Playwright');
    await page.getByRole('button', { name: /salvar/i }).click();

    await expect(page.locator('.MuiSnackbar-root').or(page.getByRole('alert'))).toBeVisible({ timeout: 8000 });
  });

  test('ConfirmDialog aparece antes de excluir', async ({ page }) => {
    await page.goto('/fornecedores');
    await page.waitForSelector('.MuiDataGrid-row');

    const deleteBtn = page.locator('.MuiDataGrid-row').first().getByRole('button', { name: /excluir|deletar/i });
    if (await deleteBtn.isVisible().catch(() => false)) {
      await deleteBtn.click();
      await expect(page.getByRole('dialog')).toBeVisible();
    }
  });

  test('loading skeleton aparece durante carregamento', async ({ page }) => {
    await page.route('**/api/**', async (route) => {
      await new Promise((r) => setTimeout(r, 800));
      await route.continue();
    });
    await page.goto('/clientes');
    await expect(page.locator('.MuiSkeleton-root')).toBeVisible();
    await page.screenshot({ path: 'e2e/screenshots/loading-skeleton.png', fullPage: true });
  });

  test('mensagem de erro aparece quando API falha', async ({ page }) => {
    await page.route('**/api/v1/clientes**', (route) => route.abort());
    await page.goto('/clientes');
    await expect(page.locator('.MuiAlert-root').or(page.getByText(/erro|falha|tente novamente/i))).toBeVisible({
      timeout: 8000,
    });
    await page.screenshot({ path: 'e2e/screenshots/erro-api.png', fullPage: true });
  });
});

