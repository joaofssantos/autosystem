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
    await expect(page.getByTestId('visao-resultado')).toContainText('333,33');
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
  });
});
