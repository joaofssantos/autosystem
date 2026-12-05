import { test, expect, type APIRequestContext, type Page } from '@playwright/test';
import { loginMock } from './helpers/auth';

// Financeiro mínimo — Onda 2 (web). Critérios de aceite da jornada j-20261205-vo:
//  1. OS de R$ 900 → 3× no crédito → 3 títulos na aba da OS e em Contas a receber; baixar o 1º → em aberto R$ 600.
//  2. Cliente com bloqueio e atraso acima do limite → abrir OS mostra a mensagem de bloqueio.
// Os dados de partida (cliente, veículo, OS, itens) são criados pela API; tudo o que é Financeiro é feito pela UI.

const API = process.env.E2E_API_URL ?? 'http://localhost:3333';
const headers = { Authorization: 'Bearer dev-token' };
import { SHOTS } from './helpers/shots';

const brl = (n: number) => n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }).replace(/ /g, ' ');
const norm = (s: string | null) => (s ?? '').replace(/ /g, ' ').trim();

async function post<T>(request: APIRequestContext, url: string, data: unknown): Promise<T> {
  const res = await request.post(`${API}${url}`, { headers, data });
  expect(res.ok(), `${url} → ${res.status()} ${await res.text()}`).toBeTruthy();
  return ((await res.json()) as { data: T }).data;
}

let seq = 0;
function placa() {
  const L = () => String.fromCharCode(65 + Math.floor(Math.random() * 26));
  const D = () => Math.floor(Math.random() * 10);
  return `${L()}${L()}${L()}${D()}${L()}${D()}${D()}`;
}

async function criarOsComTotal(request: APIRequestContext, total: number) {
  const nome = `Cliente Fin ${Date.now()}${seq++}`;
  const cliente = await post<{ id: string }>(request, '/api/v1/clientes', { tipo: 'PF', nome });
  const veiculo = await post<{ id: string }>(request, '/api/v1/veiculos', {
    clienteId: cliente.id,
    placa: placa(),
    marca: 'Fiat',
    modelo: 'Uno',
    ano: 2018,
    km: 1000,
  });
  const os = await post<{ id: string; numero: string }>(request, '/api/v1/os', {
    clienteId: cliente.id,
    veiculoId: veiculo.id,
    kmEntrada: 1000,
  });
  const servicos = await (await request.get(`${API}/api/v1/servicos`, { headers, params: { page: 1, pageSize: 1 } })).json();
  const tipoServicoId = servicos.data[0].id as string;
  await post(request, `/api/v1/os/${os.id}/itens`, {
    tipo: 'MAO_OBRA',
    tipoServicoId,
    descricao: 'Serviço financeiro e2e',
    quantidade: 1,
    precoUnitario: total,
  });
  return { cliente: { id: cliente.id, nome }, veiculo, os };
}

// Viewport alto em vez de fullPage: o layout tem sidebar/topbar fixas, que o fullPage recorta mal.
async function shot(page: Page, nome: string) {
  await page.setViewportSize({ width: 1440, height: 1100 });
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${SHOTS}/${nome}.png` });
}

async function abrirAbaPagamentos(page: Page, osId: string) {
  await page.goto(`/os/${osId}`);
  await page.getByTestId('os-tab-pagamentos').click();
  await expect(page.getByTestId('os-pagamentos-tab')).toBeVisible();
}

async function escolher(page: Page, label: RegExp, option: string | RegExp) {
  await page.getByLabel(label).click();
  await page.getByRole('option', { name: option }).click();
}

test.describe('Financeiro', () => {
  test.beforeEach(async ({ page }) => {
    await loginMock(page);
  });

  test('OS de R$ 900 em 3x no crédito gera 3 títulos; baixar o 1º deixa R$ 600 em aberto', async ({ page, request }) => {
    const { cliente, os } = await criarOsComTotal(request, 900);
    await abrirAbaPagamentos(page, os.id);

    await expect(page.getByTestId('resumo-total')).toHaveText(brl(900));
    await expect(page.getByTestId('resumo-saldo')).toHaveText(brl(900));
    await expect(page.getByTestId('titulo-row')).toHaveCount(0);

    // Lançar 3x no crédito (o valor já vem preenchido com o saldo da OS).
    await page.getByTestId('lancar-pagamento-btn').click();
    await escolher(page, /forma de pagamento/i, /^Cartão de Crédito/);
    await expect(page.getByTestId('pagamento-valor')).toHaveValue('900,00');
    await page.getByTestId('pagamento-parcelas').fill('3');
    await page.getByTestId('pagamento-confirmar').click();

    // 3 títulos de R$ 300, OS faturada, saldo zerado, tudo em aberto.
    await expect(page.getByTestId('lancar-pagamento-dialog')).toBeHidden();
    await expect(page.getByTestId('titulo-row')).toHaveCount(3);
    for (const row of await page.getByTestId('titulo-row').all()) {
      await expect(row).toContainText(brl(300));
    }
    await expect(page.getByTestId('resumo-lancado')).toHaveText(brl(900));
    await expect(page.getByTestId('resumo-saldo')).toHaveText(brl(0));
    await expect(page.getByTestId('resumo-em-aberto')).toHaveText(brl(900));
    await expect(page.getByTestId('os-faturada')).toBeVisible();
    await shot(page, 'financeiro-os-pagamentos');

    // Contas a receber: os mesmos 3 títulos, filtrando pelo cliente.
    await page.goto('/financeiro/contas-receber');
    await page.getByLabel('Cliente', { exact: true }).fill(cliente.nome);
    await page.getByRole('option', { name: cliente.nome }).click();
    await expect(page.getByTestId('titulo-row')).toHaveCount(3);
    await expect(page.getByTestId('titulos-table')).toContainText(cliente.nome);
    await shot(page, 'financeiro-contas-receber');

    // Baixa do 1º título (pela tela de Contas a receber).
    await page.getByTestId('titulo-baixar-btn').first().click();
    await expect(page.getByTestId('baixa-valor')).toHaveValue('300,00');
    await page.getByTestId('baixa-confirmar').click();
    await expect(page.getByTestId('baixar-titulo-dialog')).toBeHidden();

    // Na OS: recebido R$ 300, em aberto R$ 600; 1 título pago, 2 em aberto.
    await abrirAbaPagamentos(page, os.id);
    await expect(page.getByTestId('resumo-recebido')).toHaveText(brl(300));
    await expect(page.getByTestId('resumo-em-aberto')).toHaveText(brl(600));
    await expect(page.getByTestId('titulo-status').filter({ hasText: 'Pago' })).toHaveCount(1);
  });

  test('pagamento acima do saldo mostra a mensagem do servidor e só lança com "confirmar excedente"; estorno devolve o saldo', async ({ page, request }) => {
    const { os } = await criarOsComTotal(request, 100);
    await abrirAbaPagamentos(page, os.id);

    await page.getByTestId('lancar-pagamento-btn').click();
    await escolher(page, /forma de pagamento/i, /^PIX/);
    await page.getByTestId('pagamento-valor').fill('150,00');
    await page.getByTestId('pagamento-confirmar').click();

    const erro = page.getByTestId('lancar-pagamento-erro');
    await expect(erro).toContainText('passa do saldo da OS');
    await expect(erro).toContainText(norm(brl(100)));
    await expect(erro).not.toContainText('confirmarExcedente'); // sem nome de campo da API
    await expect(erro).toContainText('Confirmar excedente e lançar');
    await shot(page, 'financeiro-excedente');

    await page.getByTestId('pagamento-confirmar-excedente').click();
    await expect(page.getByTestId('lancar-pagamento-dialog')).toBeHidden();
    await expect(page.getByTestId('resumo-lancado')).toHaveText(brl(150));

    // Estorno com motivo: saldo volta.
    await page.getByTestId('pagamento-estornar-btn').click();
    await page.getByTestId('estorno-motivo').fill('Lançado por engano');
    await page.getByTestId('estorno-confirmar').click();
    await expect(page.getByTestId('estornar-dialog')).toBeHidden();
    await expect(page.getByTestId('resumo-lancado')).toHaveText(brl(0));
    await expect(page.getByTestId('resumo-saldo')).toHaveText(brl(100));
    await expect(page.getByTestId('pagamento-row')).toContainText('Estornado');
  });

  test('cliente com bloqueio e atraso acima do limite: aparece em Inadimplentes e a nova OS é recusada com a mensagem do servidor', async ({ page, request }) => {
    const { cliente } = await criarOsComTotal(request, 500);
    // O cliente precisa de outra OS com título vencido: criamos uma OS paga a prazo há 120 dias.
    const { os } = await (async () => {
      const veic = await (await request.get(`${API}/api/v1/veiculos`, { headers, params: { clienteId: cliente.id } })).json();
      const o = await post<{ id: string }>(request, '/api/v1/os', { clienteId: cliente.id, veiculoId: veic.data[0].id, kmEntrada: 1000 });
      const servicos = await (await request.get(`${API}/api/v1/servicos`, { headers, params: { page: 1, pageSize: 1 } })).json();
      await post(request, `/api/v1/os/${o.id}/itens`, { tipo: 'MAO_OBRA', tipoServicoId: servicos.data[0].id, descricao: 'Atrasada', quantidade: 1, precoUnitario: 500 });
      return { os: o };
    })();
    const formas = await (await request.get(`${API}/api/v1/financeiro/formas-pagamento`, { headers })).json();
    const boleto = (formas.data as { id: string; nome: string }[]).find((f) => f.nome === 'Boleto')!;
    const d = new Date(Date.now() - 120 * 86400000).toISOString().slice(0, 10);
    await post(request, `/api/v1/os/${os.id}/pagamentos`, { formaPagamentoId: boleto.id, valor: 500, parcelas: 1, efetuadoEm: d });

    // Liga o bloqueio com limite R$ 100 pelo cadastro do cliente.
    await page.goto(`/clientes/${cliente.id}/editar`);
    await expect(page.getByLabel(/^Nome/)).toHaveValue(cliente.nome);
    await page.getByTestId('cliente-financeiro').getByText('Financeiro', { exact: true }).click();
    await page.getByTestId('cliente-bloqueio').check();
    await page.getByTestId('cliente-limite').fill('100');
    await page.getByRole('button', { name: 'Salvar' }).click();
    await page.waitForURL(new RegExp(`/clientes/${cliente.id}$`));
    await expect(page.getByTestId('cliente-bloqueio-chip')).toContainText(norm(brl(100)));

    // Cliente já bloqueado: o acordeão Financeiro abre sozinho ao carregar a edição, sem warning do MUI.
    const avisos: string[] = [];
    page.on('console', (m) => (m.type() === 'warning' || m.type() === 'error') && avisos.push(m.text()));
    await page.goto(`/clientes/${cliente.id}/editar`);
    await expect(page.getByTestId('cliente-bloqueio')).toBeVisible();
    expect(avisos.filter((t) => /uncontrolled|controlled/i.test(t))).toEqual([]);

    // Inadimplentes (CRM): valor em atraso e link para o cliente.
    await page.goto('/crm/inadimplentes');
    const linha = page.getByTestId('inadimplente-row').filter({ hasText: cliente.nome });
    await expect(linha).toContainText(brl(500));
    await expect(linha).toContainText('Bloqueado');
    await expect(linha.getByRole('link', { name: cliente.nome })).toHaveAttribute('href', `/clientes/${cliente.id}`);
    await shot(page, 'financeiro-inadimplentes');

    // Nova OS para esse cliente → 422 com a mensagem do servidor.
    await page.goto('/os/nova');
    await page.getByLabel('Buscar cliente (nome)').fill(cliente.nome);
    await page.getByRole('option', { name: cliente.nome }).click();
    await page.getByRole('button', { name: 'Próximo' }).click();
    await page.locator('.MuiCardActionArea-root').first().click();
    await page.getByRole('button', { name: 'Próximo' }).click();
    const errosPagina: Error[] = [];
    page.on('pageerror', (e) => errosPagina.push(e));
    await page.getByRole('button', { name: 'Criar OS' }).click();
    await expect(page.getByTestId('os-criar-erro')).toContainText('inadimplente');
    await expect(page.getByTestId('os-criar-erro')).toContainText(brl(500));
    expect(errosPagina).toEqual([]); // o 422 é tratado, sem erro não tratado na página
    await shot(page, 'financeiro-os-bloqueada');
  });

  test('Configurações → Financeiro: cria forma de pagamento e conta', async ({ page }) => {
    const sufixo = Date.now();
    await page.goto('/configuracoes');
    await page.getByTestId('tab-financeiro').click();
    await expect(page.getByTestId('forma-row').filter({ hasText: 'Cartão de Crédito' })).toBeVisible();
    await expect(page.getByTestId('conta-row').filter({ hasText: 'Caixa' })).toBeVisible();

    await page.getByTestId('forma-nova').click();
    await page.getByTestId('forma-nome').fill(`Cartão e2e ${sufixo}`);
    await escolher(page, /^Tipo/, 'Crédito');
    await page.getByLabel('Máx. parcelas').fill('6');
    await page.getByLabel('Tarifa (%)').fill('3,5');
    await page.getByTestId('forma-salvar').click();
    const forma = page.getByTestId('forma-row').filter({ hasText: `Cartão e2e ${sufixo}` });
    await expect(forma).toContainText('3,5%');
    await expect(forma).toContainText('até 6x');

    await page.getByTestId('conta-nova').click();
    await page.getByTestId('conta-nome').fill(`Banco e2e ${sufixo}`);
    await escolher(page, /^Tipo/, 'Banco');
    await page.getByLabel('Saldo inicial (R$)').fill('1500,50');
    await page.getByTestId('conta-salvar').click();
    await expect(page.getByTestId('conta-row').filter({ hasText: `Banco e2e ${sufixo}` })).toContainText(brl(1500.5));
    await expect(page.getByTestId('conta-dialog')).toBeHidden();
    await shot(page, 'financeiro-configuracoes');

    // Baixa automática com mais de 1 parcela é recusada já no formulário.
    await page.getByTestId('forma-nova').click();
    await page.getByTestId('forma-nome').fill('Inválida');
    await page.getByLabel('Máx. parcelas').fill('3');
    await page.getByRole('checkbox', { name: /baixa automática/i }).check();
    await expect(page.getByTestId('forma-salvar')).toBeDisabled();
  });

  test('sem permissão financeira a UI esconde Pagamentos, Contas a receber e Financeiro nas configurações', async ({ page, request }) => {
    const { os } = await criarOsComTotal(request, 100);
    await page.evaluate(() => localStorage.setItem('dev-role', 'mechanic'));
    await page.goto(`/os/${os.id}`);
    await expect(page.getByRole('button', { name: /adicionar item/i })).toBeVisible();
    await expect(page.getByTestId('os-tab-pagamentos')).toHaveCount(0);
    await expect(page.getByTestId('sidebar').getByText('Contas a receber')).toHaveCount(0);
    await page.goto('/configuracoes');
    await expect(page.getByTestId('tab-financeiro')).toHaveCount(0);
    await page.evaluate(() => localStorage.removeItem('dev-role'));
  });
});
