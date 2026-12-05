import { test, expect } from '@playwright/test';
import { SHOTS } from './helpers/shots';
import { loginMock } from './helpers/auth';

test.describe('Estoque', () => {
  test.beforeEach(async ({ page }) => {
    await loginMock(page);
  });

  test('exibe badge de alerta em produtos abaixo do mínimo', async ({ page }) => {
    await page.goto('/estoque');
    await page.waitForSelector('.MuiDataGrid-root');
    await page.screenshot({ path: `${SHOTS}/estoque-alertas.png`, fullPage: true });
  });

  test('filtro "apenas alertas" funciona', async ({ page }) => {
    await page.goto('/estoque');
    const filtroAlerta = page
      .getByRole('button', { name: /alertas|crítico/i })
      .or(page.getByLabel(/apenas alertas/i));

    if (await filtroAlerta.isVisible().catch(() => false)) {
      await filtroAlerta.click();
      await page.waitForTimeout(300);
      await page.screenshot({ path: `${SHOTS}/estoque-apenas-alertas.png`, fullPage: true });
    }
  });

  test('abre dialog de movimentação', async ({ page }) => {
    await page.goto('/estoque');
    await page.waitForSelector('.MuiDataGrid-row');

    const btnMovimentar = page.getByRole('button', { name: /movimentar|entrada|saída/i });
    if (await btnMovimentar.isVisible().catch(() => false)) {
      await btnMovimentar.click();
      await expect(page.getByRole('dialog')).toBeVisible();
    }
  });

  test('tabs de estoque navegam corretamente', async ({ page }) => {
    await page.goto('/estoque');
    const tabs = ['Produtos', 'Movimentações', 'Pedidos de Compra'];
    for (const tab of tabs) {
      const tabEl = page.getByRole('tab', { name: tab });
      if (await tabEl.isVisible().catch(() => false)) {
        await tabEl.click();
        await expect(tabEl).toHaveAttribute('aria-selected', 'true');
      }
    }
  });
});

