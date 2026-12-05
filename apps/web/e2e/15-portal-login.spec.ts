import { randomInt } from 'node:crypto';
import { PrismaClient } from '@prisma/client';
import { test, expect, type APIRequestContext, type Page } from '@playwright/test';

// Login do portal por OTP (j-20261205-ji): uma chamada por tentativa; errar não trava o cliente.
// O código sai por WhatsApp, então o teste o lê direto do banco (DATABASE_URL do ambiente de teste).

const API = process.env.E2E_API_URL ?? 'http://localhost:3333';
const headers = { Authorization: 'Bearer dev-token' };
const BLOQUEIO = 'Muitas tentativas, aguarde alguns minutos';

test.skip(!process.env.DATABASE_URL, 'precisa de DATABASE_URL para ler o código enviado');

async function criarClientePortal(request: APIRequestContext) {
  const telefone = `119${String(randomInt(0, 1e8)).padStart(8, '0')}`;
  const res = await request.post(`${API}/api/v1/clientes`, {
    headers,
    data: { tipo: 'PF', nome: `Portal e2e ${telefone}`, whatsapp: telefone },
  });
  expect(res.ok(), await res.text()).toBeTruthy();
  return telefone;
}

async function ultimoOtp(telefone: string) {
  const prisma = new PrismaClient();
  try {
    return (await prisma.portalOtp.findFirstOrThrow({ where: { telefone }, orderBy: { createdAt: 'desc' } })).otp;
  } finally {
    await prisma.$disconnect();
  }
}

const errar = (otp: string) => otp.slice(0, 5) + String((Number(otp[5]) + 1) % 10);

async function pedirCodigo(page: Page, telefone: string) {
  const chamadas: number[] = [];
  page.on('response', (r) => {
    if (r.url().includes('/portal/auth/verificar-otp') && r.request().method() === 'POST') chamadas.push(r.status());
  });
  await page.goto('/portal');
  await page.getByLabel('Telefone/WhatsApp').fill(telefone);
  await page.getByRole('button', { name: 'Enviar código' }).click();
  await expect(page.getByText('Digite o código de 6 dígitos')).toBeVisible();
  return { chamadas, otp: await ultimoOtp(telefone) };
}

async function digitar(page: Page, codigo: string) {
  const campos = page.locator('input[inputmode="numeric"]');
  for (let i = 0; i < 6; i++) await campos.nth(i).fill(codigo[i]!);
}

test.describe('Portal — login por código', () => {
  test('errar uma vez, corrigir e entrar: uma chamada por tentativa', async ({ page, request }) => {
    const { chamadas, otp } = await pedirCodigo(page, await criarClientePortal(request));

    await digitar(page, errar(otp));
    await expect(page.getByRole('alert')).toHaveText('OTP inválido ou expirado.');
    await page.waitForTimeout(1500); // dá tempo de um reenvio em loop aparecer
    expect(chamadas).toEqual([422]);
    for (const campo of await page.locator('input[inputmode="numeric"]').all()) await expect(campo).toHaveValue('');

    await digitar(page, otp);
    await expect(page).toHaveURL(/\/portal\/os$/);
    expect(chamadas).toEqual([422, 200]);
  });

  test('depois de 5 erros a tela avisa o bloqueio (429)', async ({ page, request }) => {
    const telefone = await criarClientePortal(request);
    const { chamadas, otp } = await pedirCodigo(page, telefone);
    for (let i = 0; i < 5; i++) {
      await request.post(`${API}/api/v1/portal/auth/verificar-otp`, { data: { telefone, otp: errar(otp) } });
    }

    await digitar(page, otp);
    await expect(page.getByRole('alert')).toHaveText(BLOQUEIO);
    await page.waitForTimeout(1500);
    expect(chamadas).toEqual([429]);
  });
});
