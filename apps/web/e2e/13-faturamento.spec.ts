import { test, expect, type APIRequestContext } from '@playwright/test';
import { loginMock } from './helpers/auth';
import { SHOTS } from './helpers/shots';

// W1-3 — faturar a OS independentemente da entrega (j-20261205-ht).

const API = process.env.E2E_API_URL ?? 'http://localhost:3333';
const headers = { Authorization: 'Bearer dev-token' };
const MSG = 'Lance ao menos um pagamento antes de faturar esta OS';

async function enviar<T>(request: APIRequestContext, url: string, data: unknown, method: 'POST' | 'PUT' = 'POST') {
  const res = await request.fetch(`${API}${url}`, { method, headers, data: data as object });
  expect(res.ok(), `${url} → ${res.status()} ${await res.text()}`).toBeTruthy();
  return ((await res.json()) as { data: T }).data;
}

async function criarOsPronta(request: APIRequestContext) {
  const sufixo = Date.now();
  const cliente = await enviar<{ id: string }>(request, '/api/v1/clientes', { tipo: 'PF', nome: `Cliente Fat ${sufixo}` });
  const L = () => String.fromCharCode(65 + Math.floor(Math.random() * 26));
  const D = () => Math.floor(Math.random() * 10);
  const veiculo = await enviar<{ id: string }>(request, '/api/v1/veiculos', {
    clienteId: cliente.id,
    placa: `${L()}${L()}${L()}${D()}${L()}${D()}${D()}`,
    marca: 'Fiat',
    modelo: 'Uno',
    ano: 2018,
  });
  const os = await enviar<{ id: string; numero: string }>(request, '/api/v1/os', {
    clienteId: cliente.id,
    veiculoId: veiculo.id,
    kmEntrada: 1000,
  });
  const servicos = await (await request.get(`${API}/api/v1/servicos`, { headers, params: { page: 1, pageSize: 1 } })).json();
  await enviar(request, `/api/v1/os/${os.id}/itens`, {
    tipo: 'MAO_OBRA',
    tipoServicoId: servicos.data[0].id,
    descricao: 'Serviço faturamento e2e',
    quantidade: 1,
    precoUnitario: 250,
  });
  for (const novoStatus of ['EM_EXECUCAO', 'PRONTA']) await enviar(request, `/api/v1/os/${os.id}/status`, { novoStatus });
  return os;
}

const config = (request: APIRequestContext, ligada: boolean) =>
  enviar(request, '/api/v1/configuracoes', { faturarSomenteComPagamento: ligada }, 'PUT');

test.describe('Faturamento', () => {
  test.beforeEach(async ({ page }) => {
    await loginMock(page);
  });

  test.afterEach(async ({ request }) => {
    await config(request, false);
  });

  test('config exige pagamento: mostra a mensagem do 422; com pagamento fatura, marca o selo e permite estornar', async ({ page, request }) => {
    await config(request, false);
    await page.goto('/configuracoes');
    await page.getByTestId('tab-financeiro').click();
    const chave = page.getByTestId('config-faturar-com-pagamento').locator('input');
    await expect(chave).not.toBeChecked();
    await chave.click();
    await expect(chave).toBeChecked();

    const os = await criarOsPronta(request);
    await page.goto(`/os/${os.id}`);
    await page.getByTestId('faturar-btn').click();
    await page.getByTestId('faturamento-confirmar').click();
    await expect(page.getByTestId('faturamento-dialog')).toContainText(MSG);
    await page.getByTestId('faturamento-cancelar').click();

    const formas = await (await request.get(`${API}/api/v1/financeiro/formas-pagamento`, { headers })).json();
    await enviar(request, `/api/v1/os/${os.id}/pagamentos`, { formaPagamentoId: formas.data[0].id, valor: 250 });

    await page.getByTestId('faturar-btn').click();
    await page.getByTestId('faturamento-confirmar').click();
    const hoje = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit', timeZone: 'America/Sao_Paulo' }).format(new Date());
    await expect(page.getByTestId('os-faturada-em')).toHaveText(`Faturada em ${hoje}`);
    await expect(page.getByTestId('faturar-btn')).toHaveCount(0);
    await page.screenshot({ path: `${SHOTS}/faturamento-os.png` });

    await page.goto('/os');
    const linha = page.getByRole('row', { name: new RegExp(os.numero) });
    await expect(linha).toContainText(`Faturada em ${hoje}`);

    await page.goto(`/os/${os.id}`);
    await page.getByTestId('estornar-faturamento-btn').click();
    await page.getByTestId('faturamento-confirmar').click();
    await expect(page.getByTestId('os-faturada-em')).toHaveCount(0);
    await expect(page.getByTestId('faturar-btn')).toBeVisible();
  });
});
