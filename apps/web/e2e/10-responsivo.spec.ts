import { test, expect } from '@playwright/test';
import { SHOTS } from './helpers/shots';
import { loginMock } from './helpers/auth';

const VIEWPORTS: Record<string, { width: number; height: number }> = {
  mobile: { width: 375, height: 812 }, // iPhone 14
  tablet: { width: 768, height: 1024 }, // iPad
  desktop: { width: 1440, height: 900 }, // Desktop
};

test.describe('Responsividade', () => {
  for (const [device, viewport] of Object.entries(VIEWPORTS)) {
    test(`dashboard renderiza em ${device}`, async ({ page }) => {
      await page.setViewportSize(viewport);
      await loginMock(page);
      await page.goto('/dashboard');
      await page.waitForTimeout(1500);
      await page.screenshot({ path: `${SHOTS}/responsivo-dashboard-${device}.png`, fullPage: true });
      const bodyWidth = await page.evaluate(() => document.body.scrollWidth);
      expect(bodyWidth).toBeLessThanOrEqual(viewport.width + 20);
    });

    test(`lista de OS renderiza em ${device}`, async ({ page }) => {
      await page.setViewportSize(viewport);
      await loginMock(page);
      await page.goto('/os');
      await page.waitForTimeout(1500);
      await page.screenshot({ path: `${SHOTS}/responsivo-os-${device}.png`, fullPage: true });
    });

    test(`formulário de cliente renderiza em ${device}`, async ({ page }) => {
      await page.setViewportSize(viewport);
      await loginMock(page);
      await page.goto('/clientes/novo');
      await page.waitForTimeout(1000);
      await page.screenshot({ path: `${SHOTS}/responsivo-form-${device}.png`, fullPage: true });
    });
  }
});

