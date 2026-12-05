import { test, expect, type Locator, type Page } from '@playwright/test';
import { loginMock } from './helpers/auth';
import { SHOTS } from './helpers/shots';

// W1-4 — contas a pagar manual + Minor da tela de Configurações (j-20261205-y3).

async function escolher(page: Page, testid: string, opcao: string) {
  await page.getByTestId(testid).click();
  await page.getByRole('option', { name: opcao, exact: true }).click();
}

const linhas = (page: Page, descricao: string): Locator => page.getByTestId('pagar-row').filter({ hasText: descricao });

async function lancar(page: Page, descricao: string, valor: string, modo: string) {
  await page.getByTestId('despesa-nova').click();
  await page.getByTestId('despesa-descricao').fill(descricao);
  await escolher(page, 'despesa-categoria', 'Custo fixo');
  await page.getByTestId('despesa-valor').fill(valor);
  await escolher(page, 'despesa-modo', modo);
}

test.describe('Contas a pagar', () => {
  test.beforeEach(async ({ page }) => {
    await loginMock(page);
  });

  test('lança recorrente sem fim, baixa uma parcela (parcial e total), estorna e cancela as seguintes', async ({ page }) => {
    const descricao = `Aluguel e2e ${Date.now()}`;
    await page.goto('/financeiro/contas-pagar');
    await lancar(page, descricao, '2000,00', 'Recorrente');
    await escolher(page, 'despesa-intervalo', 'Todo mês');
    await page.getByTestId('despesa-salvar').click();
    await expect(page.getByTestId('despesa-dialog')).toHaveCount(0);

    await page.getByTestId('pagar-por-pagina').click();
    await page.getByRole('option', { name: '100' }).click();
    await expect(linhas(page, descricao)).toHaveCount(12);

    const primeira = linhas(page, descricao).first();
    await primeira.getByTestId('pagar-baixar-btn').click();
    await page.getByTestId('pagar-baixa-valor').fill('500');
    await page.getByTestId('pagar-baixa-confirmar').click();
    await expect(page.getByTestId('pagar-baixa-dialog')).toHaveCount(0);
    await expect(primeira).toContainText('R$ 1.500,00');

    await primeira.getByTestId('pagar-baixar-btn').click();
    await page.getByTestId('pagar-baixa-confirmar').click();
    await expect(primeira.getByTestId('titulo-status')).toHaveText('Pago');
    await page.screenshot({ path: `${SHOTS}/contas-pagar.png`, fullPage: true });

    await primeira.getByTestId('pagar-detalhes-btn').click();
    await page.getByTestId('pagar-estornar-btn').first().click();
    await page.getByTestId('pagar-confirmar-acao').click();
    await expect(page.getByTestId('pagar-detalhe-aberto')).toContainText('R$ 500,00');
    await page.getByTestId('pagar-detalhe-fechar').click();
    await expect(primeira.getByTestId('titulo-status')).toHaveText('A vencer');

    await linhas(page, descricao).nth(1).getByTestId('pagar-detalhes-btn').click();
    await escolher(page, 'pagar-escopo', 'Esta e as seguintes');
    await page.getByTestId('pagar-cancelar-parcela-btn').click();
    await page.getByTestId('pagar-confirmar-acao').click();
    await page.getByTestId('pagar-detalhe-fechar').click();
    await expect(linhas(page, descricao).filter({ hasText: 'Cancelado' })).toHaveCount(11);
  });

  test('parcelado de R$ 100 em 3x divide os centavos na última', async ({ page }) => {
    const descricao = `Parcelado e2e ${Date.now()}`;
    await page.goto('/financeiro/contas-pagar');
    await lancar(page, descricao, '100', 'Parcelado');
    await page.getByTestId('despesa-parcelas').fill('3');
    await page.getByTestId('despesa-salvar').click();
    await page.getByTestId('pagar-por-pagina').click();
    await page.getByRole('option', { name: '100' }).click();
    await expect(linhas(page, descricao)).toHaveCount(3);
    await expect(linhas(page, descricao).nth(0)).toContainText('R$ 33,33');
    await expect(linhas(page, descricao).nth(2)).toContainText('R$ 33,34');
  });

  test('categorias: cria, não exclui a que tem lançamento (mensagem) e permite inativar', async ({ page }) => {
    const titulo = `Categoria e2e ${Date.now()}`;
    await page.goto('/configuracoes');
    await page.getByTestId('tab-financeiro').click();
    await page.getByTestId('categoria-nova').click();
    await page.getByTestId('categoria-titulo').fill(titulo);
    await page.getByTestId('categoria-salvar').click();
    const linha = page.getByTestId('categoria-row').filter({ hasText: titulo });
    await expect(linha).toContainText('Ativa');

    await page.goto('/financeiro/contas-pagar');
    await page.getByTestId('despesa-nova').click();
    await page.getByTestId('despesa-descricao').fill('Uso da categoria');
    await escolher(page, 'despesa-categoria', titulo);
    await page.getByTestId('despesa-valor').fill('10');
    await page.getByTestId('despesa-salvar').click();
    await expect(page.getByTestId('despesa-dialog')).toHaveCount(0);

    await page.goto('/configuracoes');
    await page.getByTestId('tab-financeiro').click();
    await linha.getByTestId('categoria-remover').click();
    await page.getByTestId('categoria-confirmar-exclusao').click();
    await expect(page.getByTestId('categorias-section')).toContainText('inative-a');
    await linha.getByTestId('categoria-ativar').click();
    await expect(linha).toContainText('Inativa');
  });
});

test.describe('Configurações', () => {
  test('mexer na chave de faturamento não descarta edição não salva de outra aba', async ({ page }) => {
    await loginMock(page);
    await page.goto('/configuracoes');
    const nome = page.getByLabel('Nome', { exact: true });
    await expect(nome).not.toHaveValue('');
    const original = await nome.inputValue();
    await page.waitForLoadState('networkidle');
    await nome.fill(`${original} editado`);

    await page.getByTestId('tab-financeiro').click();
    const chave = page.getByTestId('config-faturar-com-pagamento').locator('input');
    const antes = await chave.isChecked();
    const recarga = page.waitForResponse((r) => r.url().includes('/api/v1/configuracoes') && r.request().method() === 'GET');
    await chave.click();
    await recarga;
    await expect(chave).toBeChecked({ checked: !antes });
    await page.waitForTimeout(300);

    await page.getByRole('tab', { name: 'Oficina' }).click();
    await expect(nome).toHaveValue(`${original} editado`);

    // devolve a chave ao estado anterior (banco compartilhado)
    await page.getByTestId('tab-financeiro').click();
    await chave.click();
    await expect(chave).toBeChecked({ checked: antes });
  });
});
