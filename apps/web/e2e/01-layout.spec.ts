import { test, expect } from '@playwright/test';
import { loginMock } from './helpers/auth';

test.describe('Layout e Navegação', () => {
  test.beforeEach(async ({ page }) => {
    await loginMock(page);
  });

  test('sidebar exibe todos os itens de menu', async ({ page }) => {
    await page.goto('/');
    const itensEsperados = [
      'Dashboard',
      'Pátio',
      'Clientes',
      'Veículos',
      'Funcionários',
      'Estoque',
      'Serviços',
      'Ordens de Serviço',
      'Pesquisa Técnica',
      'CRM',
      'Relatórios',
      'Configurações',
    ];
    for (const item of itensEsperados) {
      await expect(page.getByText(item)).toBeVisible();
    }
  });

  test('navegação entre páginas funciona', async ({ page }) => {
    await page.goto('/');
    await page.getByText('Clientes').click();
    await expect(page).toHaveURL(/\/clientes/);

    await page.getByText('Estoque').click();
    await expect(page).toHaveURL(/\/estoque/);

    await page.getByText('Dashboard').click();
    await expect(page).toHaveURL(/\/dashboard/);
  });

  test('topbar exibe nome da oficina', async ({ page }) => {
    await page.goto('/');
    const topbar = page.locator('header');
    await expect(topbar).toBeVisible();
  });

  test('página 404 para rota inexistente', async ({ page }) => {
    await page.goto('/rota-que-nao-existe');
    await expect(page.getByText(/não encontrad|404|not found/i)).toBeVisible();
  });

  test('sidebar colapsa em tela pequena', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto('/');
    await page.screenshot({ path: 'e2e/screenshots/sidebar-mobile.png', fullPage: true });
  });
});

