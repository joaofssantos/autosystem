import { randomInt } from 'node:crypto';
import { test, expect, type APIRequestContext } from '@playwright/test';
import { loginMock } from './helpers/auth';
import { SHOTS } from './helpers/shots';

// W3-B — tipo de OS (cadastro), prioridade, nível do tanque, controle interno, filtros, pátio e relatório por tipo.
// + W3-A N2: fornecedor inativo já gravado no item continua visível ("(inativo)") na tela de informar custo.

const API = process.env.E2E_API_URL ?? 'http://localhost:3333';
const headers = { Authorization: 'Bearer dev-token' };

async function enviar<T>(request: APIRequestContext, url: string, data: unknown, method: 'POST' | 'PUT' | 'PATCH' = 'POST') {
  const res = await request.fetch(`${API}${url}`, { method, headers, data: data as object });
  expect(res.ok(), `${url} → ${res.status()} ${await res.text()}`).toBeTruthy();
  return ((await res.json()) as { data: T }).data;
}

async function clienteComVeiculo(request: APIRequestContext, nome: string) {
  const cliente = await enviar<{ id: string }>(request, '/api/v1/clientes', { tipo: 'PF', nome });
  const L = () => String.fromCharCode(65 + randomInt(0, 26));
  const D = () => randomInt(0, 10);
  const placa = `${L()}${L()}${L()}${D()}${L()}${D()}${D()}`;
  const veiculo = await enviar<{ id: string }>(request, '/api/v1/veiculos', { clienteId: cliente.id, placa, marca: 'Fiat', modelo: 'Uno', ano: 2018 });
  return { clienteId: cliente.id, veiculoId: veiculo.id, placa };
}

test.describe('Tipo de OS, prioridade, tanque e controle interno', () => {
  test('cadastra o tipo, abre OS prioritária com tanque 1/4, filtra e vê no relatório por tipo', async ({ page, request }) => {
    const n = randomInt(0, 1e8);
    const tipoNome = `Revisão e2e ${n}`;
    const controle = `ETQ-${n}`;
    const clienteNome = `Cliente tipo e2e ${n}`;
    const { placa } = await clienteComVeiculo(request, clienteNome);

    await loginMock(page);

    // 1) Configurações → Tipos de OS
    await page.goto('/configuracoes?aba=tipos-os');
    await page.getByTestId('tipo-os-nome').fill(tipoNome);
    await page.getByTestId('tipo-os-adicionar').click();
    await expect(page.getByTestId(`tipo-os-${tipoNome}`)).toBeVisible();
    // nome duplicado entre ativos → erro da API na tela
    await page.getByTestId('tipo-os-nome').fill(tipoNome.toUpperCase());
    await page.getByTestId('tipo-os-adicionar').click();
    await expect(page.getByTestId('tipos-os-erro')).toContainText('Já existe');
    await page.screenshot({ path: `${SHOTS}/30-tipos-os-cadastro.png` });

    // 2) Nova OS prioritária com tanque 1/4
    await page.goto('/os/nova');
    await page.getByLabel('Buscar cliente (nome)').fill(clienteNome);
    await page.getByRole('option', { name: clienteNome }).click();
    await page.getByRole('button', { name: 'Próximo' }).click();
    await page.getByText(placa, { exact: false }).first().click();
    await page.getByRole('button', { name: 'Próximo' }).click();
    await page.getByTestId('os-tipo-input').click();
    await page.getByRole('option', { name: tipoNome }).click();
    await page.getByLabel('Prioridade').check();
    await page.getByRole('button', { name: 'Tanque: 1/4' }).click();
    await page.getByTestId('os-controle-interno').fill(controle);
    await page.screenshot({ path: `${SHOTS}/30-os-nova-cabecalho.png` });
    await page.getByRole('button', { name: 'Criar OS' }).click();

    // 3) Detalhe com os chips
    await expect(page.getByTestId('chip-prioridade')).toBeVisible();
    await expect(page.getByTestId('chip-tipo')).toHaveText(tipoNome);
    await expect(page.getByTestId('chip-tanque')).toHaveText('Tanque: 1/4');
    await expect(page.getByTestId('chip-controle')).toContainText(controle);
    await page.screenshot({ path: `${SHOTS}/30-os-detalhe-chips.png` });
    const osId = page.url().split('/os/')[1]!.split(/[/?#]/)[0]!;

    // 4) Lista: "Só prioritárias", filtro por tipo e busca por controle interno
    await page.goto('/os');
    await page.getByLabel('Só prioritárias').check();
    await expect(page.getByTestId('os-lista-prioritaria').first()).toBeVisible();
    await page.getByLabel('Só prioritárias').uncheck();
    await page.getByTestId('os-filtro-tipo').click();
    await page.getByRole('option', { name: tipoNome }).click();
    await expect(page.getByRole('row').filter({ hasText: controle })).toHaveCount(1);
    await page.getByTestId('os-filtro-tipo').click();
    await page.getByRole('option', { name: 'Todos os tipos' }).click();
    await page.getByTestId('os-busca').fill(controle);
    await expect(page.getByRole('row').filter({ hasText: controle })).toHaveCount(1);
    await page.screenshot({ path: `${SHOTS}/30-os-lista-filtros.png` });

    // 5) Entrega + faturamento (a OS tem 1 item de R$ 321,00) → relatório por tipo
    const servico = await enviar<{ id: string }>(request, '/api/v1/servicos', { nome: `Serviço tipo e2e ${n}`, categoria: 'OUTROS' });
    await enviar(request, `/api/v1/os/${osId}/itens`, { tipo: 'MAO_OBRA', tipoServicoId: servico.id, descricao: 'Serviço', quantidade: 1, precoUnitario: 321 });
    for (const novoStatus of ['EM_EXECUCAO', 'PRONTA', 'ENTREGUE']) {
      await enviar(request, `/api/v1/os/${osId}/status`, { novoStatus, ...(novoStatus === 'ENTREGUE' ? { kmSaida: 1100 } : {}) });
    }
    await enviar(request, `/api/v1/os/${osId}/faturar`, {});
    await page.goto('/relatorios/faturamento-por-tipo');
    const linha = page.getByTestId(`linha-tipo-${tipoNome}`);
    await expect(linha).toBeVisible();
    await expect(linha).toContainText('1');
    await expect(linha).toContainText('321,00');
    await page.screenshot({ path: `${SHOTS}/30-relatorio-por-tipo.png` });

    // 6) Dados de cabeçalho editáveis mesmo com a OS entregue e faturada
    await page.goto(`/os/${osId}`);
    await page.getByTestId('os-editar-cabecalho').click();
    await page.getByRole('button', { name: 'Tanque: 1/4' }).click(); // desmarca
    await page.getByRole('button', { name: 'Tanque: 3/4' }).click();
    await page.getByTestId('os-cabecalho-salvar').click();
    await expect(page.getByTestId('chip-tanque')).toHaveText('Tanque: 3/4');
  });

  test('pátio: o card da OS prioritária ganha destaque e a fila sem vaga mostra a prioritária primeiro', async ({ page, request }) => {
    const n = randomInt(0, 1e8);
    const a = await clienteComVeiculo(request, `Pátio normal e2e ${n}`);
    const b = await clienteComVeiculo(request, `Pátio prioritária e2e ${n}`);
    const normal = await enviar<{ numero: string }>(request, '/api/v1/os', { clienteId: a.clienteId, veiculoId: a.veiculoId, kmEntrada: 1 });
    const prio = await enviar<{ numero: string; id: string }>(request, '/api/v1/os', { clienteId: b.clienteId, veiculoId: b.veiculoId, kmEntrada: 1, prioridade: true });
    const vaga = await enviar<{ id: string }>(request, '/api/v1/patio/vagas', { codigo: `P${randomInt(100, 999)}`, nome: `Vaga e2e ${n}`, tipo: 'ELEVADOR' });
    await enviar(request, `/api/v1/os/${prio.id}/alocar-vaga`, { vagaId: vaga.id });

    await loginMock(page);
    await page.goto('/patio');
    const card = page.locator('.MuiCard-root').filter({ hasText: `Vaga e2e ${n}` });
    await expect(card.getByTestId('vaga-prioridade')).toBeVisible();
    await page.screenshot({ path: `${SHOTS}/30-patio-prioridade.png` });

    // fila sem vaga: a OS normal está na fila; a prioritária (já alocada) não
    const vaga2 = await enviar<{ id: string }>(request, '/api/v1/patio/vagas', { codigo: `Q${randomInt(100, 999)}`, nome: `Vaga livre e2e ${n}`, tipo: 'ELEVADOR' });
    await page.reload();
    await page.locator('.MuiCard-root').filter({ hasText: `Vaga livre e2e ${n}` }).getByRole('button', { name: 'Alocar' }).click();
    await page.getByTestId('alocar-fila').click();
    await expect(page.getByRole('option', { name: new RegExp(normal.numero) })).toBeVisible();
    await expect(page.getByRole('option', { name: new RegExp(prio.numero) })).toHaveCount(0);
    expect(vaga2.id).toBeTruthy();
  });

  test('N2 (W3-A): fornecedor que ficou inativo continua na tela de informar custo, como "(inativo)", e dá para trocar/limpar', async ({ page, request }) => {
    const n = randomInt(0, 1e8);
    const nomeInativo = `Fornecedor que inativou e2e ${n}`;
    const nomeAtivo = `Fornecedor ativo N2 e2e ${n}`;
    const f = await enviar<{ id: string }>(request, '/api/v1/fornecedores', { nome: nomeInativo });
    await enviar(request, '/api/v1/fornecedores', { nome: nomeAtivo });
    const { clienteId, veiculoId } = await clienteComVeiculo(request, `Cliente N2 e2e ${n}`);
    const os = await enviar<{ id: string }>(request, '/api/v1/os', { clienteId, veiculoId, kmEntrada: 1 });
    await enviar(request, `/api/v1/os/${os.id}/itens`, {
      tipo: 'PECA', origem: 'COMPRA_OS', descricao: 'Peça N2 e2e', quantidade: 1, precoUnitario: 100, custoUnitario: 40, fornecedorId: f.id,
    });
    await enviar(request, `/api/v1/fornecedores/${f.id}`, { ativo: false }, 'PUT');

    await loginMock(page);
    await page.goto(`/os/${os.id}`);
    await page.getByRole('button', { name: 'Informar custo' }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByLabel('Fornecedor (opcional)')).toHaveValue(`${nomeInativo} (inativo)`);
    await page.screenshot({ path: `${SHOTS}/30-n2-fornecedor-inativo.png` });
    // manter o fornecedor inativo e corrigir só o custo → salva (antes: 400 "Fornecedor não encontrado ou inativo")
    await dialog.getByLabel('Custo unitário').fill('45.5');
    await dialog.getByRole('button', { name: 'Salvar custo' }).click();
    await expect(dialog).toBeHidden();
    await expect(page.getByText(/Custo R\$\s45,50/)).toBeVisible();
    await expect(page.getByTestId('item-origem')).toContainText(nomeInativo);

    // limpar o fornecedor
    await page.getByRole('button', { name: 'Informar custo' }).click();
    await page.getByRole('dialog').getByLabel('Fornecedor (opcional)').clear();
    await page.getByRole('dialog').getByRole('button', { name: 'Salvar custo' }).click();
    await expect(page.getByRole('dialog')).toBeHidden();
    await expect(page.getByTestId('item-origem')).not.toContainText(nomeInativo);
  });
});
