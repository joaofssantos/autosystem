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
