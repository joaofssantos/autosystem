import { test, expect, type APIRequestContext } from '@playwright/test';
import { loginMock } from './helpers/auth';
import { SHOTS } from './helpers/shots';

// W2-6 — dias úteis do mês e painel de desempenho (j-20261206-jn).

const API = process.env.E2E_API_URL ?? 'http://localhost:3333';
const headers = { Authorization: 'Bearer dev-token' };

async function post<T>(request: APIRequestContext, url: string, data: unknown, method: 'post' | 'put' = 'post'): Promise<T> {
  const res = await request[method](`${API}${url}`, { headers, data });
  expect(res.ok(), `${url} → ${res.status()} ${await res.text()}`).toBeTruthy();
  return ((await res.json()) as { data: T }).data;
}

/** Mês passado distante e aleatório: o banco é compartilhado e os totais precisam ser conhecidos. */
const mesIsolado = () => `${1900 + Math.floor(Math.random() * 99)}-${String(1 + Math.floor(Math.random() * 12)).padStart(2, '0')}`;

/** Dias de seg a sex do mês. */
function diasUteis(mes: string): number[] {
  const [a, m] = mes.split('-').map(Number) as [number, number];
  const out: number[] = [];
  for (let d = 1; d <= new Date(Date.UTC(a, m, 0)).getUTCDate(); d++) {
    const w = new Date(Date.UTC(a, m - 1, d)).getUTCDay();
    if (w !== 0 && w !== 6) out.push(d);
  }
  return out;
}

async function receitaPaga(request: APIRequestContext, valor: number, dia: string, contaId: string) {
  const sufixo = Date.now();
  const cliente = await post<{ id: string }>(request, '/api/v1/clientes', { tipo: 'PF', nome: `Cliente Ind ${sufixo}` });
  const L = () => String.fromCharCode(65 + Math.floor(Math.random() * 26));
  const D = () => Math.floor(Math.random() * 10);
  const veiculo = await post<{ id: string }>(request, '/api/v1/veiculos', {
    clienteId: cliente.id,
    placa: `${L()}${L()}${L()}${D()}${L()}${D()}${D()}`,
    marca: 'Fiat',
    modelo: 'Uno',
    ano: 2018,
  });
  const os = await post<{ id: string }>(request, '/api/v1/os', { clienteId: cliente.id, veiculoId: veiculo.id, kmEntrada: 10 });
  const servicos = await (await request.get(`${API}/api/v1/servicos`, { headers, params: { page: 1, pageSize: 1 } })).json();
  await post(request, `/api/v1/os/${os.id}/itens`, {
    tipo: 'MAO_OBRA',
    tipoServicoId: servicos.data[0].id,
    descricao: 'Serviço indicadores e2e',
    quantidade: 1,
    precoUnitario: valor,
  });
  const forma = await post<{ id: string }>(request, '/api/v1/financeiro/formas-pagamento', {
    nome: `Boleto ind ${sufixo}`,
    tipo: 'BOLETO',
    tarifa: 0,
    maxParcelas: 1,
    diasPrimeiroVencimento: 0,
    intervaloDias: 30,
    baixaAutomatica: false,
  });
  const pag = await post<{ titulos: Array<{ id: string }> }>(request, `/api/v1/os/${os.id}/pagamentos`, {
    formaPagamentoId: forma.id,
    valor,
    efetuadoEm: dia,
  });
  await post(request, `/api/v1/financeiro/titulos/${pag.titulos[0]!.id}/baixas`, { dataPagamento: dia, contaId });
}


test.describe('Desempenho do mês e calendário de dias úteis', () => {
  test.beforeEach(async ({ page }) => {
    await loginMock(page);
  });
  test.afterEach(async ({ page }) => {
    await page.evaluate(() => localStorage.removeItem('dev-role'));
  });

  test('hub → Desempenho: convite com o calendário, desmarca um dia, salva e o painel aparece com dias úteis e recebido', async ({ page, request }) => {
    const mes = mesIsolado();
    const contas = (await (await request.get(`${API}/api/v1/financeiro/contas`, { headers })).json()).data as Array<{ id: string }>;
    await receitaPaga(request, 1000, `${mes}-10`, contas[0]!.id);
    const uteis = diasUteis(mes);

    await page.goto('/relatorios');
    await page.getByTestId('hub-desempenho').click();
    await expect(page.getByTestId('desempenho-page')).toBeVisible();
    await page.getByTestId('desempenho-mes').fill(mes);

    await expect(page.getByTestId('desempenho-convite')).toContainText('Indique os dias úteis do mês');
    await expect(page.getByTestId('calendario-editor')).toBeVisible();
    await expect(page.getByTestId('calendario-sugestao')).toBeVisible();
    await expect(page.getByTestId('calendario-contagem')).toContainText(`${uteis.length} dia(s)`);
    await expect(page.getByTestId('desempenho-painel')).toHaveCount(0);

    // desmarca o primeiro dia útil e salva
    await page.getByTestId(`calendario-dia-${uteis[0]}`).click();
    await expect(page.getByTestId('calendario-contagem')).toContainText(`${uteis.length - 1} dia(s)`);
    await page.getByTestId('calendario-salvar').click();

    await expect(page.getByTestId('desempenho-painel')).toBeVisible();
    await expect(page.getByTestId('desempenho-convite')).toHaveCount(0);
    // mês passado: todos os dias úteis decorridos
    await expect(page.getByTestId('desempenho-dias')).toHaveText(`${uteis.length - 1}/${uteis.length - 1}`);
    await expect(page.getByTestId('desempenho-performance-comparacao')).toContainText('R$');
    await expect(page.getByTestId('desempenho-performance-comparacao')).toContainText('1.000,00');
    await expect(page.getByTestId('desempenho-barra')).toBeVisible();
    await page.screenshot({ path: `${SHOTS}/27-desempenho.png`, fullPage: true });

    // reabrir o calendário pelo botão do painel mostra o que foi salvo
    await page.getByTestId('desempenho-editar-calendario').click();
    await expect(page.getByTestId('calendario-contagem')).toContainText(`${uteis.length - 1} dia(s)`);
    await expect(page.getByTestId(`calendario-dia-${uteis[0]}`)).toHaveAttribute('aria-pressed', 'false');
  });

  test('dashboard: o cartão "Guia do mês" aparece para o dono e não aparece para o mecânico', async ({ page }) => {
    await page.goto('/dashboard');
    await expect(page.getByTestId('guia-do-mes')).toBeVisible();
    await page.screenshot({ path: `${SHOTS}/27-guia-do-mes.png` });

    await page.evaluate(() => localStorage.setItem('dev-role', 'mechanic'));
    await page.goto('/dashboard');
    await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible();
    await expect(page.getByTestId('guia-do-mes')).toHaveCount(0);
  });

  test('configurações: o dono vê as marcações de compra de peças e impostos nas categorias padrão', async ({ page }) => {
    await page.goto('/configuracoes?aba=financeiro');
    await expect(page.getByTestId('categoria-marca-FORNECEDOR_PECAS').first()).toBeVisible();
    await expect(page.getByTestId('categoria-marca-IMPOSTOS').first()).toBeVisible();
  });

  test('configurações a 1280 px: as ações da categoria cabem na tela, sem rolagem horizontal', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/configuracoes?aba=financeiro');
    const linha = page.getByTestId('categoria-row').filter({ has: page.getByTestId('categoria-fornecedor-chip') }).first();
    await expect(linha).toBeVisible();
    const sobra = await page.getByTestId('categorias-scroll').evaluate((el) => el.scrollWidth - el.clientWidth);
    expect(sobra).toBeLessThanOrEqual(0);
    // uma categoria sem marca mostra as três marcas e o último ícone continua dentro da janela
    const livre = page.getByTestId('categoria-row').filter({ hasText: 'Despesa administrativa' }).first();
    await expect(livre.getByTestId('categoria-comissao')).toBeVisible();
    const caixa = await livre.getByTestId('categoria-remover').boundingBox();
    expect(caixa!.x + caixa!.width).toBeLessThanOrEqual(1280);
    await page.screenshot({ path: `${SHOTS}/27-categorias-1280.png` });
  });

  test('configurações: a categoria com uma marca não oferece o botão de outra marca', async ({ page }) => {
    await page.goto('/configuracoes?aba=financeiro');
    const fornecedor = page.getByTestId('categoria-row').filter({ has: page.getByTestId('categoria-fornecedor-chip') }).first();
    await expect(fornecedor.getByTestId('categoria-marca-FORNECEDOR_PECAS')).toBeVisible();
    await expect(fornecedor.getByTestId('categoria-marca-IMPOSTOS')).toHaveCount(0);
    await expect(fornecedor.getByTestId('categoria-comissao')).toHaveCount(0);
  });

  test('mecânico abrindo /relatorios/desempenho pela URL vê a tela amigável de sem permissão, não o erro 403', async ({ page }) => {
    await page.evaluate(() => localStorage.setItem('dev-role', 'mechanic'));
    await page.goto('/relatorios/desempenho');
    await expect(page.getByTestId('desempenho-sem-permissao')).toContainText('não tem permissão');
    await expect(page.getByTestId('desempenho-painel')).toHaveCount(0);
    await expect(page.getByRole('alert').filter({ hasText: 'Erro ao carregar' })).toHaveCount(0);
  });
});
