import { randomInt } from 'node:crypto';
import { test, expect, type APIRequestContext } from '@playwright/test';
import { loginMock } from './helpers/auth';
import { SHOTS } from './helpers/shots';
// Mesmas fixtures SINTÉTICAS dos testes de integração (CNPJ, chaves e nomes inventados).
import { cnpj, gtin13, montarNfe } from '../../api/test/fixtures/nfe/montar-nfe';

// W2-4 — importação do XML da NF-e de compra: prévia (nada gravado), troca de ação por item e confirmação.

const API = process.env.E2E_API_URL ?? 'http://localhost:3333';
const headers = { Authorization: 'Bearer dev-token' };

test.use({ viewport: { width: 1700, height: 1100 } });

async function enviar<T>(request: APIRequestContext, url: string, data: unknown) {
  const res = await request.post(`${API}${url}`, { headers, data: data as object });
  expect(res.ok(), `${url} → ${res.status()} ${await res.text()}`).toBeTruthy();
  return ((await res.json()) as { data: T }).data;
}

async function lerJson<T>(request: APIRequestContext, url: string) {
  const res = await request.get(`${API}${url}`, { headers });
  expect(res.ok(), `${url} → ${res.status()}`).toBeTruthy();
  return (await res.json()) as T;
}

/** O destinatário da nota precisa ser o CNPJ da oficina, se estiver configurado. */
async function cnpjDaOficina(request: APIRequestContext): Promise<string | undefined> {
  const r = await request.get(`${API}/api/v1/configuracoes`, { headers });
  if (!r.ok()) return undefined;
  const c = ((await r.json()) as { data?: { cnpj?: string | null } }).data;
  const d = (c?.cnpj ?? '').replace(/\D/g, '');
  return d || undefined;
}

const unico = () => String(randomInt(100000, 999999999));

test('importa a nota: prévia mostra o casamento por EAN e custo/PV novos; confirma e lista', async ({ page, request }) => {
  const numero = unico();
  const ean = gtin13(String(randomInt(700000000000, 799999999999)));
  const nomeNovo = `Peça nova NF-e ${numero}`;
  const produto = await enviar<{ id: string }>(request, '/api/v1/estoque/produtos', {
    nome: `Filtro NF-e ${numero}`,
    codigo: ean,
    categoria: 'FILTRO',
    precoCompra: 18,
    precoVenda: 30,
    lucroPadrao: 40,
  });
  await enviar(request, '/api/v1/estoque/movimentacoes', { produtoId: produto.id, tipo: 'ENTRADA', quantidade: 5, custo: 18 });

  const xml = montarNfe({
    numero,
    cnpjEmitente: cnpj(String(randomInt(100000000000, 899999999999))),
    cnpjDest: await cnpjDaOficina(request),
    xNomeEmit: `Distribuidora Fictícia ${numero}`,
    itens: [
      { cProd: 'FL-001', cEAN: ean, xProd: 'Filtro de oleo', qCom: '10.0000', vUnCom: '20.0000', vProd: '200.00', vFrete: '10.00', vIPI: '5.00' },
      { cProd: `NV-${numero}`, xProd: nomeNovo, qCom: '2.0000', vUnCom: '45.0000', vProd: '90.00' },
    ],
    duplicatas: [
      { nDup: '001', dVenc: '2027-01-10', vDup: '152.50' },
      { nDup: '002', dVenc: '2027-02-10', vDup: '152.50' },
    ],
  });

  await loginMock(page);
  await page.goto('/estoque');
  await page.getByRole('tab', { name: 'Importar NF-e' }).click();
  await page.getByTestId('nfe-arquivo').setInputFiles({ name: `nota-${numero}.xml`, mimeType: 'text/xml', buffer: Buffer.from(xml, 'utf8') });
  await page.getByRole('button', { name: 'Ler nota' }).click();

  const previa = page.getByTestId('nfe-previa');
  await expect(previa).toBeVisible();
  await expect(previa.getByTestId('nfe-fornecedor-chip')).toHaveText('Fornecedor novo');
  const item1 = previa.getByTestId('nfe-item-1');
  await expect(item1).toContainText('casou por EAN');
  // custo e PV atuais → novos: 215/10 = 21,50 e 21,5/(1−0,4) = 35,83
  await expect(previa.getByTestId('nfe-novo-1')).toContainText('R$ 18,00');
  await expect(previa.getByTestId('nfe-novo-1')).toContainText('R$ 21,50');
  await expect(previa.getByTestId('nfe-novo-1')).toContainText('R$ 35,83');
  const item2 = previa.getByTestId('nfe-item-2');
  await expect(item2).toContainText('sem produto');
  await expect(item2.getByTestId('nfe-acao-2')).toHaveValue('CRIAR');
  await item2.getByLabel('Lucro padrão (%)').fill('50');
  await expect(previa.getByTestId('nfe-dup-valor-0')).toHaveValue('152.50');
  await page.screenshot({ path: `${SHOTS}/importacao-nfe-previa.png`, animations: 'disabled' });

  // Prévia não grava: o produto continua como estava.
  const antes = (await lerJson<{ data: { produto: { estoque: string; precoCompra: string } } }>(request, `/api/v1/estoque/produtos/${produto.id}`)).data.produto;
  expect([antes.estoque, antes.precoCompra]).toEqual(['5', '18']);

  await page.getByTestId('nfe-confirmar').click();
  const ok = page.getByTestId('nfe-resultado');
  await expect(ok).toContainText('2 entrada(s) no estoque');
  await expect(ok).toContainText('1 produto(s) criado(s)');
  await expect(ok).toContainText('2 conta(s) a pagar');
  await expect(ok).toContainText('fornecedor novo cadastrado');
  await page.screenshot({ path: `${SHOTS}/importacao-nfe-resultado.png`, animations: 'disabled' });

  await page.getByTestId('nfe-lista').getByText(new RegExp(`Distribuidora Fictícia ${numero}`)).waitFor();
  const depois = (await lerJson<{ data: { produto: { estoque: string; precoCompra: string; precoVenda: string } } }>(request, `/api/v1/estoque/produtos/${produto.id}`)).data.produto;
  expect([depois.estoque, depois.precoCompra, depois.precoVenda]).toEqual(['15', '21.5', '35.83']);

  // A mesma nota de novo: a prévia recusa (409) com mensagem clara.
  await page.getByTestId('nfe-arquivo').setInputFiles({ name: `nota-${numero}.xml`, mimeType: 'text/xml', buffer: Buffer.from(xml, 'utf8') });
  await page.getByRole('button', { name: 'Ler nota' }).click();
  await expect(page.getByTestId('nfe-erro')).toContainText('já foi importada');
});

test('trocar a ação do item para "Ignorar": não entra no estoque; nota sem duplicatas vira 1 título à vista', async ({ page, request }) => {
  const numero = unico();
  const xml = montarNfe({
    numero,
    cnpjEmitente: cnpj(String(randomInt(100000000000, 899999999999))),
    cnpjDest: await cnpjDaOficina(request),
    itens: [{ cProd: `IG-${numero}`, xProd: `Item ignorado ${numero}`, qCom: '1.0000', vUnCom: '50.0000', vProd: '50.00' }],
  });
  await loginMock(page);
  await page.goto('/estoque');
  await page.getByRole('tab', { name: 'Importar NF-e' }).click();
  await page.getByTestId('nfe-arquivo').setInputFiles({ name: `nota-${numero}.xml`, mimeType: 'text/xml', buffer: Buffer.from(xml, 'utf8') });
  await page.getByRole('button', { name: 'Ler nota' }).click();
  const previa = page.getByTestId('nfe-previa');
  await expect(previa.getByTestId('nfe-duplicatas')).toContainText('título à vista');
  await previa.getByTestId('nfe-item-1').getByRole('combobox').click();
  await page.getByRole('option', { name: 'Ignorar' }).click();
  await expect(previa.getByTestId('nfe-item-1')).toContainText('não entra no estoque');
  await page.getByTestId('nfe-confirmar').click();
  const ok = page.getByTestId('nfe-resultado');
  await expect(ok).toContainText('0 entrada(s) no estoque');
  await expect(ok).toContainText('1 conta(s) a pagar');
});

test('quem não tem permissão (mecânico) não vê a aba Importar NF-e', async ({ page }) => {
  await loginMock(page);
  await page.evaluate(() => localStorage.setItem('dev-role', 'mechanic'));
  await page.goto('/estoque');
  await page.waitForSelector('.MuiDataGrid-root');
  await expect(page.getByRole('tab', { name: 'Importar NF-e' })).toHaveCount(0);
  await page.evaluate(() => localStorage.removeItem('dev-role'));
});
