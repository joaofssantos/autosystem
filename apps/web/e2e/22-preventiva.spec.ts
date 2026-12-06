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
