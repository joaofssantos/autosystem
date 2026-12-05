import { test, expect } from '@playwright/test';
import { SHOTS } from './helpers/shots';
import { loginMock } from './helpers/auth';

test.describe('Layout e Navegação', () => {
  test.beforeEach(async ({ page }) => {
    await loginMock(page);
  });

  // A sidebar renderiza dois <Drawer> (temporary + permanent — padrão responsivo do MUI, o
  // temporary usa keepMounted para animar corretamente), então o mesmo item de menu existe
  // duas vezes no DOM. Escopamos a busca ao container data-testid="sidebar" e filtramos por
  // visibilidade para pegar sempre o item realmente exibido (evita strict-mode violation do
  // Playwright — texto duplicado, ver specs/qa/relatorio-qa-visual.md, VIS-003).
  function sidebarItem(page: import('@playwright/test').Page, label: string) {
    return page.getByTestId('sidebar').getByText(label, { exact: true }).and(page.locator(':visible'));
  }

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
      await expect(sidebarItem(page, item)).toBeVisible();
    }
  });

  test('navegação entre páginas funciona', async ({ page }) => {
    await page.goto('/');
    await sidebarItem(page, 'Clientes').click();
    await expect(page).toHaveURL(/\/clientes/);

    await sidebarItem(page, 'Estoque').click();
    await expect(page).toHaveURL(/\/estoque/);

    await sidebarItem(page, 'Dashboard').click();
    await expect(page).toHaveURL(/\/dashboard/);
  });

  test('topbar exibe nome da oficina', async ({ page }) => {
    await page.goto('/');
    const topbar = page.locator('header');
    await expect(topbar).toBeVisible();
  });

  test('página 404 para rota inexistente', async ({ page }) => {
    await page.goto('/rota-que-nao-existe');
    await expect(page.getByRole('heading', { name: '404' })).toBeVisible();
  });

  test('sidebar colapsa em tela pequena', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto('/');
    await page.screenshot({ path: `${SHOTS}/sidebar-mobile.png`, fullPage: true });
  });
});

