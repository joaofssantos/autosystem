import { randomInt } from 'node:crypto';
import { test, expect, type APIRequestContext } from '@playwright/test';
import { loginMock } from './helpers/auth';
import { SHOTS } from './helpers/shots';

// W1-11 — venda de balcão (j-20261205-w3) + anexos E1/E2 da W1-12.

const API = process.env.E2E_API_URL ?? 'http://localhost:3333';
const headers = { Authorization: 'Bearer dev-token' };

test.use({ viewport: { width: 1700, height: 1000 } });

async function enviar<T>(request: APIRequestContext, url: string, data: unknown) {
  const res = await request.post(`${API}${url}`, { headers, data: data as object });
  expect(res.ok(), `${url} → ${res.status()} ${await res.text()}`).toBeTruthy();
  return ((await res.json()) as { data: T }).data;
}

test('balcão: venda de 1 peça para cliente, à vista — estoque baixa e o título aparece em contas a receber', async ({
  page,
  request,
}) => {
  const n = randomInt(0, 1e8);
  const cliente = await enviar<{ id: string; nome: string }>(request, '/api/v1/clientes', { tipo: 'PF', nome: `Balcão e2e ${n}` });
  const produto = await enviar<{ id: string; nome: string }>(request, '/api/v1/estoque/produtos', {
    nome: `Pastilha e2e ${n}`,
    categoria: 'PECA',
    precoCompra: 30,
    precoVenda: 80,
  });
  await enviar(request, '/api/v1/estoque/movimentacoes', { produtoId: produto.id, tipo: 'ENTRADA', quantidade: 5 });
  const forma = await enviar<{ nome: string }>(request, '/api/v1/financeiro/formas-pagamento', {
    nome: `Dinheiro e2e ${n}`,
    tipo: 'DINHEIRO',
    tarifa: 0,
    maxParcelas: 1,
    diasPrimeiroVencimento: 0,
    intervaloDias: 30,
    baixaAutomatica: false,
  });

  await loginMock(page);
  await page.goto('/balcao');
  await expect(page.getByTestId('balcao-page')).toBeVisible();
  await page.getByRole('button', { name: 'Nova venda' }).click();
  await expect(page.getByTestId('venda-page')).toBeVisible();
  await expect(page.getByTestId('venda-situacao')).toHaveText('Rascunho');

  await page.getByLabel('Cliente (opcional)').fill(cliente.nome);
  await page.getByRole('option', { name: new RegExp(cliente.nome) }).click();
  await expect(page.getByLabel('Cliente (opcional)')).toHaveValue(new RegExp(cliente.nome));

  await page.getByLabel('Buscar peça').fill(produto.nome);
  await page.getByRole('option', { name: new RegExp(produto.nome) }).click();
  await expect(page.getByTestId('venda-item')).toHaveCount(1);
  await expect(page.getByTestId('venda-total')).toContainText('80,00');
  await expect(page.getByTestId('venda-limite')).toContainText('sem limite');

  await page.getByTestId('pagamento-forma').click();
  await page.getByRole('option', { name: forma.nome }).click();
  await expect(page.getByTestId('pagamento-soma')).toContainText('R$ 80,00 de R$ 80,00');
  await page.screenshot({ path: `${SHOTS}/balcao-venda.png` });
  await page.getByRole('button', { name: 'Finalizar venda' }).click();
  await expect(page.getByTestId('venda-situacao')).toHaveText('Finalizada');
  const numero = (await page.getByTestId('venda-numero').innerText()).replace('Venda ', '');

  // Estoque baixou (5 → 4).
  await page.goto('/estoque');
  await page.getByLabel('Buscar').fill(produto.nome);
  const linha = page.getByRole('row', { name: new RegExp(produto.nome) });
  await expect(linha.locator('[data-field="estoque"]')).toContainText('4');

  // Título da venda na lista de contas a receber.
  await page.goto('/financeiro/contas-receber');
  const titulo = page.getByTestId('titulo-row').filter({ hasText: numero });
  await expect(titulo).toHaveCount(1);
  await expect(titulo).toContainText(cliente.nome);
  await expect(titulo).toContainText('80,00');
  await page.screenshot({ path: `${SHOTS}/balcao-contas-receber.png` });

  // Lista do balcão mostra a venda finalizada.
  await page.goto('/balcao');
  await expect(page.getByTestId('venda-row').filter({ hasText: numero })).toContainText('Finalizada');
});

test('E1: preço gigante no cadastro de produto não quebra a tela', async ({ page }) => {
  await loginMock(page);
  await page.goto('/estoque');
  await page.getByRole('button', { name: 'Novo', exact: true }).click();
  const form = page.getByRole('dialog');
  await form.getByLabel('Nome').fill(`Peça E1 ${randomInt(0, 1e8)}`);
  await form.getByLabel('Lucro padrão (%)').fill('30');
  await form.getByLabel('Preço compra').fill('1e21');
  await expect(form.getByText('O valor precisa ser menor que R$ 1 trilhão')).toBeVisible();
  await expect(form.getByTestId('preco-sugerido')).toHaveCount(0);
  // m1 (rodada 2): o teto é exclusivo — exatamente R$ 1 trilhão também é recusado.
  await form.getByLabel('Preço compra').fill('1000000000000');
  await expect(form.getByText('O valor precisa ser menor que R$ 1 trilhão')).toBeVisible();
  await expect(form.getByTestId('preco-sugerido')).toHaveCount(0);
  await form.getByLabel('Preço compra').fill('999999999999.99');
  await expect(form.getByText('O valor precisa ser menor que R$ 1 trilhão')).toHaveCount(0);
  await form.getByLabel('Preço compra').fill('60');
  await expect(form.getByTestId('preco-sugerido')).toBeVisible();
});

test('E2: rótulo "Categoria" do filtro de estoque não sobrepõe "Todas"', async ({ page }) => {
  await loginMock(page);
  await page.goto('/estoque');
  const rotulo = page.locator('label', { hasText: /^Categoria$/ }).first();
  await expect(rotulo).toHaveAttribute('data-shrink', 'true');
});
