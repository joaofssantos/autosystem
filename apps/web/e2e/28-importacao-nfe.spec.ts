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


async function lerNota(page: import('@playwright/test').Page, nome: string, conteudo: Buffer) {
  await loginMock(page);
  await page.goto('/estoque');
  await page.getByRole('tab', { name: 'Importar NF-e' }).click();
  await page.getByTestId('nfe-arquivo').setInputFiles({ name: nome, mimeType: 'text/xml', buffer: conteudo });
  await page.getByRole('button', { name: 'Ler nota' }).click();
  await expect(page.getByTestId('nfe-previa')).toBeVisible();
}

test('R2/M1 — item CRIAR exige o lucro padrão: Confirmar desabilitado até preencher', async ({ page, request }) => {
  const numero = unico();
  const xml = montarNfe({
    numero,
    cnpjEmitente: cnpj(String(randomInt(100000000000, 899999999999))),
    cnpjDest: await cnpjDaOficina(request),
    itens: [{ cProd: `LP-${numero}`, xProd: `Peça sem preço ${numero}`, qCom: '1.0000', vUnCom: '50.0000', vProd: '50.00' }],
  });
  await lerNota(page, `nota-${numero}.xml`, Buffer.from(xml, 'utf8'));
  const confirmar = page.getByTestId('nfe-confirmar');
  await expect(page.getByTestId('nfe-item-1')).toContainText('Informe o lucro padrão');
  await expect(confirmar).toBeDisabled();
  await page.getByTestId('nfe-item-1').getByLabel('Lucro padrão (%)').fill('30');
  await expect(confirmar).toBeEnabled();
  await page.getByTestId('nfe-item-1').getByLabel('Lucro padrão (%)').fill('0');
  await expect(confirmar).toBeDisabled();
});

test('R2/m4 — mudar um parâmetro depois da prévia limpa a prévia (gerar de novo)', async ({ page, request }) => {
  const numero = unico();
  const xml = montarNfe({
    numero,
    cnpjEmitente: cnpj(String(randomInt(100000000000, 899999999999))),
    cnpjDest: await cnpjDaOficina(request),
    itens: [{ cProd: `PM-${numero}`, xProd: `Peça param ${numero}`, qCom: '1.0000', vUnCom: '50.0000', vProd: '50.00' }],
  });
  await lerNota(page, `nota-${numero}.xml`, Buffer.from(xml, 'utf8'));
  await page.getByLabel('Considerar desconto no custo').click();
  await expect(page.getByTestId('nfe-previa')).toHaveCount(0);
  await page.getByRole('button', { name: 'Ler nota' }).click();
  await expect(page.getByTestId('nfe-previa')).toBeVisible();
  await page.getByLabel('Lançar no financeiro').click();
  await expect(page.getByTestId('nfe-previa')).toHaveCount(0);
});

test('R2/m2 — "Adicionar duplicata" propõe o saldo restante, nunca 0.00; valor vazio/zero bloqueia', async ({ page, request }) => {
  const numero = unico();
  const xml = montarNfe({
    numero,
    cnpjEmitente: cnpj(String(randomInt(100000000000, 899999999999))),
    cnpjDest: await cnpjDaOficina(request),
    itens: [{ cProd: `DP-${numero}`, xProd: `Peça dup ${numero}`, qCom: '1.0000', vUnCom: '100.0000', vProd: '100.00' }],
    duplicatas: [{ nDup: '001', dVenc: '2027-01-10', vDup: '60.00' }],
  });
  await lerNota(page, `nota-${numero}.xml`, Buffer.from(xml, 'utf8'));
  await page.getByTestId('nfe-item-1').getByLabel('Lucro padrão (%)').fill('30');
  await page.getByRole('button', { name: 'Adicionar duplicata' }).click();
  await expect(page.getByTestId('nfe-dup-valor-1')).toHaveValue('40.00');
  await page.getByTestId('nfe-dup-valor-1').fill('0');
  await expect(page.getByTestId('nfe-confirmar')).toBeDisabled();
  await page.getByTestId('nfe-dup-valor-1').fill('40.00');
  await expect(page.getByTestId('nfe-confirmar')).toBeEnabled();
  // Sem saldo restante: a nova duplicata nasce vazia (e bloqueia).
  await page.getByRole('button', { name: 'Adicionar duplicata' }).click();
  await expect(page.getByTestId('nfe-dup-valor-2')).toHaveValue('');
  await expect(page.getByTestId('nfe-confirmar')).toBeDisabled();
});

test('R2/m3 — XML em ISO-8859-1 é importado com o acento certo e "Ver movimentações" abre a aba de Movimentações', async ({ page, request }) => {
  const numero = unico();
  const nome = `Óleo câmbio ação ${numero}`;
  const utf = montarNfe({
    numero,
    cnpjEmitente: cnpj(String(randomInt(100000000000, 899999999999))),
    cnpjDest: await cnpjDaOficina(request),
    itens: [{ cProd: `LT-${numero}`, xProd: nome, qCom: '1.0000', vUnCom: '50.0000', vProd: '50.00' }],
  });
  const latin = Buffer.from(utf.replace('encoding="UTF-8"', 'encoding="ISO-8859-1"'), 'latin1');
  await lerNota(page, `nota-${numero}.xml`, latin);
  await expect(page.getByTestId('nfe-item-1')).toContainText(nome);
  await page.getByTestId('nfe-item-1').getByLabel('Lucro padrão (%)').fill('30');
  await page.getByTestId('nfe-confirmar').click();
  await expect(page.getByTestId('nfe-resultado')).toContainText('1 produto(s) criado(s)');
  const busca = await lerJson<{ data: Array<{ nome: string }> }>(request, `/api/v1/estoque/produtos?search=${encodeURIComponent(numero)}`);
  expect(busca.data.map((p) => p.nome)).toContain(nome);
  await page.getByRole('button', { name: 'Ver movimentações do estoque' }).click();
  await expect(page.getByRole('tab', { name: 'Movimentações' })).toHaveAttribute('aria-selected', 'true');
});

// ====================================================================== RODADA 3

test('R3/m4b — com a prévia em andamento, parâmetros e "Escolher XML" ficam desabilitados e resposta velha é descartada', async ({ page, request }) => {
  const numero = unico();
  const xml = montarNfe({
    numero,
    cnpjEmitente: cnpj(String(randomInt(100000000000, 899999999999))),
    cnpjDest: await cnpjDaOficina(request),
    itens: [{ cProd: `CR-${numero}`, xProd: `Peça corrida ${numero}`, qCom: '1.0000', vUnCom: '50.0000', vProd: '50.00' }],
  });
  await loginMock(page);
  await page.goto('/estoque');
  await page.getByRole('tab', { name: 'Importar NF-e' }).click();
  // A prévia demora 2,5 s: dá tempo de mexer na tela enquanto a leitura está pendente.
  await page.route('**/importacao-nfe/previa*', async (route) => {
    await new Promise((ok) => setTimeout(ok, 2500));
    await route.continue();
  });
  await page.getByTestId('nfe-arquivo').setInputFiles({ name: `nota-${numero}.xml`, mimeType: 'text/xml', buffer: Buffer.from(xml, 'utf8') });
  await page.getByRole('button', { name: 'Ler nota' }).click();
  await expect(page.getByLabel('Considerar desconto no custo')).toBeDisabled();
  await expect(page.getByLabel('Lançar no financeiro')).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Escolher XML' })).toBeDisabled();
  // Troca o arquivo "por baixo" (o input escondido) enquanto a leitura está pendente: a resposta velha não pode aparecer.
  await page.getByTestId('nfe-arquivo').setInputFiles({ name: 'outro.xml', mimeType: 'text/xml', buffer: Buffer.from('<a/>') });
  await page.waitForTimeout(3500);
  await expect(page.getByTestId('nfe-previa')).toHaveCount(0);
  await expect(page.getByTestId('nfe-nome-arquivo')).toHaveText('outro.xml');
});

test('R3/nit — lucro acima de 1000 é recusado na tela com mensagem clara', async ({ page, request }) => {
  const numero = unico();
  const xml = montarNfe({
    numero,
    cnpjEmitente: cnpj(String(randomInt(100000000000, 899999999999))),
    cnpjDest: await cnpjDaOficina(request),
    itens: [{ cProd: `LM-${numero}`, xProd: `Peça lucro ${numero}`, qCom: '1.0000', vUnCom: '50.0000', vProd: '50.00' }],
  });
  await lerNota(page, `nota-${numero}.xml`, Buffer.from(xml, 'utf8'));
  const campo = page.getByTestId('nfe-item-1').getByLabel('Lucro padrão (%)');
  await campo.fill('1500');
  await expect(page.getByTestId('nfe-item-1')).toContainText('no máximo 1000');
  await expect(page.getByTestId('nfe-confirmar')).toBeDisabled();
  await campo.fill('1000');
  await expect(page.getByTestId('nfe-confirmar')).toBeEnabled();
});
