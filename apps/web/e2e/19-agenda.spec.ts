import { randomInt } from 'node:crypto';
import { test, expect, type APIRequestContext } from '@playwright/test';
import { loginMock } from './helpers/auth';
import { SHOTS } from './helpers/shots';

// W1-9 — agenda simples (j-20261205-tz).

const API = process.env.E2E_API_URL ?? 'http://localhost:3333';
const headers = { Authorization: 'Bearer dev-token' };

async function enviar<T>(request: APIRequestContext, url: string, data: unknown) {
  const res = await request.post(`${API}${url}`, { headers, data: data as object });
  expect(res.ok(), `${url} → ${res.status()} ${await res.text()}`).toBeTruthy();
  return ((await res.json()) as { data: T }).data;
}

async function clienteComVeiculo(request: APIRequestContext) {
  const nome = `Agenda e2e ${randomInt(0, 1e8)}`;
  const cliente = await enviar<{ id: string }>(request, '/api/v1/clientes', { tipo: 'PF', nome });
  const L = () => String.fromCharCode(65 + randomInt(0, 26));
  const D = () => randomInt(0, 10);
  const placa = `${L()}${L()}${L()}${D()}${L()}${D()}${D()}`;
  const veiculo = await enviar<{ id: string }>(request, '/api/v1/veiculos', {
    clienteId: cliente.id,
    placa,
    marca: 'Fiat',
    modelo: 'Uno',
    ano: 2018,
    km: 42000,
  });
  return { nome, placa, clienteId: cliente.id, veiculoId: veiculo.id };
}

/** "YYYY-MM-DD" em São Paulo, deslocado em `dias`. */
const diaSP = (dias: number) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date(Date.now() + dias * 86_400_000));

test('agendar para ontem, ver como atrasado e abrir a OS', async ({ page, request }) => {
  const { nome, placa } = await clienteComVeiculo(request);
  await loginMock(page);
  await page.goto('/agenda');
  await expect(page.getByRole('heading', { name: 'Agenda' })).toBeVisible();

  await page.getByRole('button', { name: 'Novo agendamento' }).click();
  const form = page.getByRole('dialog');
  await form.getByLabel('Cliente').fill(nome);
  await page.getByRole('option', { name: nome }).click();
  await form.getByLabel('Veículo').click();
  await page.getByRole('option', { name: new RegExp(placa) }).click();
  await form.getByLabel('Data').fill(diaSP(-1));
  await form.getByLabel('Hora').fill('09:30');
  await form.getByLabel('Descrição').fill('Revisão dos freios');
  await form.getByRole('button', { name: 'Salvar' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);

  const atrasado = page.getByTestId('agenda-atrasados').getByRole('button', { name: new RegExp(nome) });
  await expect(atrasado).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/agenda-atrasado.png`, fullPage: true });
  await atrasado.click();

  const detalhe = page.getByRole('dialog');
  await expect(detalhe.getByText('Atrasado')).toBeVisible();
  await detalhe.getByRole('button', { name: 'Abrir OS' }).click();
  await expect(page.getByLabel('KM de entrada')).toHaveValue('42000');
  await page.getByRole('button', { name: 'Criar OS' }).click();

  await expect(page).toHaveURL(/\/os\/[0-9a-f-]{36}$/);
  await expect(page.getByText(nome).first()).toBeVisible();
  await expect(page.getByText(new RegExp(placa)).first()).toBeVisible();
});

test('semana e dia, aviso de conflito e mecânico só lê', async ({ page, request }) => {
  const { nome, clienteId, veiculoId } = await clienteComVeiculo(request);
  const dia = diaSP(40);
  await enviar(request, '/api/v1/agenda', { clienteId, veiculoId, inicio: `${dia}T14:00:00-03:00` });
  await loginMock(page);
  await page.goto('/agenda');

  await page.getByRole('button', { name: 'Dia', exact: true }).click();
  await page.getByLabel('Ir para').fill(dia);
  const item = page.getByTestId(`agenda-dia-${dia}`).getByRole('button', { name: new RegExp(nome) });
  await expect(item).toContainText('14:00');
  await page.getByRole('button', { name: 'Semana' }).click();
  await expect(item).toBeVisible();
  await page.getByRole('button', { name: 'Próximo' }).click();
  await expect(item).toHaveCount(0);
  await page.getByRole('button', { name: 'Anterior' }).click();
  await expect(item).toBeVisible();

  await page.getByRole('button', { name: 'Novo agendamento' }).click();
  await page.getByRole('dialog').getByLabel('Data').fill(dia);
  await page.getByRole('dialog').getByLabel('Hora').fill('14:30');
  await expect(page.getByTestId('agenda-conflito')).toContainText(nome);
  await page.getByRole('dialog').getByRole('button', { name: 'Fechar' }).click();

  await page.evaluate(() => localStorage.setItem('dev-role', 'mechanic'));
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Agenda' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Novo agendamento' })).toHaveCount(0);
  await page.evaluate(() => localStorage.removeItem('dev-role'));
});
