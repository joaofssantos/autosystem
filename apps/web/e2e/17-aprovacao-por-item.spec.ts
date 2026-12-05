import { randomInt } from 'node:crypto';
import { PrismaClient } from '@prisma/client';
import { test, expect, type APIRequestContext, type Page } from '@playwright/test';
import { loginMock } from './helpers/auth';
import { SHOTS } from './helpers/shots';

// W1-7 — aprovação por item do orçamento (j-20261205-9r).

const API = process.env.E2E_API_URL ?? 'http://localhost:3333';
const headers = { Authorization: 'Bearer dev-token' };

async function enviar<T>(request: APIRequestContext, url: string, data: unknown, method: 'POST' | 'PUT' = 'POST') {
  const res = await request.fetch(`${API}${url}`, { method, headers, data: data as object });
  expect(res.ok(), `${url} → ${res.status()} ${await res.text()}`).toBeTruthy();
  return ((await res.json()) as { data: T }).data;
}

/** OS aguardando aprovação com duas mãos de obra: R$ 250 e R$ 150. */
async function criarOrcamento(request: APIRequestContext) {
  const telefone = `119${String(randomInt(0, 1e8)).padStart(8, '0')}`;
  const cliente = await enviar<{ id: string }>(request, '/api/v1/clientes', {
    tipo: 'PF',
    nome: `Orçamento e2e ${telefone}`,
    whatsapp: telefone,
  });
  const L = () => String.fromCharCode(65 + randomInt(0, 26));
  const D = () => randomInt(0, 10);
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
  const item = (descricao: string, precoUnitario: number) =>
    enviar<{ id: string }>(request, `/api/v1/os/${os.id}/itens`, {
      tipo: 'MAO_OBRA',
      tipoServicoId: servicos.data[0].id,
      descricao,
      quantidade: 1,
      precoUnitario,
    });
  const alinhamento = await item('Alinhamento e2e', 250);
  const polimento = await item('Polimento e2e', 150);
  await enviar(request, `/api/v1/os/${os.id}/status`, { novoStatus: 'AGUARDANDO_APROVACAO' });
  return { os, telefone, alinhamento, polimento };
}

async function entrarNoPortal(page: Page, telefone: string) {
  await page.goto('/portal');
  await page.getByLabel('Telefone/WhatsApp').fill(telefone);
  await page.getByRole('button', { name: 'Enviar código' }).click();
  await expect(page.getByText('Digite o código de 6 dígitos')).toBeVisible();
  const prisma = new PrismaClient();
  const { otp } = await prisma.portalOtp
    .findFirstOrThrow({ where: { telefone }, orderBy: { createdAt: 'desc' } })
    .finally(() => prisma.$disconnect());
  const campos = page.locator('input[inputmode="numeric"]');
  for (let i = 0; i < 6; i++) await campos.nth(i).fill(otp[i]!);
  await expect(page).toHaveURL(/\/portal\/os$/);
}

test.describe('Aprovação por item', () => {
  test('cliente desmarca um item no portal e a equipe vê o item reprovado e o total reduzido', async ({ page, request }) => {
    test.skip(!process.env.DATABASE_URL, 'precisa de DATABASE_URL para ler o código enviado');
    const o = await criarOrcamento(request);

    await entrarNoPortal(page, o.telefone);
    await page.goto(`/portal/os/${o.os.id}`);
    const total = page.getByTestId('portal-total');
    await expect(total).toHaveText('R$ 400,00');
    await page.getByRole('checkbox', { name: /Alinhamento e2e/ }).uncheck();
    await expect(total).toHaveText('R$ 150,00');
    await page.getByRole('checkbox', { name: /Polimento e2e/ }).uncheck();
    await expect(page.getByRole('button', { name: 'Aprovar orçamento' })).toBeDisabled();
    await page.getByRole('checkbox', { name: /Polimento e2e/ }).check();
    await page.screenshot({ path: `${SHOTS}/portal-aprovacao-por-item.png` });
    await page.getByRole('button', { name: 'Aprovar orçamento' }).click();
    await page.getByRole('button', { name: 'Confirmar' }).click();
    await expect(page.getByText('Status: APROVADA')).toBeVisible();
    await expect(total).toHaveText('R$ 150,00');
    await expect(page.getByTestId(`portal-item-${o.alinhamento.id}`)).toContainText('Não aprovado');

    await loginMock(page);
    await page.goto(`/os/${o.os.id}`);
    const linha = page.getByTestId(`os-item-${o.alinhamento.id}`);
    await expect(linha).toContainText('Reprovado');
    await expect(linha.getByText('Alinhamento e2e')).toHaveCSS('text-decoration-line', 'line-through');
    await expect(page.getByTestId('os-resumo-total')).toHaveText('R$ 150.00');
    await page.screenshot({ path: `${SHOTS}/os-item-reprovado.png` });
  });

  test('equipe reprova e reaprova o item pela linha da OS', async ({ page, request }) => {
    await loginMock(page);
    const o = await criarOrcamento(request);
    await page.goto(`/os/${o.os.id}`);
    const total = page.getByTestId('os-resumo-total');
    const linha = page.getByTestId(`os-item-${o.polimento.id}`);

    await linha.getByRole('button', { name: 'Reprovar' }).click();
    await expect(linha).toContainText('Reprovado');
    await expect(total).toHaveText('R$ 250.00');
    await linha.getByRole('button', { name: 'Aprovar' }).click();
    await expect(linha).not.toContainText('Reprovado');
    await expect(total).toHaveText('R$ 400.00');
  });

  test('configuração "itens nascem aprovados" é salva na hora', async ({ page, request }) => {
    await loginMock(page);
    try {
      await page.goto('/configuracoes');
      await page.getByRole('tab', { name: 'Operacional' }).click();
      const chave = page.getByTestId('config-itens-nascem-aprovados').locator('input');
      await expect(chave).toBeChecked();
      await chave.click();
      await expect(chave).not.toBeChecked();
      await page.reload();
      await page.getByRole('tab', { name: 'Operacional' }).click();
      await expect(chave).not.toBeChecked();
    } finally {
      await enviar(request, '/api/v1/configuracoes', { itensNascemAprovados: true }, 'PUT');
    }
  });
});
