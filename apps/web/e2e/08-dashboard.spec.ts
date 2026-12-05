import { test, expect } from '@playwright/test';
import { SHOTS } from './helpers/shots';
import { loginMock } from './helpers/auth';

test.describe('Dashboard', () => {
  test.beforeEach(async ({ page }) => {
    await loginMock(page);
  });

  test('dashboard operacional carrega sem erro', async ({ page }) => {
    await page.goto('/dashboard');
    await expect(page.getByText(/erro|error|falha/i)).not.toBeVisible({ timeout: 8000 });
    await page.screenshot({ path: `${SHOTS}/dashboard-operacional.png`, fullPage: true });
  });

  test('KPI cards estão visíveis', async ({ page }) => {
    await page.goto('/dashboard');
    await page.waitForTimeout(1500);
    const kpiCards = page.locator('[data-testid="kpi-card"]').or(page.getByText(/OS ativas|faturamento|técnicos/i));
    await expect(kpiCards.first()).toBeVisible({ timeout: 8000 });
  });

  test('toggle operacional/gerencial funciona (quando presente)', async ({ page }) => {
    await page.goto('/dashboard');
    const tabGerencial = page.getByRole('tab', { name: /gerencial/i }).or(page.getByRole('button', { name: /gerencial/i }));
    if (await tabGerencial.isVisible().catch(() => false)) {
      await tabGerencial.click();
      await page.waitForTimeout(1000);
      await page.screenshot({ path: `${SHOTS}/dashboard-gerencial.png`, fullPage: true });
    }
  });

  test('gráfico de receita por dia renderiza (quando presente)', async ({ page }) => {
    await page.goto('/dashboard');
    const tabGerencial = page.getByRole('tab', { name: /gerencial/i });
    if (await tabGerencial.isVisible().catch(() => false)) {
      await tabGerencial.click();
      await expect(page.locator('svg.recharts-surface')).toBeVisible({ timeout: 8000 });
    }
  });
});

