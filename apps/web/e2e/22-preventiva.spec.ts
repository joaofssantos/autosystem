import { randomInt } from 'node:crypto';
import { test, expect, type APIRequestContext } from '@playwright/test';
import { loginMock } from './helpers/auth';
import { SHOTS } from './helpers/shots';

// W1-10 — preventiva por validade (j-20261206-lv).

const API = process.env.E2E_API_URL ?? 'http://localhost:3333';
const headers = { Authorization: 'Bearer dev-token' };

async function enviar<T>(request: APIRequestContext, url: string, data: unknown) {
  const res = await request.post(`${API}${url}`, { headers, data: data as object });
  expect(res.ok(), `${url} → ${res.status()} ${await res.text()}`).toBeTruthy();
  return ((await res.json()) as { data: T }).data;
}

test('cadastrar validade num serviço, entregar a OS, ver a preventiva e agendar', async ({ page, request }) => {
  const sufixo = randomInt(0, 1e8);
  const servico = `Troca de óleo e2e ${sufixo}`;
  const nome = `Preventiva e2e ${sufixo}`;

  // 1) Cadastro do serviço com validade, pela tela.
  await loginMock(page);
  await page.goto('/servicos');
  await page.getByRole('button', { name: 'Novo', exact: true }).click();
  const form = page.getByRole('dialog');
  await form.getByLabel('Nome').fill(servico);
  await form.getByTestId('validade-meses').fill('6');
  await form.getByTestId('validade-km').fill('10000');
  await form.getByRole('button', { name: 'Criar' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByText(servico)).toBeVisible();

  // 2) Entrega de uma OS com o serviço (API: o fluxo da OS não muda).
  const lista = await (await request.get(`${API}/api/v1/servicos`, { headers, params: { page: 1, pageSize: 100, ativo: true } })).json();
  const tipo = (lista.data as Array<{ id: string; nome: string; validadeMeses: number }>).find((s) => s.nome === servico)!;
  expect(tipo.validadeMeses).toBe(6);
  const cliente = await enviar<{ id: string }>(request, '/api/v1/clientes', { tipo: 'PF', nome, whatsapp: '11955554444' });
  const L = () => String.fromCharCode(65 + randomInt(0, 26));
  const placa = `${L()}${L()}${L()}${randomInt(0, 10)}${L()}${randomInt(0, 10)}${randomInt(0, 10)}`;
  const veiculo = await enviar<{ id: string }>(request, '/api/v1/veiculos', { clienteId: cliente.id, placa, marca: 'Fiat', modelo: 'Uno', ano: 2018, km: 42000 });
  const os = await enviar<{ id: string }>(request, '/api/v1/os', { clienteId: cliente.id, veiculoId: veiculo.id, kmEntrada: 42000 });
  await enviar(request, `/api/v1/os/${os.id}/itens`, { tipo: 'MAO_OBRA', tipoServicoId: tipo.id, descricao: servico, quantidade: 1, precoUnitario: 120 });
  for (const [novoStatus, extra] of [['EM_EXECUCAO', {}], ['PRONTA', {}], ['ENTREGUE', { kmSaida: 42100 }]] as const) {
    await enviar(request, `/api/v1/os/${os.id}/status`, { novoStatus, ...extra });
  }

  // 3) Seção somente leitura na OS.
  await page.goto(`/os/${os.id}`);
  await expect(page.getByTestId('os-preventivas')).toContainText(servico);

  // 4) Lista de próximas preventivas e agendar.
  await page.goto('/crm');
  await page.getByTestId('crm-preventivas-link').click();
  await expect(page.getByRole('heading', { name: 'Próximas preventivas' })).toBeVisible();
  const linha = page.getByTestId('preventiva-row').filter({ hasText: nome });
  await expect(linha).toContainText(servico);
  await expect(linha).toContainText('PENDENTE');
  await expect(linha).toContainText('52.100 km');
  await page.screenshot({ path: `${SHOTS}/preventivas-lista.png`, fullPage: true });

  await linha.getByTestId('preventiva-agendar').click();
  await page.getByTestId('preventiva-agendar-confirmar').click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(linha).toContainText('AGENDADA');
  await expect(linha.getByTestId('preventiva-agendar')).toHaveCount(0);
});

test('"Só por km" mostra as preventivas só-km mesmo com período; paginação usa meta.total', async ({ page, request }) => {
  const sufixo = randomInt(0, 1e8);
  const nome = `Só km e2e ${sufixo}`;
  const tipo = await enviar<{ id: string }>(request, '/api/v1/servicos', { nome: `Revisão km ${sufixo}`, categoria: 'OUTROS', validadeKm: 8000 });
  const cliente = await enviar<{ id: string }>(request, '/api/v1/clientes', { tipo: 'PF', nome, whatsapp: '11955553333' });
  const L = () => String.fromCharCode(65 + randomInt(0, 26));
  const placa = `${L()}${L()}${L()}${randomInt(0, 10)}${L()}${randomInt(0, 10)}${randomInt(0, 10)}`;
  const veiculo = await enviar<{ id: string }>(request, '/api/v1/veiculos', { clienteId: cliente.id, placa, marca: 'Fiat', modelo: 'Uno', ano: 2018, km: 1000 });
  const os = await enviar<{ id: string }>(request, '/api/v1/os', { clienteId: cliente.id, veiculoId: veiculo.id, kmEntrada: 1000 });
  await enviar(request, `/api/v1/os/${os.id}/itens`, { tipo: 'MAO_OBRA', tipoServicoId: tipo.id, descricao: 'Revisão', quantidade: 1, precoUnitario: 100 });
  for (const [novoStatus, extra] of [['EM_EXECUCAO', {}], ['PRONTA', {}], ['ENTREGUE', { kmSaida: 1100 }]] as const) {
    await enviar(request, `/api/v1/os/${os.id}/status`, { novoStatus, ...extra });
  }

  await loginMock(page);
  await page.goto('/crm/preventivas');
  const linha = page.getByTestId('preventiva-row').filter({ hasText: nome });
  await expect(linha).toBeVisible(); // sem filtro: aparece (sem data, km 9.100)

  // Período distante: as só-km somem; ligando "Só por km" voltam.
  await page.getByLabel('De').fill('2099-01-01');
  await page.getByLabel('Até').fill('2099-12-31');
  await expect(linha).toHaveCount(0);
  const req = page.waitForRequest((r) => r.url().includes('/api/v1/preventivas?') && r.url().includes('porKm=true'));
  await page.getByTestId('preventivas-filtro-por-km').check();
  await req;
  await expect(linha).toBeVisible();
  await expect(linha).toContainText('9.100 km');
});

test('paginação da lista de preventivas envia page/pageSize e mostra o total do servidor', async ({ page }) => {
  const pedidos: string[] = [];
  await page.route(/\/api\/v1\/preventivas\?/, async (route) => {
    const url = new URL(route.request().url());
    pedidos.push(url.search);
    const pg = Number(url.searchParams.get('page') ?? 1);
    const size = Number(url.searchParams.get('pageSize') ?? 200);
    await route.fulfill({ json: { data: [], meta: { total: 120, page: pg, pageSize: size } } });
  });
  await loginMock(page);
  await page.goto('/crm/preventivas');
  const pag = page.getByTestId('preventivas-paginacao');
  await expect(pag).toContainText('de 120');
  await pag.getByRole('button', { name: /next page|próxima/i }).click();
  await expect.poll(() => pedidos.some((s) => s.includes('page=2') && s.includes('pageSize=50'))).toBe(true);
  await expect(pag).toContainText('51–100 de 120');
});
