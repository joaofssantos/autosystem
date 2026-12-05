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
    // O botão navega via react-router Link (renderiza <a>, não <button>), então o seletor
    // por role="button" nunca resolvia — usamos o data-testid estável (VIS-002).
    await page.getByTestId('btn-novo-funcionario').click();
    await expect(page).toHaveURL(/\/funcionarios\/novo/);
  });

  // VIS-002: botão "Novo Funcionário" tem data-testid e navega para /funcionarios/novo.
  test('botão Novo Funcionário tem data-testid e navega para /funcionarios/novo', async ({ page }) => {
    await page.goto('/funcionarios');
    const btn = page.getByTestId('btn-novo-funcionario');
    await expect(btn).toBeVisible();
    await btn.click();
    await expect(page).toHaveURL(/\/funcionarios\/novo/);
  });

  test('chips de especialidades aparecem no formulário', async ({ page }) => {
    await page.goto('/funcionarios/novo');
    // MUI Autocomplete expõe o mesmo aria-label tanto no combobox quanto no listbox aberto —
    // getByRole('combobox') escopa apenas o input, evitando strict-mode violation.
    const esp = page
      .getByRole('combobox', { name: /especialidades/i })
      .or(page.getByPlaceholder(/especialidade/i));
    await esp.click();
    await esp.fill('freios');
    await page.keyboard.press('Enter');
    await expect(page.getByText(/freios/i)).toBeVisible();
  });
});

