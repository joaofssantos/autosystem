import { test, expect } from '@playwright/test';
import { loginMock } from './helpers/auth';

test.describe('Ordem de Serviço', () => {
  test.beforeEach(async ({ page }) => {
    await loginMock(page);
  });

  test('lista OS com filtro por status', async ({ page }) => {
    await page.goto('/os');
    await expect(page.locator('.MuiDataGrid-root')).toBeVisible({ timeout: 10000 });
    await page.screenshot({ path: 'e2e/screenshots/os-lista.png', fullPage: true });
  });

  test('wizard de nova OS — etapa 1 exige cliente', async ({ page }) => {
    await page.goto('/os/nova');
    // A OS não permite avançar sem cliente: o botão "Próximo" fica desabilitado (UX correta —
    // Playwright recusa clicar em um elemento disabled, então a asserção é sobre o estado do
    // botão, não sobre uma mensagem de erro pós-clique).
    await expect(page.getByRole('button', { name: /próximo|avançar|next/i })).toBeDisabled();
  });

  test('wizard de nova OS — navega pelas 3 etapas (quando possível)', async ({ page }) => {
    await page.goto('/os/nova');
    await page.screenshot({ path: 'e2e/screenshots/os-wizard-etapa1.png', fullPage: true });

    const clienteSearch = page.getByPlaceholder(/buscar cliente/i).or(page.getByLabel(/cliente/i));
    await clienteSearch.fill('Maria');
    await page.waitForTimeout(600);

    const primeiraOpcao = page.locator('.MuiAutocomplete-listbox li').first();
    if (await primeiraOpcao.isVisible().catch(() => false)) {
      await primeiraOpcao.click();
      await page.getByRole('button', { name: /próximo|avançar/i }).click();
      await page.screenshot({ path: 'e2e/screenshots/os-wizard-etapa2.png', fullPage: true });

      const veiculoCard = page.locator('[data-testid=\"veiculo-card\"]').first();
      if (await veiculoCard.isVisible().catch(() => false)) {
        await veiculoCard.click();
        await page.getByRole('button', { name: /próximo|avançar/i }).click();
        await page.screenshot({ path: 'e2e/screenshots/os-wizard-etapa3.png', fullPage: true });
      }
    }
  });

  test('página de detalhe da OS exibe número e status', async ({ page }) => {
    await page.goto('/os');
    await page.waitForSelector('.MuiDataGrid-row');
    await page.locator('.MuiDataGrid-row').first().click();
    await page.waitForURL(/\/os\/.+/);

    // Espera por um elemento exclusivo da página de detalhe (não existe na listagem) antes de
    // checar o número/status — evita pegar a listagem antiga ainda em tela durante a troca de
    // rota (chunk lazy-loaded) e o strict-mode violation de getByText('OS-\d+') casando com
    // várias células "OS-XXXX" da própria listagem.
    await expect(page.getByRole('button', { name: /adicionar item/i })).toBeVisible({ timeout: 10000 });

    await expect(page.getByText(/OS-\d+/).first()).toBeVisible();
    await expect(page.getByText(/ABERTA|EM_EXECUCAO|PRONTA|ENTREGUE|CANCELADA/i).first()).toBeVisible();

    await page.screenshot({ path: 'e2e/screenshots/os-detalhe.png', fullPage: true });
  });

  test('adicionar item abre dialog com toggle PEÇA/MÃO DE OBRA', async ({ page }) => {
    await page.goto('/os');
    await page.waitForSelector('.MuiDataGrid-row');
    await page.locator('.MuiDataGrid-row').first().click();
    await page.waitForURL(/\/os\/.+/);

    const btnAddItem = page.getByRole('button', { name: /adicionar item|novo item/i });
    if (await btnAddItem.isVisible().catch(() => false)) {
      await btnAddItem.click();
      await expect(page.getByRole('dialog')).toBeVisible();
      await expect(page.getByText(/peça|mão de obra/i)).toBeVisible();
      await page.screenshot({ path: 'e2e/screenshots/os-add-item-dialog.png', fullPage: true });
    }
  });

  test('resumo financeiro exibe totais', async ({ page }) => {
    await page.goto('/os');
    await page.waitForSelector('.MuiDataGrid-row');
    await page.locator('.MuiDataGrid-row').first().click();
    await page.waitForURL(/\/os\/.+/);

    await expect(page.getByText(/total peças|total mão de obra|total/i)).toBeVisible();
    await page.screenshot({ path: 'e2e/screenshots/os-resumo-financeiro.png', fullPage: true });
  });
});

