import { test, expect } from '@playwright/test';
import { loginMock } from './helpers/auth';

test.describe('Funcionários', () => {
  test.beforeEach(async ({ page }) => {
    await loginMock(page);
  });

  test('lista funcionários com DataGrid', async ({ page }) => {
    await page.goto('/funcionarios');
    await expect(page.locator('.MuiDataGrid-root')).toBeVisible({ timeout: 10000 });
  });

  test('abre formulário de novo funcionário', async ({ page }) => {
    await page.goto('/funcionarios');
    const btn = page.getByRole('button', { name: /novo|adicionar/i });
    await btn.click();
    await expect(page).toHaveURL(/\/funcionarios\/novo/);
  });

  test('chips de especialidades aparecem no formulário', async ({ page }) => {
    await page.goto('/funcionarios/novo');
    const esp = page.getByLabel(/especialidades/i).or(page.getByPlaceholder(/especialidade/i));
    await esp.click();
    await esp.fill('freios');
    await page.keyboard.press('Enter');
    await expect(page.getByText(/freios/i)).toBeVisible();
  });
});

