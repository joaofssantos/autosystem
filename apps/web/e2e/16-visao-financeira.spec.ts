import { test, expect, type APIRequestContext } from '@playwright/test';
import { loginMock } from './helpers/auth';
import { SHOTS } from './helpers/shots';

// W1-5 — visão financeira do mês (j-20261205-az).

const API = process.env.E2E_API_URL ?? 'http://localhost:3333';
const headers = { Authorization: 'Bearer dev-token' };

async function post<T>(request: APIRequestContext, url: string, data: unknown): Promise<T> {
  const res = await request.post(`${API}${url}`, { headers, data });
  expect(res.ok(), `${url} → ${res.status()} ${await res.text()}`).toBeTruthy();
  return ((await res.json()) as { data: T }).data;
}

/** OS com um título a receber em aberto vencendo em `vencimento`. */
async function criarReceber(request: APIRequestContext, valor: number, vencimento: string) {
  const sufixo = Date.now();
  const nome = `Cliente Visão ${sufixo}`;
  const cliente = await post<{ id: string }>(request, '/api/v1/clientes', { tipo: 'PF', nome });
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
    descricao: 'Serviço visão e2e',
    quantidade: 1,
    precoUnitario: valor,
  });
  const forma = await post<{ id: string }>(request, '/api/v1/financeiro/formas-pagamento', {
    nome: `Boleto visão ${sufixo}`,
    tipo: 'BOLETO',
    tarifa: 0,
    maxParcelas: 1,
    diasPrimeiroVencimento: 0,
    intervaloDias: 30,
    baixaAutomatica: false,
  });
  await post(request, `/api/v1/os/${os.id}/pagamentos`, { formaPagamentoId: forma.id, valor, efetuadoEm: vencimento });
  return nome;
}

/** Mês passado distante e aleatório: o banco é compartilhado e o total precisa ser conhecido. */
const mesIsolado = () => `${1900 + Math.floor(Math.random() * 99)}-${String(1 + Math.floor(Math.random() * 12)).padStart(2, '0')}`;

test.describe('Visão financeira', () => {
  test('mostra os totais do mês, navega e leva às atrasadas filtradas', async ({ page, request }) => {
    const mes = mesIsolado();
    const categorias = (await (await request.get(`${API}/api/v1/financeiro/categorias`, { headers })).json()).data;
    const categoriaId = categorias.find((c: { titulo: string }) => c.titulo === 'Custo fixo').id;
    const descricao = `Conta visão e2e ${Date.now()}`;
    const despesa = await post<{ titulos: Array<{ id: string }> }>(request, '/api/v1/financeiro/despesas', {
      descricao,
      categoriaId,
      valor: 333.33,
      dataCompetencia: `${mes}-10`,
      vencimento: `${mes}-10`,
      modo: 'AVISTA',
    });
    await post(request, `/api/v1/financeiro/titulos-pagar/${despesa.titulos[0]!.id}/baixas`, {
      valor: 100,
      dataPagamento: `${mes}-11`,
    });

    const cliente = await criarReceber(request, 444.44, `${mes}-12`);

    await loginMock(page);
    await page.getByRole('link', { name: 'Visão financeira' }).click();
    await expect(page.getByTestId('visao-page')).toBeVisible();
    await expect(page.getByTestId('visao-mes')).toContainText(' de ');
    const atual = await page.getByTestId('visao-mes').innerText();
    await page.getByRole('button', { name: 'Mês anterior' }).click();
    await expect(page.getByTestId('visao-mes')).not.toHaveText(atual);
    await page.getByRole('button', { name: 'Próximo mês' }).click();
    await expect(page.getByTestId('visao-mes')).toHaveText(atual);

    await page.goto(`/financeiro/visao?mes=${mes}`);
    await expect(page.getByTestId('visao-pagar-atrasadas')).toContainText('233,33');
    await expect(page.getByTestId('visao-pagar-realizado')).toContainText('100,00');
    // (0 + 444,44) − (100 + 233,33)
    await expect(page.getByTestId('visao-resultado')).toContainText('111,11');
    await expect(page.getByTestId('visao-receber-atrasadas')).toContainText('444,44');
    await expect(page.getByTestId('visao-saldo-total')).toContainText('R$');
    await page.setViewportSize({ width: 1440, height: 1100 });
    await page.screenshot({ path: `${SHOTS}/visao-financeira.png` });

    await page.getByTestId('visao-pagar-atrasadas-link').click();
    await expect(page).toHaveURL(/contas-pagar\?status=ATRASADO&de=/);
    await expect(page.getByLabel('Vencimento de')).toHaveValue(`${mes}-01`);
    await expect(page.getByTestId('pagar-row')).toHaveCount(1);
    await expect(page.getByTestId('pagar-row')).toContainText(descricao);
    await expect(page.getByTestId('pagar-total-atrasado')).toContainText('233,33');

    await page.goBack();
    await page.getByTestId('visao-receber-atrasadas-link').click();
    await expect(page).toHaveURL(/contas-receber\?status=ATRASADO&de=/);
    await expect(page.getByTestId('filtro-de')).toHaveValue(`${mes}-01`);
    await expect(page.getByTestId('titulo-row')).toHaveCount(1);
    await expect(page.getByTestId('titulo-row')).toContainText(cliente);
    await expect(page.getByTestId('total-atrasado')).toContainText('444,44');

    // Mês corrente: todo o atraso, com o detalhe, e a lista sem filtro de data com o mesmo total.
    await page.goto('/financeiro/visao');
    await expect(page.getByTestId('visao-receber-atrasadas-dica')).toContainText('De meses anteriores');
    await expect(page.getByTestId('visao-receber-realizado-dica')).toContainText('data do pagamento');
    const total = await page.getByTestId('visao-receber-atrasadas').innerText();
    await page.screenshot({ path: `${SHOTS}/visao-financeira-mes-corrente.png` });
    await page.getByTestId('visao-receber-atrasadas-link').click();
    await expect(page).toHaveURL(/contas-receber\?status=ATRASADO$/);
    await expect(page.getByTestId('filtro-de')).toHaveValue('');
    await expect(page.getByTestId('total-atrasado')).toHaveText(total);
    await expect(page.getByTestId('titulo-row').first()).toBeVisible();
  });
});
