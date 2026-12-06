import { test, expect, type APIRequestContext } from '@playwright/test';
import { loginMock } from './helpers/auth';

// W2-9 — custo escondido para quem não tem `custo:ver`, Excluídos/Restaurar só para o dono e Configurações
// somente leitura para o gerente. O papel é simulado com `localStorage.dev-role` (só em DEV); a API do e2e
// responde como dono, então aqui se valida a TELA; a remoção do campo na API tem teste de integração próprio.

const API = process.env.E2E_API_URL ?? 'http://localhost:3333';
const headers = { Authorization: 'Bearer dev-token' };

async function enviar<T>(request: APIRequestContext, url: string, data?: unknown, method: 'post' | 'delete' = 'post'): Promise<T> {
  const res = await request[method](`${API}${url}`, { headers, data });
  expect(res.ok(), `${url} → ${res.status()} ${await res.text()}`).toBeTruthy();
  return ((await res.json()) as { data: T }).data;
}

test.describe('W2-9 permissões finas', () => {
  test.beforeEach(async ({ page }) => {
    await loginMock(page);
  });
  test.afterEach(async ({ page }) => {
    await page.evaluate(() => localStorage.removeItem('dev-role'));
  });

  test('estoque: dono vê Margem/Markup; mecânico não vê custo nem margem, só preço de venda', async ({ page }) => {
    await page.goto('/estoque');
    await page.waitForSelector('.MuiDataGrid-root');
    await expect(page.getByRole('columnheader', { name: 'Margem', exact: true })).toBeVisible();
    await expect(page.getByRole('columnheader', { name: 'Markup', exact: true })).toBeVisible();

    await page.evaluate(() => localStorage.setItem('dev-role', 'mechanic'));
    await page.reload();
    await page.waitForSelector('.MuiDataGrid-root');
    await expect(page.getByRole('columnheader', { name: 'Preço venda' })).toBeVisible();
    await expect(page.getByRole('columnheader', { name: 'Margem', exact: true })).toHaveCount(0);
    await expect(page.getByRole('columnheader', { name: 'Markup', exact: true })).toHaveCount(0);
    await expect(page.getByTestId('btn-excluidos-produtos')).toHaveCount(0);
  });

  test('pedidos de compra: mecânico sem coluna Total mantém a paginação (página 2 acessível)', async ({ page }) => {
    // A API do e2e responde como dono: simula o formato que o servidor devolve ao mecânico (pedido sem `total`, `meta` íntegro).
    const pedido = (n: number) => ({ id: `ped-${n}`, fornecedorId: 'f1', status: 'RASCUNHO', createdAt: '2026-12-01T00:00:00.000Z', fornecedor: { id: 'f1', nome: 'Forn' } });
    await page.route('**/api/v1/estoque/pedidos?**', async (route) => {
      const url = new URL(route.request().url());
      const pg = Number(url.searchParams.get('page') ?? 1);
      const size = Number(url.searchParams.get('pageSize') ?? 20);
      const todos = Array.from({ length: 25 }, (_, i) => pedido(i + 1));
      await route.fulfill({
        json: { data: todos.slice((pg - 1) * size, pg * size), meta: { total: 25, page: pg, pageSize: size, totalPages: Math.ceil(25 / size) } },
      });
    });
    await page.evaluate(() => localStorage.setItem('dev-role', 'mechanic'));
    await page.goto('/estoque');
    await page.getByRole('tab', { name: 'Pedidos de Compra' }).click();
    await page.waitForSelector('.MuiDataGrid-root');
    await expect(page.getByRole('columnheader', { name: 'Total', exact: true })).toHaveCount(0);
    await expect(page.getByText(/1–20 (of|de) 25/)).toBeVisible();
    const proxima = page.getByRole('button', { name: /next page|próxima página/i });
    await expect(proxima).toBeEnabled();
    await proxima.click();
    await expect(page.getByText(/21–25 (of|de) 25/)).toBeVisible();
  });

  test('categorias: dono marca/desmarca a categoria de comissões; gerente não vê o botão', async ({ page }) => {
    const titulo = `Comissões e2e ${Date.now()}`;
    await page.goto('/configuracoes');
    await page.getByTestId('tab-financeiro').click();
    await page.getByTestId('categoria-nova').click();
    await page.getByTestId('categoria-titulo').fill(titulo);
    await page.getByTestId('categoria-salvar').click();
    const linha = page.getByTestId('categoria-row').filter({ hasText: titulo });
    const original = page.getByTestId('categoria-row').filter({ has: page.getByTestId('categoria-comissao-chip') }).filter({ hasNotText: titulo });
    const tinhaOriginal = (await original.count()) > 0;
    await linha.getByTestId('categoria-comissao').click();
    await expect(linha.getByTestId('categoria-comissao-chip')).toBeVisible();
    await expect(page.getByTestId('categoria-comissao-chip')).toHaveCount(1); // no máximo uma
    await linha.getByTestId('categoria-comissao').click();
    await expect(linha.getByTestId('categoria-comissao-chip')).toHaveCount(0);
    if (tinhaOriginal) {
      // devolve a marca à categoria de sistema do seed (marcar a nossa a tinha movido)
      await page.getByTestId('categoria-row').filter({ hasText: 'Comissão funcionário' }).getByTestId('categoria-comissao').click();
      await expect(page.getByTestId('categoria-comissao-chip')).toHaveCount(1);
    }

    await page.evaluate(() => localStorage.setItem('dev-role', 'manager'));
    await page.reload();
    await page.getByTestId('tab-financeiro').click();
    await expect(page.getByTestId('categoria-row').first()).toBeVisible();
    await expect(page.getByTestId('categoria-comissao')).toHaveCount(0);
  });

  test('restaurar: dono restaura cliente excluído; gerente não vê o botão', async ({ page, request }) => {
    const nome = `Cliente Excluído ${Date.now()}`;
    const cliente = await enviar<{ id: string }>(request, '/api/v1/clientes', { tipo: 'PF', nome });
    await enviar(request, `/api/v1/clientes/${cliente.id}`, undefined, 'delete');

    await page.goto('/clientes');
    await page.getByTestId('btn-excluidos-clientes').click();
    const linha = page.getByTestId('tabela-excluidos-clientes').getByRole('row').filter({ hasText: nome });
    await expect(linha).toBeVisible();
    await page.getByTestId(`btn-restaurar-${cliente.id}`).click();
    await expect(page.getByTestId('restaurar-ok')).toBeVisible();
    await expect(linha).toHaveCount(0);
    const volta = await request.get(`${API}/api/v1/clientes/${cliente.id}`, { headers });
    expect(volta.ok()).toBeTruthy();

    await page.evaluate(() => localStorage.setItem('dev-role', 'manager'));
    await page.reload();
    await expect(page.getByTestId('btn-novo-cliente')).toBeVisible();
    await expect(page.getByTestId('btn-excluidos-clientes')).toHaveCount(0);
  });

  test('restaurar: veículo de cliente excluído mostra o erro da regra (422)', async ({ page, request }) => {
    const sufixo = Date.now();
    const cliente = await enviar<{ id: string }>(request, '/api/v1/clientes', { tipo: 'PF', nome: `Dono Veículo ${sufixo}` });
    const L = () => String.fromCharCode(65 + Math.floor(Math.random() * 26));
    const D = () => Math.floor(Math.random() * 10);
    const veiculo = await enviar<{ id: string }>(request, '/api/v1/veiculos', {
      clienteId: cliente.id, placa: `${L()}${L()}${L()}${D()}${L()}${D()}${D()}`, marca: 'Fiat', modelo: 'Uno', ano: 2018,
    });
    await enviar(request, `/api/v1/veiculos/${veiculo.id}`, undefined, 'delete');
    await enviar(request, `/api/v1/clientes/${cliente.id}`, undefined, 'delete');

    await page.goto('/veiculos');
    await page.getByTestId('btn-excluidos-veiculos').click();
    await page.getByTestId(`btn-restaurar-${veiculo.id}`).click();
    await expect(page.getByTestId('restaurar-erro')).toContainText(/cliente/i);
  });

  test('configurações: gerente vê somente leitura (sem Salvar, campos desabilitados); dono salva', async ({ page }) => {
    await page.goto('/configuracoes');
    await expect(page.getByTestId('btn-salvar-config')).toBeVisible();

    await page.evaluate(() => localStorage.setItem('dev-role', 'manager'));
    await page.reload();
    await expect(page.getByText('Configurações', { exact: true }).first()).toBeVisible();
    await expect(page.getByTestId('btn-salvar-config')).toHaveCount(0);
    await expect(page.getByTestId('config-somente-leitura')).toBeVisible();
    await expect(page.getByLabel('Nome', { exact: true })).toBeDisabled();
    await page.getByRole('tab', { name: 'Integrações' }).click();
    await expect(page.getByLabel('API URL')).toBeDisabled();
    await expect(page.getByRole('button', { name: 'Testar' })).toBeVisible();
  });
});
