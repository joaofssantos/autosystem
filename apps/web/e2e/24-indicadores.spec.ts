import { test, expect, type APIRequestContext } from '@playwright/test';
import { loginMock } from './helpers/auth';
import { SHOTS } from './helpers/shots';

// W2-5 — indicadores econômicos (j-20261206-de).

const API = process.env.E2E_API_URL ?? 'http://localhost:3333';
const headers = { Authorization: 'Bearer dev-token' };

async function post<T>(request: APIRequestContext, url: string, data: unknown, method: 'post' | 'put' = 'post'): Promise<T> {
  const res = await request[method](`${API}${url}`, { headers, data });
  expect(res.ok(), `${url} → ${res.status()} ${await res.text()}`).toBeTruthy();
  return ((await res.json()) as { data: T }).data;
}

/** Mês passado distante e aleatório: o banco é compartilhado e os totais precisam ser conhecidos. */
const mesIsolado = () => `${1900 + Math.floor(Math.random() * 99)}-${String(1 + Math.floor(Math.random() * 12)).padStart(2, '0')}`;
const mesCorrenteSP = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date()).slice(0, 7);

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

async function despesaPaga(request: APIRequestContext, categoriaId: string, valor: number, dia: string, contaId: string) {
  const d = await post<{ titulos: Array<{ id: string }> }>(request, '/api/v1/financeiro/despesas', {
    descricao: `Desp indicadores ${Date.now()}`,
    categoriaId,
    valor,
    dataCompetencia: dia,
    vencimento: dia,
    modo: 'AVISTA',
  });
  await post(request, `/api/v1/financeiro/titulos-pagar/${d.titulos[0]!.id}/baixas`, { valor, dataPagamento: dia, contaId });
}

test.describe('Indicadores econômicos', () => {
  test('cards, tabela, cor do LLC, meta/objetivo, mês corrente incompleto e erro de período', async ({ page, request }) => {
    const mes = mesIsolado();
    const contas = (await (await request.get(`${API}/api/v1/financeiro/contas`, { headers })).json()).data as Array<{ id: string }>;
    const categorias = (await (await request.get(`${API}/api/v1/financeiro/categorias`, { headers })).json()).data as Array<{ id: string; titulo: string }>;
    const fixa = categorias.find((c) => c.titulo === 'Custo fixo')!.id;
    const variavel = categorias.find((c) => c.titulo === 'Custo variável')!.id;
    // R = 1000 · CF = 200 · CO = 300 → MC 800, IMC 80%, PE = 300 ÷ 0,8 = 375, LLC = 500, DT = 500
    await receitaPaga(request, 1000, `${mes}-05`, contas[0]!.id);
    await despesaPaga(request, fixa, 300, `${mes}-06`, contas[0]!.id);
    await despesaPaga(request, variavel, 200, `${mes}-07`, contas[0]!.id);

    await loginMock(page);
    // Sem meta: o objetivo explica como configurar.
    await post(request, '/api/v1/configuracoes', { metaLucroEquipe: null, inicioApuracao: null }, 'put');
    await page.goto('/relatorios');
    await page.getByTestId('hub-indicadores').click();
    await expect(page.getByTestId('indicadores-page')).toBeVisible();
    // Mês corrente aparece, marcado como incompleto (padrão: últimos 12 meses).
    await expect(page.getByTestId(`ind-incompleto-${mesCorrenteSP()}`)).toBeVisible();

    await page.goto(`/relatorios/indicadores?de=${mes}&ate=${mes}`);
    const linha = page.getByTestId(`ind-mes-${mes}`);
    await expect(linha).toBeVisible();
    await expect(linha).toContainText('1.000,00');
    await expect(linha.getByTestId(`ind-llc-${mes}`)).toContainText('500,00');
    await expect(linha).toHaveAttribute('data-cor', 'ACIMA_MEDIA');
    await expect(page.getByTestId('ind-card-mc')).toContainText('800,00');
    await expect(page.getByTestId('ind-card-imc')).toContainText('80,00%');
    await expect(page.getByTestId('ind-card-pe')).toContainText('375,00');
    await expect(page.getByTestId('ind-card-cf')).toContainText('20,00%');
    await expect(page.getByTestId('ind-card-co')).toContainText('30,00%');
    await expect(page.getByTestId('ind-card-llc')).toContainText('500,00');
    await expect(page.getByTestId('ind-card-objetivo')).toContainText('—');
    await expect(page.getByTestId('ind-card-objetivo-dica')).toContainText('Configurações');
    await expect(page.getByTestId('ind-media')).toContainText('500,00');
    await expect(page.getByTestId('ind-total')).toContainText('1.000,00');
    await expect(page.getByTestId('ind-legenda')).toContainText('Prejuízo');
    await expect(page.getByTestId('ind-grafico')).toBeVisible();

    // Meta de 20% na tela de configurações → objetivo = 500 ÷ 0,8 = 625.
    await page.goto('/configuracoes');
    await page.getByRole('tab', { name: 'Operacional' }).click();
    await page.getByTestId('config-meta-lucro').fill('20');
    await page.getByTestId('config-indicadores-salvar').click();
    await expect(page.getByTestId('config-indicadores-ok')).toBeVisible();
    // Valor inválido é barrado com mensagem em português.
    await page.getByTestId('config-meta-lucro').fill('100');
    await page.getByTestId('config-indicadores-salvar').click();
    await expect(page.getByTestId('config-indicadores-erro')).toContainText('menor que 100');

    await page.goto(`/relatorios/indicadores?de=${mes}&ate=${mes}`);
    await expect(page.getByTestId('ind-card-objetivo')).toContainText('625,00');
    await page.setViewportSize({ width: 1440, height: 1500 });
    await page.screenshot({ path: `${SHOTS}/indicadores.png` });

    // 37 meses → a API recusa e a tela mostra o erro.
    await page.goto('/relatorios/indicadores?de=1900-01&ate=1950-01');
    await expect(page.getByTestId('ind-erro')).toContainText('36 meses', { timeout: 20000 });

    await post(request, '/api/v1/configuracoes', { metaLucroEquipe: null, inicioApuracao: null }, 'put');
  });
});
