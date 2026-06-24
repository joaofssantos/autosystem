import { test, expect } from '@playwright/test';
import { loginMock } from './helpers/auth';

test.describe('Veículos', () => {
  test.beforeEach(async ({ page }) => {
    await loginMock(page);
  });

  test('lista veículos com placa em destaque', async ({ page }) => {
    await page.goto('/veiculos');
    await expect(page.locator('.MuiDataGrid-root')).toBeVisible({ timeout: 10000 });
    await page.screenshot({ path: 'e2e/screenshots/veiculos-lista.png', fullPage: true });
  });

  test('campo placa aceita apenas formato válido', async ({ page }) => {
    await page.goto('/veiculos/novo');

    const placaInput = page.getByLabel(/placa/i);
    await placaInput.fill('invalido123');
    await page.getByRole('button', { name: /salvar/i }).click();

    await expect(page.getByText(/placa inválida|formato/i)).toBeVisible();
  });

  test('placa é convertida para maiúsculas automaticamente', async ({ page }) => {
    await page.goto('/veiculos/novo');
    const placaInput = page.getByLabel(/placa/i);
    await placaInput.fill('abc1234');
    await placaInput.blur();
    await expect(placaInput).toHaveValue('ABC1234');
  });

  test('ClienteSearch autocomplete funciona', async ({ page }) => {
    await page.goto('/veiculos/novo');
    const clienteSearch = page.getByLabel(/cliente/i).or(page.getByPlaceholder(/buscar cliente/i));
    await clienteSearch.fill('Maria');
    await page.waitForTimeout(700);
    await expect(page.locator('.MuiAutocomplete-listbox')).toBeVisible();
  });
});

