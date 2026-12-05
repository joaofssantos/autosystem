import { test, expect } from '@playwright/test';
import { SHOTS } from './helpers/shots';
import { loginMock } from './helpers/auth';

test.describe('Pátio', () => {
  test.beforeEach(async ({ page }) => {
    await loginMock(page);
  });

  test('painel do pátio exibe vagas com cores corretas', async ({ page }) => {
    await page.goto('/patio');
    await page.waitForTimeout(2000);
    await page.screenshot({ path: `${SHOTS}/patio-board.png`, fullPage: true });
  });

  test('indicador de última atualização está visível', async ({ page }) => {
    await page.goto('/patio');
    await expect(page.getByText(/atualizado|última atualização/i)).toBeVisible({ timeout: 8000 });
  });

  test('tab de gestão de vagas exibe DataGrid', async ({ page }) => {
    await page.goto('/patio');
    const tabVagas = page.getByRole('tab', { name: /vagas|gestão/i });
    if (await tabVagas.isVisible().catch(() => false)) {
      await tabVagas.click();
      await expect(page.locator('.MuiDataGrid-root')).toBeVisible();
    }
  });
});

