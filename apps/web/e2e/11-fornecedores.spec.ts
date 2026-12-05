import { test, expect } from '@playwright/test';
import { loginMock } from './helpers/auth';

// VIS-002: a rota /fornecedores existe mas não tinha ação de criação navegável na UI —
// este spec cobre lista + botão "Novo Fornecedor" (data-testid="btn-novo-fornecedor").
test.describe('Fornecedores', () => {
  test.beforeEach(async ({ page }) => {
    await loginMock(page);
  });

  test('lista fornecedores com DataGrid', async ({ page }) => {
    await page.goto('/fornecedores');
    await expect(page.locator('.MuiDataGrid-root')).toBeVisible({ timeout: 10000 });
  });

  test('botão Novo Fornecedor tem data-testid e navega para /fornecedores/novo', async ({ page }) => {
    await page.goto('/fornecedores');
    const btn = page.getByTestId('btn-novo-fornecedor');
    await expect(btn).toBeVisible();
    await btn.click();
    await expect(page).toHaveURL(/\/fornecedores\/novo/);
  });
});
