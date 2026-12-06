import { createSign, randomInt } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { test, expect, type APIRequestContext } from '@playwright/test';
import { loginMock } from './helpers/auth';
import { SHOTS } from './helpers/shots';

// W3-A — peça comprada para a OS (j-20261206-8d): origem da peça, fornecedor e custo no item.

const API = process.env.E2E_API_URL ?? 'http://localhost:3333';
const headers = { Authorization: 'Bearer dev-token' };
const CHAVE = process.env.E2E_CLERK_PRIVATE_KEY_FILE;

/** Token de um papel (par de chaves descartável: a API sobe com CLERK_JWT_KEY pública). */
function tokenDe(sub: string, role: string) {
  const b64 = (v: object) => Buffer.from(JSON.stringify(v)).toString('base64url');
  const agora = Math.floor(Date.now() / 1000);
  const corpo = `${b64({ alg: 'RS256', typ: 'JWT', kid: 'e2e' })}.${b64({
    sub, role, tenantSchema: 'public', tenantId: 'public', iat: agora - 5, nbf: agora - 5, exp: agora + 600,
  })}`;
  return `${corpo}.${createSign('RSA-SHA256').update(corpo).sign(readFileSync(CHAVE!, 'utf8'), 'base64url')}`;
}

async function enviar<T>(request: APIRequestContext, url: string, data: unknown, method: 'POST' | 'PUT' = 'POST') {
  const res = await request.fetch(`${API}${url}`, { method, headers, data: data as object });
  expect(res.ok(), `${url} → ${res.status()} ${await res.text()}`).toBeTruthy();
  return ((await res.json()) as { data: T }).data;
}

async function criarOs(request: APIRequestContext) {
  const cliente = await enviar<{ id: string }>(request, '/api/v1/clientes', { tipo: 'PF', nome: `Compra OS e2e ${randomInt(0, 1e8)}` });
  const L = () => String.fromCharCode(65 + randomInt(0, 26));
  const D = () => randomInt(0, 10);
  const veiculo = await enviar<{ id: string }>(request, '/api/v1/veiculos', {
    clienteId: cliente.id,
    placa: `${L()}${L()}${L()}${D()}${L()}${D()}${D()}`,
    marca: 'Fiat',
    modelo: 'Uno',
    ano: 2018,
  });
  return enviar<{ id: string }>(request, '/api/v1/os', { clienteId: cliente.id, veiculoId: veiculo.id, kmEntrada: 1000 });
}

test.describe('Peça comprada para a OS', () => {
  test('adiciona a peça com fornecedor e custo, vê o chip na lista e o aviso de preço abaixo do custo', async ({ page, request }) => {
    const os = await criarOs(request);
    const nomeFornecedor = `Auto Peças e2e ${randomInt(0, 1e8)}`;
    await enviar(request, '/api/v1/fornecedores', { nome: nomeFornecedor });

    await loginMock(page);
    await page.goto(`/os/${os.id}`);
    await page.getByRole('button', { name: 'Adicionar item' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('Origem da peça').selectOption('COMPRA_OS');

    await dialog.getByLabel('Fornecedor (opcional)').fill(nomeFornecedor);
    await page.getByRole('option', { name: nomeFornecedor }).click();
    await dialog.getByLabel('Descrição').fill('Bomba d’água comprada e2e');
    await dialog.getByLabel('Quantidade').fill('1');
    await dialog.getByLabel('Custo unitário').fill('150');
    // preço abaixo do custo: aviso na tela, sem bloquear
    await dialog.getByLabel('Preço unitário').fill('100');
    await expect(dialog.getByTestId('aviso-preco-abaixo-custo')).toBeVisible();
    await dialog.getByLabel('Preço unitário').fill('250');
    await expect(dialog.getByTestId('aviso-preco-abaixo-custo')).toHaveCount(0);
    await page.screenshot({ path: `${SHOTS}/29-compra-os-dialogo.png` });
    await dialog.getByRole('button', { name: 'Adicionar' }).click();
    await expect(dialog).toBeHidden();

    const chip = page.getByTestId('item-origem').filter({ hasText: 'Comprada para esta OS' });
    await expect(chip).toBeVisible();
    await expect(chip).toContainText(nomeFornecedor);
    await expect(page.getByText(/Custo R\$\s150,00/)).toBeVisible();
    await expect(page.getByTestId('aviso-custo-pendente')).toHaveCount(0);
    await page.screenshot({ path: `${SHOTS}/29-compra-os-lista.png` });

    // a API guardou a origem, o fornecedor e o custo (e o total é o preço, não o custo)
    const dados = await (await request.get(`${API}/api/v1/os/${os.id}`, { headers })).json();
    const item = dados.data.itens[0];
    expect(item).toMatchObject({ origem: 'COMPRA_OS', fornecidoPeloCliente: false, produtoId: null });
    expect(Number(item.custoUnitario)).toBe(150);
    expect(Number(dados.data.total)).toBe(250);
  });

  test('recepção cria a peça comprada sem custo: o dono vê o chip e o aviso de custo pendente', async ({ page, request }) => {
    test.skip(!CHAVE, 'precisa de E2E_CLERK_PRIVATE_KEY_FILE (token da recepção)');
    const os = await criarOs(request);
    const res = await request.fetch(`${API}/api/v1/os/${os.id}/itens`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenDe(`e2e-recep-${randomInt(0, 1e8)}`, 'receptionist')}` },
      data: { tipo: 'PECA', origem: 'COMPRA_OS', descricao: 'Comprada pela recepção e2e', quantidade: 1, precoUnitario: 90 },
    });
    expect(res.ok(), await res.text()).toBeTruthy();
    expect(JSON.stringify(await res.json())).not.toContain('custoUnitario'); // quem não vê custo não recebe o campo

    await loginMock(page);
    await page.goto(`/os/${os.id}`);
    await expect(page.getByTestId('item-origem')).toContainText('Comprada para esta OS');
    await expect(page.getByTestId('item-custo-pendente')).toBeVisible();
    await expect(page.getByTestId('aviso-custo-pendente')).toContainText('pendente em 1 item');
    await page.screenshot({ path: `${SHOTS}/29-compra-os-custo-pendente.png` });
  });

  test('M-1: OS entregue com custo pendente → "Informar custo" → o chip some; custo com 4 casas; fornecedor inativo não aparece', async ({ page, request }) => {
    test.skip(!CHAVE, 'precisa de E2E_CLERK_PRIVATE_KEY_FILE (token da recepção)');
    const os = await criarOs(request);
    const ativo = `Fornecedor ativo e2e ${randomInt(0, 1e8)}`;
    const inativo = `Fornecedor inativo e2e ${randomInt(0, 1e8)}`;
    await enviar(request, '/api/v1/fornecedores', { nome: ativo });
    const f = await enviar<{ id: string }>(request, '/api/v1/fornecedores', { nome: inativo });
    await enviar(request, `/api/v1/fornecedores/${f.id}`, { ativo: false }, 'PUT');
    const res = await request.fetch(`${API}/api/v1/os/${os.id}/itens`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenDe(`e2e-recep-${randomInt(0, 1e8)}`, 'receptionist')}` },
      data: { tipo: 'PECA', origem: 'COMPRA_OS', descricao: 'Comprada e entregue e2e', quantidade: 1, precoUnitario: 90 },
    });
    expect(res.ok(), await res.text()).toBeTruthy();
    for (const novoStatus of ['EM_EXECUCAO', 'PRONTA', 'ENTREGUE']) {
      await enviar(request, `/api/v1/os/${os.id}/status`, { novoStatus, ...(novoStatus === 'ENTREGUE' ? { kmSaida: 1100 } : {}) });
    }

    await loginMock(page);
    await page.goto(`/os/${os.id}`);
    await expect(page.getByTestId('item-custo-pendente')).toBeVisible();
    await page.getByRole('button', { name: 'Informar custo' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('Fornecedor (opcional)').fill('Fornecedor');
    await expect(page.getByRole('option', { name: ativo })).toBeVisible();
    await expect(page.getByRole('option', { name: inativo })).toHaveCount(0);
    await page.getByRole('option', { name: ativo }).click();
    await dialog.getByLabel('Custo unitário').fill('33.3333');
    await page.screenshot({ path: `${SHOTS}/29-compra-os-informar-custo.png` });
    await dialog.getByRole('button', { name: 'Salvar custo' }).click();
    await expect(dialog).toBeHidden();

    await expect(page.getByTestId('item-custo-pendente')).toHaveCount(0);
    await expect(page.getByTestId('aviso-custo-pendente')).toHaveCount(0);
    await expect(page.getByText(/Custo R\$\s33,3333/)).toBeVisible();
    await expect(page.getByTestId('item-origem')).toContainText(ativo);
    // com o custo informado, o botão continua (corrigir o custo), mesmo com a OS entregue
    await expect(page.getByRole('button', { name: 'Informar custo' })).toBeVisible();
    await page.screenshot({ path: `${SHOTS}/29-compra-os-custo-informado.png` });
  });
});
