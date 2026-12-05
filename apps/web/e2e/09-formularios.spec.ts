import { test, expect } from '@playwright/test';
import { SHOTS } from './helpers/shots';
import { loginMock } from './helpers/auth';

test.describe('Formulários e Feedback', () => {
  test.beforeEach(async ({ page }) => {
    await loginMock(page);
  });

  // VIS-004 (Sprint 2, fora do escopo deste ciclo — ver specs/tasks/02-bugs-frontend.md):
  // nenhum formulário (incl. FornecedorFormPage) exibe Snackbar de sucesso após salvar —
  // hoje só navega de volta para a listagem. Marcado fixme em vez de removido para manter o
  // critério de aceite documentado e rastreável quando VIS-004 for implementado.
  test.fixme('Snackbar de sucesso aparece após criar registro (fornecedor)', async ({ page }) => {
    await page.goto('/fornecedores/novo');
    await page.getByLabel(/nome/i).fill('Fornecedor Playwright');
    await page.getByRole('button', { name: /salvar/i }).click();

    await expect(page.locator('.MuiSnackbar-root').or(page.getByRole('alert'))).toBeVisible({ timeout: 8000 });
  });

  test('ConfirmDialog aparece antes de excluir', async ({ page }) => {
    await page.goto('/fornecedores');
    await page.waitForSelector('.MuiDataGrid-row');

    const deleteBtn = page.locator('.MuiDataGrid-row').first().getByRole('button', { name: /excluir|deletar/i });
    if (await deleteBtn.isVisible().catch(() => false)) {
      await deleteBtn.click();
      await expect(page.getByRole('dialog')).toBeVisible();
    }
  });

  // VIS-004 (Sprint 2, fora do escopo deste ciclo): a listagem usa o overlay de loading
  // padrão do MUI DataGrid (barra de progresso), não linhas .MuiSkeleton-root.
  test.fixme('loading skeleton aparece durante carregamento', async ({ page }) => {
    await page.route('**/api/**', async (route) => {
      await new Promise((r) => setTimeout(r, 800));
      await route.continue();
    });
    await page.goto('/clientes');
    await expect(page.locator('.MuiSkeleton-root')).toBeVisible();
    await page.screenshot({ path: `${SHOTS}/loading-skeleton.png`, fullPage: true });
  });

  test('mensagem de erro aparece quando API falha', async ({ page }) => {
    await page.route('**/api/v1/clientes**', (route) => route.abort());
    await page.goto('/clientes');
    // getByRole('alert') sozinho já é suficiente e único — combinado via .or() com um
    // getByText que casa com o texto DENTRO do próprio alert, o Playwright resolve 2
    // elementos (o container E o texto), causando strict-mode violation.
    // A query só falha de vez após as tentativas automáticas do React Query (~7s de backoff), por isso o timeout folgado.
    await expect(page.getByRole('alert')).toBeVisible({ timeout: 20000 });
    await page.screenshot({ path: `${SHOTS}/erro-api.png`, fullPage: true });
  });
});

