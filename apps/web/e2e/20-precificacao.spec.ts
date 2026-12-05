import { randomInt } from 'node:crypto';
import { test, expect, type APIRequestContext } from '@playwright/test';
import { loginMock } from './helpers/auth';
import { SHOTS } from './helpers/shots';

// W1-12 — precificação por margem/markup e pendências C1/C2 da W1-9 (j-20261205-id).

const API = process.env.E2E_API_URL ?? 'http://localhost:3333';
const headers = { Authorization: 'Bearer dev-token' };

test.use({ viewport: { width: 1700, height: 1000 } });

async function enviar<T>(request: APIRequestContext, url: string, data: unknown) {
  const res = await request.post(`${API}${url}`, { headers, data: data as object });
  expect(res.ok(), `${url} → ${res.status()} ${await res.text()}`).toBeTruthy();
  return ((await res.json()) as { data: T }).data;
}

test('peça com custo 60 e lucro 40%: sugere 100,00, salva e a lista mostra a margem', async ({ page }) => {
  const nome = `Peça margem ${randomInt(0, 1e8)}`;
  await loginMock(page);
  await page.goto('/estoque');
  await page.getByRole('button', { name: 'Novo', exact: true }).click();
  const form = page.getByRole('dialog');
  await form.getByLabel('Nome').fill(nome);
  await form.getByLabel('Preço compra').fill('60');
  await form.getByLabel('Lucro padrão (%)').fill('40');
  await expect(form.getByTestId('preco-sugerido')).toContainText('100,00');
  await expect(form.getByTestId('margem-real')).toContainText('—');
  await form.getByRole('button', { name: 'Usar preço sugerido' }).click();
  await expect(form.getByLabel('Preço venda')).toHaveValue('100');
  await expect(form.getByTestId('margem-real')).toContainText('40%');
  await expect(form.getByTestId('margem-real')).toContainText('66,67%');
  await page.screenshot({ path: `${SHOTS}/precificacao-cadastro.png`, animations: 'disabled' });
  await form.getByRole('button', { name: 'Criar' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);

  await page.getByLabel('Buscar').fill(nome);
  const linha = page.getByRole('row', { name: new RegExp(nome) });
  await expect(linha.locator('[data-field="margem"]')).toHaveText('40%');
  await expect(linha.locator('[data-field="markup"]')).toHaveText('66,67%');
  await page.screenshot({ path: `${SHOTS}/precificacao-lista.png` });

  // Mudar só o custo, sem tocar no preço: o servidor recalcula.
  await linha.getByRole('button', { name: 'Editar' }).click();
  await form.getByLabel('Preço compra').fill('120');
  await expect(form.getByTestId('preco-sugerido')).toContainText('200,00');
  await expect(form.getByText(/será recalculado/i)).toBeVisible();
  await form.getByRole('button', { name: 'Salvar' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(linha.locator('[data-field="precoVenda"]')).toContainText('200');

  // Preço digitado à mão prevalece.
  await linha.getByRole('button', { name: 'Editar' }).click();
  await form.getByLabel('Preço venda').fill('150');
  await form.getByRole('button', { name: 'Salvar' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(linha.locator('[data-field="margem"]')).toHaveText('20%');
});

test('sem preço e sem usar o botão, o cadastro calcula pelo lucro', async ({ page }) => {
  const nome = `Peça auto ${randomInt(0, 1e8)}`;
  await loginMock(page);
  await page.goto('/estoque');
  await page.getByRole('button', { name: 'Novo', exact: true }).click();
  const form = page.getByRole('dialog');
  await form.getByLabel('Nome').fill(nome);
  await form.getByLabel('Preço compra').fill('60');
  await form.getByLabel('Lucro padrão (%)').fill('40');
  await form.getByRole('button', { name: 'Criar' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.getByLabel('Buscar').fill(nome);
  await expect(page.getByRole('row', { name: new RegExp(nome) }).locator('[data-field="margem"]')).toHaveText('40%');
});

test('configuração do método avisa que não reprecifica', async ({ page }) => {
  await loginMock(page);
  await page.goto('/configuracoes');
  await page.getByRole('tab', { name: 'Operacional' }).click();
  const campo = page.getByLabel('Método do preço de venda');
  await expect(campo).toHaveValue('MARGEM');
  try {
    await campo.selectOption('MARKUP');
    await expect(page.getByText(/produtos já cadastrados não são reprecificados/i)).toBeVisible();
    await page.reload();
    await page.getByRole('tab', { name: 'Operacional' }).click();
    await expect(campo).toHaveValue('MARKUP');
  } finally {
    // O banco é compartilhado entre os specs: volta ao padrão.
    await page.request.put(`${API}/api/v1/configuracoes`, { headers, data: { metodoPreco: 'MARGEM' } });
  }
});

test('C1: trocar o veículo no "Abrir OS" descarta o KM do anterior', async ({ page, request }) => {
  const nome = `KM e2e ${randomInt(0, 1e8)}`;
  const cliente = await enviar<{ id: string }>(request, '/api/v1/clientes', { tipo: 'PF', nome });
  const veiculo = async (km: number) => {
    const L = () => String.fromCharCode(65 + randomInt(0, 26));
    const D = () => randomInt(0, 10);
    const placa = `${L()}${L()}${L()}${D()}${L()}${D()}${D()}`;
    const v = await enviar<{ id: string }>(request, '/api/v1/veiculos', {
      clienteId: cliente.id, placa, marca: 'Fiat', modelo: 'Uno', ano: 2018, km,
    });
    return { id: v.id, placa };
  };
  const a = await veiculo(42000);
  const b = await veiculo(7000);
  const ontem = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(Date.now() - 86_400_000);
  await enviar(request, '/api/v1/agenda', { clienteId: cliente.id, veiculoId: a.id, inicio: `${ontem}T09:00:00-03:00` });

  await loginMock(page);
  await page.goto('/agenda');
  await page.getByTestId('agenda-atrasados').getByRole('button', { name: new RegExp(nome) }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Abrir OS' }).click();
  const km = page.getByLabel('KM de entrada');
  await expect(km).toHaveValue('42000');
  await km.fill('43000');
  await page.getByRole('dialog').getByLabel('Veículo').click();
  await page.getByRole('option', { name: new RegExp(b.placa) }).click();
  await expect(km).toHaveValue('7000');
});

test('C2: lista de atrasados cortada mostra o total', async ({ page }) => {
  await page.route('**/api/v1/agenda/atrasados', (route) => route.fulfill({ json: { data: [], meta: { total: 137 } } }));
  await loginMock(page);
  await page.goto('/agenda');
  const painel = page.getByTestId('agenda-atrasados');
  await expect(painel).toContainText('Atrasados (137)');
  await expect(painel).toContainText('Mostrando os 100 mais antigos');
});
