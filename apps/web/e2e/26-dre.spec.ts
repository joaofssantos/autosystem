import { test, expect, type APIRequestContext } from '@playwright/test';
import { loginMock } from './helpers/auth';
import { SHOTS } from './helpers/shots';

// W2-7 — DRE por categoria, competência × caixa (j-20261206-u2).

const API = process.env.E2E_API_URL ?? 'http://localhost:3333';
const headers = { Authorization: 'Bearer dev-token' };

async function enviar<T>(request: APIRequestContext, url: string, data: unknown, method: 'post' | 'put' = 'post'): Promise<T> {
  const res = await request[method](`${API}${url}`, { headers, data });
  expect(res.ok(), `${url} → ${res.status()} ${await res.text()}`).toBeTruthy();
  return ((await res.json()) as { data: T }).data;
}

/** Mês passado distante e aleatório: o banco é compartilhado e os totais precisam ser conhecidos. */
const mesIsolado = () => `${1900 + Math.floor(Math.random() * 99)}-${String(1 + Math.floor(Math.random() * 12)).padStart(2, '0')}`;

test.describe('DRE por categoria', () => {
  test('competência × caixa, grupos, sem classificação, avisos com link e resultado negativo', async ({ page, request }) => {
    const mes = mesIsolado();
    const s = Date.now();
    const contas = (await (await request.get(`${API}/api/v1/financeiro/contas`, { headers })).json()).data as Array<{ id: string }>;
    const categoria = (titulo: string, grupoDre: string | null) =>
      enviar<{ id: string }>(request, '/api/v1/financeiro/categorias', { titulo: `${titulo} ${s}`, tipo: 'DESPESA', natureza: 'FIXA', tipoGasto: 'DESPESA', grupoDre });
    const aluguel = await categoria('Aluguel e2e', 'ADMINISTRATIVA');
    const tarifa = await categoria('Tarifa e2e', 'FINANCEIRA');
    const multa = await categoria('Multa e2e', 'NAO_OPERACIONAL');
    const papelaria = await categoria('Papelaria e2e', null);
    const lancar = async (categoriaId: string, valor: number, dia: string) =>
      enviar<{ titulos: Array<{ id: string }> }>(request, '/api/v1/financeiro/despesas', {
        descricao: `Desp dre ${s}`, categoriaId, valor, dataCompetencia: dia, vencimento: dia, modo: 'AVISTA',
      });
    // Competência de {mes}: 100 + 30 + 20 + 50 = 200 de despesa e nenhuma receita → resultado −200.
    const tAluguel = await lancar(aluguel.id, 100, `${mes}-05`);
    await lancar(tarifa.id, 30, `${mes}-06`);
    await lancar(multa.id, 20, `${mes}-07`);
    await lancar(papelaria.id, 50, `${mes}-08`);
    // Caixa: só o aluguel foi pago no mês.
    await enviar(request, `/api/v1/financeiro/titulos-pagar/${tAluguel.titulos[0]!.id}/baixas`, { valor: 100, dataPagamento: `${mes}-10`, contaId: contas[0]!.id });
    await enviar(request, '/api/v1/configuracoes', { aliquotaServicos: null, aliquotaPecas: null }, 'put');

    await loginMock(page);
    await page.goto('/relatorios');
    await page.getByTestId('hub-dre').click();
    await expect(page.getByTestId('dre-page')).toBeVisible();
    await expect(page.getByTestId('dre-regime-ativo')).toHaveAttribute('data-regime', 'competencia');

    await page.goto(`/relatorios/dre?mes=${mes}`);
    await expect(page.getByTestId('dre-tabela')).toHaveAttribute('data-mes', mes);
    await expect(page.getByTestId('dre-regime-ativo')).toContainText('competência');
    await expect(page.getByTestId('dre-valor-RB')).toContainText('0,00');
    await expect(page.getByTestId('dre-pct-RB')).toHaveText('—'); // RB = 0 → % nulo
    await expect(page.getByTestId(`dre-valor-cat:${aluguel.id}`)).toContainText('100,00');
    await expect(page.getByTestId(`dre-valor-cat:${tarifa.id}`)).toContainText('30,00');
    await expect(page.getByTestId(`dre-valor-cat:${multa.id}`)).toContainText('20,00');
    await expect(page.getByTestId('dre-valor-admin.sem_classificacao')).toContainText('50,00');
    await expect(page.getByTestId('dre-valor-grupo:ADMINISTRATIVA')).toContainText('150,00');
    await expect(page.getByTestId('dre-valor-resultado')).toContainText('200,00');
    await expect(page.getByTestId('dre-valor-resultado')).toHaveAttribute('data-negativo', 'true');
    // Avisos: categorias sem grupo e alíquota não configurada, ambos com link.
    await expect(page.getByTestId('dre-aviso-CATEGORIAS_SEM_GRUPO')).toContainText('sem grupo');
    await expect(page.getByTestId('dre-aviso-ALIQUOTA_SERVICOS')).toContainText('Alíquota não configurada');
    await page.setViewportSize({ width: 1440, height: 1500 });
    await page.screenshot({ path: `${SHOTS}/dre-competencia.png` });

    // Caixa: só o pago no mês.
    await page.getByTestId('dre-regime-caixa').click();
    await expect(page.getByTestId('dre-regime-ativo')).toHaveAttribute('data-regime', 'caixa');
    await expect(page.getByTestId('dre-regime-ativo')).toContainText('caixa');
    await expect(page.getByTestId('dre-tabela')).toHaveAttribute('data-regime', 'caixa');
    await expect(page.getByTestId(`dre-valor-cat:${aluguel.id}`)).toContainText('100,00');
    await expect(page.getByTestId(`dre-linha-cat:${tarifa.id}`)).toHaveCount(0);
    await expect(page.getByTestId('dre-valor-resultado')).toContainText('100,00');
    await page.screenshot({ path: `${SHOTS}/dre-caixa.png` });

    // O aviso leva à configuração; salvar as alíquotas some com o aviso.
    await page.getByTestId('dre-aviso-link-ALIQUOTA_SERVICOS').click();
    await expect(page).toHaveURL(/configuracoes\?aba=operacional/);
    await page.getByTestId('config-aliquota-servicos').fill('6.5');
    await page.getByTestId('config-aliquota-pecas').fill('3.75');
    await page.getByTestId('config-aliquotas-salvar').click();
    await expect(page.getByTestId('config-aliquotas-ok')).toBeVisible();
    await page.getByTestId('config-aliquota-pecas').fill('100');
    await page.getByTestId('config-aliquotas-salvar').click();
    await expect(page.getByTestId('config-aliquotas-erro')).toContainText('menor que 100');
    await page.goto(`/relatorios/dre?mes=${mes}`);
    await expect(page.getByTestId('dre-tabela')).toBeVisible();
    await expect(page.getByTestId('dre-aviso-ALIQUOTA_SERVICOS')).toHaveCount(0);
    await expect(page.getByTestId('dre-aviso-ALIQUOTA_PECAS')).toHaveCount(0);

    // Mês futuro é barrado na tela.
    await page.goto('/relatorios/dre?mes=2999-01');
    await expect(page.getByText('Informe um mês até o corrente.')).toBeVisible();

    await enviar(request, '/api/v1/configuracoes', { aliquotaServicos: null, aliquotaPecas: null }, 'put');
  });

  test('o grupo do DRE aparece e se edita no cadastro de categorias', async ({ page, request }) => {
    const titulo = `Cat grupo e2e ${Date.now()}`;
    await enviar(request, '/api/v1/financeiro/categorias', { titulo, tipo: 'DESPESA', natureza: 'FIXA', tipoGasto: 'DESPESA' });
    await loginMock(page);
    await page.goto('/configuracoes?aba=financeiro');
    const linha = page.getByTestId('categoria-row').filter({ hasText: titulo });
    await expect(linha.getByTestId('categoria-grupo-dre-valor')).toContainText('Sem grupo');
    await linha.getByRole('button', { name: `Editar ${titulo}` }).click();
    await page.getByTestId('categoria-grupo-dre-campo').click();
    await page.getByRole('option', { name: 'Administrativa' }).click();
    await page.getByTestId('categoria-salvar').click();
    await expect(linha.getByTestId('categoria-grupo-dre-valor')).toContainText('Administrativa');
  });
});
