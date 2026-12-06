import { randomInt } from 'node:crypto';
import { test, expect, type APIRequestContext } from '@playwright/test';
import { loginMock } from './helpers/auth';
import { SHOTS } from './helpers/shots';

// W1-6 — cobrança de inadimplentes por mensagem (j-20261206-20).

const API = process.env.E2E_API_URL ?? 'http://localhost:3333';
const headers = { Authorization: 'Bearer dev-token' };

async function enviar<T>(request: APIRequestContext, url: string, data: unknown, method: 'post' | 'put' = 'post') {
  const res = await request[method](`${API}${url}`, { headers, data: data as object });
  expect(res.ok(), `${url} → ${res.status()} ${await res.text()}`).toBeTruthy();
  return ((await res.json()) as { data: T }).data;
}

const dia = (d: Date) => d.toISOString().slice(0, 10);

test('cobrar inadimplente pela lista, ver última cobrança, antispam, forçar e histórico no cliente', async ({ page, request }) => {
  const sufixo = randomInt(0, 1e8);
  const nome = `Devedor e2e ${sufixo}`;
  const cliente = await enviar<{ id: string }>(request, '/api/v1/clientes', { tipo: 'PF', nome, whatsapp: '11944443333' });
  const L = () => String.fromCharCode(65 + randomInt(0, 26));
  const placa = `${L()}${L()}${L()}${randomInt(0, 10)}${L()}${randomInt(0, 10)}${randomInt(0, 10)}`;
  const veiculo = await enviar<{ id: string }>(request, '/api/v1/veiculos', { clienteId: cliente.id, placa, marca: 'Fiat', modelo: 'Uno', ano: 2018 });
  const os = await enviar<{ id: string }>(request, '/api/v1/os', { clienteId: cliente.id, veiculoId: veiculo.id, kmEntrada: 1000 });
  const tipo = await enviar<{ id: string }>(request, '/api/v1/servicos', { nome: `Serviço cob ${sufixo}`, categoria: 'OUTROS' });
  await enviar(request, `/api/v1/os/${os.id}/itens`, { tipo: 'MAO_OBRA', tipoServicoId: tipo.id, descricao: 'Serviço', quantidade: 1, precoUnitario: 300 });
  const forma = await enviar<{ id: string }>(request, '/api/v1/financeiro/formas-pagamento', {
    nome: `Crédito cob ${sufixo}`, tipo: 'CREDITO', tarifa: 0, maxParcelas: 12, diasPrimeiroVencimento: 30, intervaloDias: 30, baixaAutomatica: false,
  });
  const efetuadoEm = dia(new Date(Date.now() - 40 * 864e5));
  await enviar(request, `/api/v1/os/${os.id}/pagamentos`, { formaPagamentoId: forma.id, valor: 300, parcelas: 1, efetuadoEm });

  await loginMock(page);
  await page.goto('/crm/inadimplentes');
  const linha = page.getByTestId('inadimplente-row').filter({ hasText: nome });
  await expect(linha).toContainText('300,00');
  await expect(linha.getByTestId('inadimplente-ultima-cobranca')).toHaveText('—');

  await linha.getByTestId('enviar-cobranca').click();
  await expect(page.getByTestId('cobranca-aviso')).toContainText('Cobrança enviada');
  await expect(linha.getByTestId('inadimplente-ultima-cobranca')).toContainText(/Enviada|Entregue/);
  await page.screenshot({ path: `${SHOTS}/cobranca-lista.png`, fullPage: true });

  // Antispam: a segunda no intervalo é recusada; o dono pode forçar.
  await linha.getByTestId('enviar-cobranca').click();
  await expect(page.getByTestId('cobranca-aviso')).toContainText('Cobrança já enviada em');
  await page.getByTestId('cobranca-forcar').click();
  await expect(page.getByTestId('cobranca-aviso')).toContainText('Cobrança enviada');

  // Histórico no detalhe do cliente.
  await page.goto(`/clientes/${cliente.id}`);
  await expect(page.getByTestId('cliente-cobranca-item')).toHaveCount(2);
  await expect(page.getByTestId('cliente-cobrancas')).toContainText('R$ 300,00');
});

test('configuração da cobrança: ligar a automática e trocar o intervalo', async ({ page }) => {
  await loginMock(page);
  await page.goto('/crm/config');
  await expect(page.getByTestId('crm-mensagem-cobranca')).toContainText('{valor}');
  await page.getByTestId('crm-dias-entre-cobrancas').fill('10');
  await page.getByTestId('crm-cobranca-automatica').check();
  await page.getByRole('button', { name: 'Salvar' }).click();
  await page.reload();
  await expect(page.getByTestId('crm-dias-entre-cobrancas')).toHaveValue('10');
  await expect(page.getByTestId('crm-cobranca-automatica')).toBeChecked();
  // Restaura o padrão (a suíte compartilha o tenant).
  await page.getByTestId('crm-dias-entre-cobrancas').fill('7');
  await page.getByTestId('crm-cobranca-automatica').uncheck();
  await page.getByRole('button', { name: 'Salvar' }).click();
  await page.reload();
  await expect(page.getByTestId('crm-cobranca-automatica')).not.toBeChecked();
});

test('cliente sem WhatsApp: botão desabilitado com tooltip; mecânico não vê a coluna de ação', async ({ page, request }) => {
  const sufixo = randomInt(0, 1e8);
  const nome = `Sem zap e2e ${sufixo}`;
  const cliente = await enviar<{ id: string }>(request, '/api/v1/clientes', { tipo: 'PF', nome });
  const L = () => String.fromCharCode(65 + randomInt(0, 26));
  const placa = `${L()}${L()}${L()}${randomInt(0, 10)}${L()}${randomInt(0, 10)}${randomInt(0, 10)}`;
  const veiculo = await enviar<{ id: string }>(request, '/api/v1/veiculos', { clienteId: cliente.id, placa, marca: 'Fiat', modelo: 'Uno', ano: 2018 });
  const os = await enviar<{ id: string }>(request, '/api/v1/os', { clienteId: cliente.id, veiculoId: veiculo.id, kmEntrada: 1000 });
  const tipo = await enviar<{ id: string }>(request, '/api/v1/servicos', { nome: `Serviço semzap ${sufixo}`, categoria: 'OUTROS' });
  await enviar(request, `/api/v1/os/${os.id}/itens`, { tipo: 'MAO_OBRA', tipoServicoId: tipo.id, descricao: 'Serviço', quantidade: 1, precoUnitario: 200 });
  const forma = await enviar<{ id: string }>(request, '/api/v1/financeiro/formas-pagamento', {
    nome: `Crédito semzap ${sufixo}`, tipo: 'CREDITO', tarifa: 0, maxParcelas: 12, diasPrimeiroVencimento: 30, intervaloDias: 30, baixaAutomatica: false,
  });
  await enviar(request, `/api/v1/os/${os.id}/pagamentos`, { formaPagamentoId: forma.id, valor: 200, parcelas: 1, efetuadoEm: dia(new Date(Date.now() - 40 * 864e5)) });

  await loginMock(page);
  await page.goto('/crm/inadimplentes');
  const linha = page.getByTestId('inadimplente-row').filter({ hasText: nome });
  const botao = linha.getByTestId('enviar-cobranca');
  await expect(botao).toBeDisabled();
  await botao.locator('xpath=..').hover();
  await expect(page.getByRole('tooltip')).toContainText('Cliente sem WhatsApp cadastrado');

  await page.evaluate(() => localStorage.setItem('dev-role', 'mechanic'));
  await page.reload();
  await expect(page.getByTestId('inadimplentes-table')).toBeVisible();
  await expect(page.getByTestId('enviar-cobranca')).toHaveCount(0);
  await expect(page.getByRole('columnheader', { name: 'Cobrança', exact: true })).toHaveCount(0);
  await page.evaluate(() => localStorage.removeItem('dev-role'));
});
