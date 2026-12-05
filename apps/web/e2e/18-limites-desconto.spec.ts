import { createSign, randomInt } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { PrismaClient } from '@prisma/client';
import { test, expect, type APIRequestContext, type Page } from '@playwright/test';
import { loginMock } from './helpers/auth';
import { SHOTS } from './helpers/shots';

// W1-8 — limites de desconto (j-20261205-py).
// O usuário limitado usa um token assinado por um par de chaves descartável: a API sob teste precisa
// subir com CLERK_JWT_KEY (pública) e o teste recebe E2E_CLERK_PRIVATE_KEY_FILE (privada).

const API = process.env.E2E_API_URL ?? 'http://localhost:3333';
const headers = { Authorization: 'Bearer dev-token' };
const CHAVE = process.env.E2E_CLERK_PRIVATE_KEY_FILE;

function tokenDe(sub: string, role: string) {
  const b64 = (v: object) => Buffer.from(JSON.stringify(v)).toString('base64url');
  const agora = Math.floor(Date.now() / 1000);
  const corpo = `${b64({ alg: 'RS256', typ: 'JWT', kid: 'e2e' })}.${b64({
    sub,
    role,
    tenantSchema: 'public',
    tenantId: 'public',
    iat: agora - 5,
    nbf: agora - 5,
    exp: agora + 600,
  })}`;
  return `${corpo}.${createSign('RSA-SHA256').update(corpo).sign(readFileSync(CHAVE!, 'utf8'), 'base64url')}`;
}

async function enviar<T>(request: APIRequestContext, url: string, data: unknown, method: 'POST' | 'PUT' = 'POST') {
  const res = await request.fetch(`${API}${url}`, { method, headers, data: data as object });
  expect(res.ok(), `${url} → ${res.status()} ${await res.text()}`).toBeTruthy();
  return ((await res.json()) as { data: T }).data;
}

async function criarOs(request: APIRequestContext) {
  const cliente = await enviar<{ id: string }>(request, '/api/v1/clientes', {
    tipo: 'PF',
    nome: `Desconto e2e ${randomInt(0, 1e8)}`,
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
  const os = await enviar<{ id: string }>(request, '/api/v1/os', {
    clienteId: cliente.id,
    veiculoId: veiculo.id,
    kmEntrada: 1000,
  });
  return { os, cliente };
}

/** Recepcionista: UI com o papel simulado e chamadas à API com um token desse papel. */
async function entrarComoRecepcao(page: Page, sub: string) {
  await loginMock(page);
  await page.evaluate(() => localStorage.setItem('dev-role', 'receptionist'));
  await page.route(`${API}/api/v1/**`, async (route) => {
    const req = route.request();
    if (req.method() === 'OPTIONS') return route.continue();
    await route.continue({ headers: { ...req.headers(), authorization: `Bearer ${tokenDe(sub, 'receptionist')}` } });
  });
}

async function adicionarServico(page: Page, descricao: string, desconto: string) {
  await page.getByRole('button', { name: 'Adicionar item' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Tipo', { exact: true }).selectOption('MAO_OBRA');
  await dialog.getByLabel('Tipo de serviço').selectOption({ index: 1 });
  await dialog.getByLabel('Descrição').fill(descricao);
  await dialog.getByLabel('Preço unitário').fill('100');
  await dialog.getByLabel('Horas').fill('1');
  await dialog.getByLabel('Desconto (0–1)').fill(desconto);
  return dialog;
}

test.describe('Limites de desconto', () => {
  test('usuário limitado vê o limite e o erro; o dono consegue gravar acima', async ({ page, request }) => {
    test.skip(!CHAVE || !process.env.DATABASE_URL, 'precisa de E2E_CLERK_PRIVATE_KEY_FILE e DATABASE_URL');
    const sub = `e2e-recep-${randomInt(0, 1e8)}`;
    // Sem linha prévia: o primeiro acesso da recepção cria o usuário, que passa a aparecer para o dono.
    const primeiro = await request.get(`${API}/api/v1/os`, {
      headers: { Authorization: `Bearer ${tokenDe(sub, 'receptionist')}` },
    });
    expect(primeiro.ok(), await primeiro.text()).toBeTruthy();
    const usuarios = await (await request.get(`${API}/api/v1/usuarios`, { headers })).json();
    const usuario = (usuarios.data as Array<{ id: string; email: string }>).find((u) => u.email.startsWith(sub));
    expect(usuario, 'usuário criado no primeiro acesso').toBeTruthy();
    const { os } = await criarOs(request);

    // O dono grava o limite do usuário pela tela de configurações.
    await loginMock(page);
    await page.goto('/configuracoes');
    await page.getByRole('tab', { name: 'Operacional' }).click();
    const linha = page.getByTestId(`limite-usuario-${usuario!.id}`);
    // Sem e-mail no token: a tela não mostra o endereço interno.
    await expect(linha).not.toContainText('sem-email.invalid');
    await linha.getByLabel('Serviços (%)').fill('10');
    await linha.getByRole('button', { name: 'Salvar limite' }).click();
    await expect(page.getByText('Limite salvo.')).toBeVisible();

    await entrarComoRecepcao(page, sub);
    await page.goto(`/os/${os.id}`);
    const dialog = await adicionarServico(page, 'Serviço limitado', '0.15');
    await expect(dialog.getByText(/Seu limite: 10% \(limite do usuário\)/)).toBeVisible();
    await dialog.getByRole('button', { name: 'Adicionar' }).click();
    await expect(dialog.getByRole('alert')).toContainText('Desconto de 15% em serviços acima do limite de 10%');
    await page.screenshot({ path: `${SHOTS}/desconto-acima-do-limite.png` });
    await dialog.getByRole('button', { name: 'Cancelar' }).click();

    // Desconto geral da OS segue a mesma regra.
    await page.getByLabel('Desconto global (0–1)').fill('0.2');
    await page.getByRole('button', { name: 'Salvar', exact: true }).click();
    await expect(page.getByRole('alert').filter({ hasText: 'Desconto de 20% geral da OS' })).toBeVisible();

    // Remover o item sem desconto concentraria item + geral acima do teto: a tela mostra o motivo.
    const tipos = await (await request.get(`${API}/api/v1/servicos`, { headers, params: { page: 1, pageSize: 1 } })).json();
    const servico = (descricao: string, precoUnitario: number, desconto: number) =>
      enviar(request, `/api/v1/os/${os.id}/itens`, {
        tipo: 'MAO_OBRA',
        tipoServicoId: tipos.data[0].id,
        descricao,
        quantidade: 1,
        precoUnitario,
        desconto,
      });
    await servico('Sem desconto grande', 900, 0);
    await servico('Com desconto', 100, 0.1);
    await enviar(request, `/api/v1/os/${os.id}`, { desconto: 0.1 }, 'PUT');
    await page.reload();
    page.once('dialog', (d) => d.accept());
    const grande = page.locator('[data-testid^="os-item-"]').filter({ hasText: 'Sem desconto grande' });
    await grande.getByRole('button', { name: 'Remover' }).click();
    await expect(grande.getByRole('alert')).toContainText('efetivo: item + geral');
    await enviar(request, `/api/v1/os/${os.id}`, { desconto: 0 }, 'PUT');

    await page.unrouteAll();
    await page.evaluate(() => localStorage.removeItem('dev-role'));
    await page.goto(`/os/${os.id}`);
    const doDono = await adicionarServico(page, 'Serviço do dono', '0.15');
    await doDono.getByRole('button', { name: 'Adicionar' }).click();
    await expect(page.getByRole('dialog')).toBeHidden();
    await expect(page.getByText('Serviço do dono')).toBeVisible();
  });

  test('limites da oficina e do cliente são gravados e podem ser limpos pela tela', async ({ page, request }) => {
    const { cliente } = await criarOs(request);
    await loginMock(page);
    try {
      await page.goto('/configuracoes');
      await page.getByRole('tab', { name: 'Operacional' }).click();
      const oficina = page.getByTestId('limite-oficina');
      await oficina.getByLabel('Peças (%)').fill('25');
      await oficina.getByRole('button', { name: 'Salvar limite' }).click();
      await expect(page.getByText('Limite salvo.')).toBeVisible();
      await page.reload();
      await page.getByRole('tab', { name: 'Operacional' }).click();
      await expect(oficina.getByLabel('Peças (%)')).toHaveValue('25');
    } finally {
      await enviar(request, '/api/v1/configuracoes', { limiteDescontoPecas: null }, 'PUT');
    }

    await page.goto(`/clientes/${cliente.id}/editar`);
    await page.getByTestId('cliente-financeiro').getByRole('button', { name: 'Financeiro' }).click();
    const campo = page.getByLabel('Limite de desconto em peças (%)');
    await campo.fill('7.5');
    await page.getByRole('button', { name: 'Salvar' }).click();
    await expect(page).toHaveURL(new RegExp(`/clientes/${cliente.id}$`));
    await page.goto(`/clientes/${cliente.id}/editar`);
    await expect(campo).toHaveValue('7.5');
    await campo.fill('');
    await page.getByRole('button', { name: 'Salvar' }).click();
    await expect(page).toHaveURL(new RegExp(`/clientes/${cliente.id}$`));
    const salvo = await (await request.get(`${API}/api/v1/clientes/${cliente.id}`, { headers })).json();
    expect(salvo.data.limiteDescontoPecas).toBeNull();

    // Recepção vê, mas não altera o limite; o resto do cadastro continua salvando.
    await page.evaluate(() => localStorage.setItem('dev-role', 'receptionist'));
    await page.goto(`/clientes/${cliente.id}/editar`);
    await page.getByTestId('cliente-financeiro').getByRole('button', { name: 'Financeiro' }).click();
    await expect(campo).toBeDisabled();
    await page.evaluate(() => localStorage.removeItem('dev-role'));
  });

  test('portal: item incluído depois da abertura → aviso e a tela recarrega', async ({ page, request }) => {
    test.skip(!process.env.DATABASE_URL, 'precisa de DATABASE_URL para ler o código enviado');
    const telefone = `119${String(randomInt(0, 1e8)).padStart(8, '0')}`;
    const { os, cliente } = await criarOs(request);
    await enviar(request, `/api/v1/clientes/${cliente.id}`, { whatsapp: telefone }, 'PUT');
    const servicos = await (await request.get(`${API}/api/v1/servicos`, { headers, params: { page: 1, pageSize: 1 } })).json();
    const item = (descricao: string) =>
      enviar(request, `/api/v1/os/${os.id}/itens`, {
        tipo: 'MAO_OBRA',
        tipoServicoId: servicos.data[0].id,
        descricao,
        quantidade: 1,
        precoUnitario: 100,
      });
    await item('Item visto');
    await enviar(request, `/api/v1/os/${os.id}/status`, { novoStatus: 'AGUARDANDO_APROVACAO' });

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

    await page.goto(`/portal/os/${os.id}`);
    await expect(page.getByTestId('portal-total')).toHaveText('R$ 100,00');
    await item('Item novo');
    await page.getByRole('button', { name: 'Aprovar orçamento' }).click();
    await page.getByRole('button', { name: 'Confirmar' }).click();
    await expect(page.getByText('O orçamento mudou, recarregue a página')).toBeVisible();
    await expect(page.getByRole('checkbox', { name: /Item novo/ })).toBeVisible();
    await expect(page.getByTestId('portal-total')).toHaveText('R$ 200,00');
    await page.getByRole('button', { name: 'Aprovar orçamento' }).click();
    // Mudança só de preço também pede nova conferência.
    const os2 = await (await request.get(`${API}/api/v1/os/${os.id}`, { headers })).json();
    const novo = (os2.data.itens as Array<{ id: string; descricao: string }>).find((i) => i.descricao === 'Item novo')!;
    await expect(page.getByTestId('portal-total')).toHaveText('R$ 200,00');
    await enviar(request, `/api/v1/os/${os.id}/itens/${novo.id}`, { tipo: 'MAO_OBRA', precoUnitario: 800 }, 'PUT');
    await page.getByRole('button', { name: 'Confirmar' }).click();
    await expect(page.getByText('O orçamento mudou, recarregue a página')).toBeVisible();
    await expect(page.getByTestId('portal-total')).toHaveText('R$ 900,00');
    await page.getByRole('button', { name: 'Aprovar orçamento' }).click();
    await page.getByRole('button', { name: 'Confirmar' }).click();
    await expect(page.getByText('Status: APROVADA')).toBeVisible();
  });
});
