import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { PrismaClient } from '@prisma/client';

import '../lib/env.js';
import { ChecklistService } from '../modules/checklist/checklist.service.js';
import { ClienteService } from '../modules/clientes/clientes.service.js';
import { DashboardService } from '../modules/dashboard/dashboard.service.js';
import { EstoqueService } from '../modules/estoque/estoque.service.js';
import { FornecedorService } from '../modules/fornecedores/fornecedores.service.js';
import { FuncionarioService } from '../modules/funcionarios/funcionarios.service.js';
import { OsService } from '../modules/os/os.service.js';
import { PatioService } from '../modules/patio/patio.service.js';
import { RelatoriosService } from '../modules/relatorios/relatorios.service.js';
import { VeiculoService } from '../modules/veiculos/veiculos.service.js';
import { estoqueAlertaQueue, processarEstoqueAlertas } from '../jobs/estoque-alerta.job.js';
import { redis } from '../lib/redis.js';

const prisma = new PrismaClient();
const runId = `j8t-${Date.now().toString(36)}`;
const userId = `integration-${runId}`;
const startedAt = new Date();

const clienteService = new ClienteService(prisma);
const veiculoService = new VeiculoService(prisma);
const funcionarioService = new FuncionarioService(prisma);
const estoqueService = new EstoqueService(prisma);
const osService = new OsService(prisma);
const checklistService = new ChecklistService(prisma);
const dashboardService = new DashboardService(prisma);
const relatoriosService = new RelatoriosService(prisma);
const fornecedorService = new FornecedorService(prisma);
const patioService = new PatioService(prisma);

after(async () => {
  const [ordens, templates, pedidos, produtos, funcionarios, clientes, vagas, usuarios] = await Promise.all([
    prisma.ordemServico.findMany({ where: { createdBy: userId }, select: { id: true } }),
    prisma.checklistTemplate.findMany({ where: { nome: { contains: runId } }, select: { id: true } }),
    prisma.pedidoCompra.findMany({ where: { createdBy: userId }, select: { id: true } }),
    prisma.produto.findMany({ where: { createdBy: userId }, select: { id: true } }),
    prisma.funcionario.findMany({ where: { createdBy: userId }, select: { id: true } }),
    prisma.cliente.findMany({ where: { createdBy: userId }, select: { id: true } }),
    prisma.vaga.findMany({ where: { createdBy: userId }, select: { id: true } }),
    prisma.usuario.findMany({ where: { email: { contains: runId } }, select: { id: true } }),
  ]);

  const ordemIds = ordens.map((o) => o.id);
  const templateIds = templates.map((t) => t.id);
  const pedidoIds = pedidos.map((p) => p.id);
  const produtoIds = produtos.map((p) => p.id);
  const funcionarioIds = funcionarios.map((f) => f.id);
  const clienteIds = clientes.map((c) => c.id);
  const vagaIds = vagas.map((v) => v.id);
  const usuarioIds = usuarios.map((u) => u.id);

  await prisma.notificacao.deleteMany({
    where: { OR: [{ usuarioId: { in: usuarioIds } }, { tipo: 'ESTOQUE_CRITICO', createdAt: { gte: startedAt } }] },
  });
  await prisma.comissao.deleteMany({ where: { OR: [{ ordemServicoId: { in: ordemIds } }, { funcionarioId: { in: funcionarioIds } }] } });
  await prisma.movimentacaoEstoque.deleteMany({
    where: { OR: [{ userId }, { osId: { in: ordemIds } }, { pedidoId: { in: pedidoIds } }, { produtoId: { in: produtoIds } }] },
  });
  await prisma.checklistResposta.deleteMany({ where: { checklist: { ordemServicoId: { in: ordemIds } } } });
  await prisma.checklist.deleteMany({ where: { OR: [{ ordemServicoId: { in: ordemIds } }, { templateId: { in: templateIds } }] } });
  await prisma.checklistTemplateItem.deleteMany({ where: { templateId: { in: templateIds } } });
  await prisma.checklistTemplate.deleteMany({ where: { id: { in: templateIds } } });
  await prisma.alocacao.deleteMany({ where: { OR: [{ ordemServicoId: { in: ordemIds } }, { vagaId: { in: vagaIds } }] } });
  await prisma.osItem.deleteMany({ where: { ordemServicoId: { in: ordemIds } } });
  await prisma.tipoServico.deleteMany({ where: { nome: { startsWith: 'Servico atendimento j8t-' } } });
  await prisma.osGrupo.deleteMany({ where: { ordemServicoId: { in: ordemIds } } });
  await prisma.ordemServico.deleteMany({ where: { id: { in: ordemIds } } });
  await prisma.pedidoCompraItem.deleteMany({ where: { pedidoId: { in: pedidoIds } } });
  await prisma.pedidoCompra.deleteMany({ where: { id: { in: pedidoIds } } });
  await prisma.produtoFornecedor.deleteMany({
    where: { OR: [{ produtoId: { in: produtoIds } }, { fornecedor: { createdBy: userId } }] },
  });
  await prisma.produto.deleteMany({ where: { id: { in: produtoIds } } });
  await prisma.usuario.deleteMany({ where: { id: { in: usuarioIds } } });
  await prisma.funcionario.deleteMany({ where: { id: { in: funcionarioIds } } });
  await prisma.veiculo.deleteMany({ where: { clienteId: { in: clienteIds } } });
  await prisma.cliente.deleteMany({ where: { id: { in: clienteIds } } });
  await prisma.fornecedor.deleteMany({ where: { createdBy: userId } });
  await prisma.vaga.deleteMany({ where: { id: { in: vagaIds } } });
  await estoqueAlertaQueue.close();
  redis.disconnect();
  await prisma.$disconnect();
});

function dayRange() {
  const de = new Date();
  de.setUTCHours(0, 0, 0, 0);
  const ate = new Date();
  ate.setUTCHours(23, 59, 59, 999);
  return { de: de.toISOString(), ate: ate.toISOString() };
}

async function criarClienteVeiculo(prefix: string) {
  const cliente = await clienteService.criar(
    {
      tipo: 'PF',
      nome: `Cliente ${prefix} ${runId}`,
      documento: `${prefix}${runId}`,
      email: `${prefix}.${runId}@example.test`,
      telefone: '11999990000',
    },
    userId,
  );

  const placaSuffix = prefix.toUpperCase().padEnd(3, 'X').slice(0, 3);
  const veiculo = await veiculoService.criar(
    {
      clienteId: cliente.data.id,
      placa: `${placaSuffix}${runId.slice(-4).toUpperCase().replace(/[^A-Z0-9]/g, '0')}`,
      marca: 'Ford',
      modelo: 'Focus',
      ano: 2016,
      cor: 'Prata',
      km: 42000,
    },
    userId,
  );

  return { cliente: cliente.data, veiculo: veiculo.data };
}

test('atendimento completo encadeia cadastro, OS, checklist, estoque, comissão e relatórios', async () => {
  const { cliente, veiculo } = await criarClienteVeiculo('atd');

  const funcionario = await funcionarioService.criar(
    {
      nome: `Mecanico atendimento ${runId}`,
      email: `mecanico.atendimento.${runId}@example.test`,
      especialidades: ['freios'],
      tipoComissao: 'PERCENTUAL',
      percentualComissao: 0.1,
      ativo: true,
    },
    userId,
  );

  await prisma.usuario.create({
    data: {
      clerkId: `clerk-atd-${runId}`,
      nome: `Gestor atendimento ${runId}`,
      email: `gestor.atendimento.${runId}@example.test`,
      role: 'OWNER',
      ativo: true,
    },
  });

  const produto = await estoqueService.criarProduto(
    {
      codigo: `ATD-${runId}`,
      nome: `Pastilha atendimento ${runId}`,
      categoria: 'PECA',
      unidade: 'UN',
      precoCompra: 80,
      precoVenda: 150,
      estoqueMinimo: 2,
    },
    userId,
  );

  await estoqueService.registrarMovimentacao(
    { produtoId: produto.data.id, tipo: 'ENTRADA', quantidade: 5, custo: 80, motivo: `Carga atendimento ${runId}` },
    userId,
  );

  const tipoServico = await prisma.tipoServico.create({
    data: {
      nome: `Servico atendimento ${runId}`,
      categoria: 'FREIOS',
      descricao: 'Servico criado pelo teste de jornada',
    },
  });

  const os = await osService.criar(
    {
      clienteId: cliente.id,
      veiculoId: veiculo.id,
      kmEntrada: 42100,
      descricaoCliente: `Ruido ao frear ${runId}`,
    },
    userId,
  );

  const grupo = await osService.adicionarGrupo(os.data.id, { nome: 'Freios', ordem: 1 }, userId);

  await osService.adicionarItem(
    os.data.id,
    {
      grupoId: grupo.data.id,
      tipo: 'PECA',
      produtoId: produto.data.id,
      descricao: 'Pastilha dianteira',
      quantidade: 2,
      precoUnitario: 999,
      desconto: 0,
      fornecidoPeloCliente: false,
    },
    userId,
  );
  await osService.adicionarItem(
    os.data.id,
    {
      grupoId: grupo.data.id,
      tipo: 'MAO_OBRA',
      tipoServicoId: tipoServico.id,
      funcionarioId: funcionario.data.id,
      descricao: 'Troca de pastilhas',
      quantidade: 1,
      precoUnitario: 200,
      desconto: 0,
      fornecidoPeloCliente: false,
    },
    userId,
  );

  const template = await checklistService.criarTemplate(
    {
      nome: `Entrada Atendimento ${runId}`,
      tipo: 'ENTRADA',
      itens: [{ categoria: 'Freios', descricao: 'Condição visual', tipo: 'SEMAFORO', obrigatorio: true, ordem: 1 }],
    },
    userId,
  );
  const checklist = await checklistService.iniciarChecklist(os.data.id, { templateId: template.data.id, tipo: 'ENTRADA' }, userId);
  await checklistService.salvarRespostas(checklist.data.id, {
    respostas: [{ categoria: 'Freios', itemDescricao: 'Condição visual', status: 'ATENCAO', observacao: `Resposta ${runId}`, fotos: [] }],
  });
  await checklistService.concluirChecklist(checklist.data.id, userId);

  await osService.transitarStatus(os.data.id, { novoStatus: 'APROVADA' }, userId);
  await osService.transitarStatus(os.data.id, { novoStatus: 'EM_EXECUCAO' }, userId);
  await osService.transitarStatus(os.data.id, { novoStatus: 'PRONTA' }, userId);
  await osService.transitarStatus(os.data.id, { novoStatus: 'ENTREGUE', kmSaida: 42120 }, userId);

  const finalOs = await prisma.ordemServico.findUniqueOrThrow({
    where: { id: os.data.id },
    include: { itens: true, checklist: { include: { respostas: true } }, comissoes: true },
  });
  assert.equal(finalOs.status, 'ENTREGUE');
  assert.equal(finalOs.totalPecas.toNumber(), 300);
  assert.equal(finalOs.totalMaoObra.toNumber(), 200);
  assert.equal(finalOs.total.toNumber(), 500);
  assert.equal(finalOs.checklist?.respostas.length, 1);
  assert.equal(finalOs.comissoes.length, 1);
  assert.equal(finalOs.comissoes[0]?.valorCalculado.toNumber(), 20);

  const produtoFinal = await prisma.produto.findUniqueOrThrow({ where: { id: produto.data.id } });
  assert.equal(produtoFinal.estoque.toNumber(), 3);
  const saida = await prisma.movimentacaoEstoque.findFirstOrThrow({ where: { produtoId: produto.data.id, osId: os.data.id, tipo: 'SAIDA' } });
  assert.equal(saida.quantidade.toNumber(), 2);

  const range = dayRange();
  const financeiro = await relatoriosService.financeiro(range);
  assert.ok(financeiro.data.faturamentoTotal >= 500);
  assert.ok(financeiro.data.osConcluidas >= 1);

  const produtividade = await relatoriosService.produtividade({ ...range, funcionarioId: funcionario.data.id });
  assert.equal(produtividade.data[0]?.totalOs, 1);
  assert.equal(produtividade.data[0]?.receitaMaoObra, 200);

  const dashboard = await dashboardService.gerencial({ tenantSchema: 'public', query: { periodo: 'personalizado', ...range } });
  assert.equal(typeof dashboard, 'object');
  assert.ok(JSON.stringify(dashboard).includes('500'));
});

test('estoque e compras recebe pedido e job gera notificações de estoque crítico', async () => {
  const owner = await prisma.usuario.create({
    data: {
      clerkId: `clerk-compra-${runId}`,
      nome: `Owner compra ${runId}`,
      email: `owner.compra.${runId}@example.test`,
      role: 'OWNER',
      ativo: true,
    },
  });

  const fornecedor = await fornecedorService.criar(
    {
      nome: `Fornecedor ${runId}`,
      documento: `doc-${runId}`,
      email: `fornecedor.${runId}@example.test`,
      telefone: '1133334444',
      contato: 'Compras',
      ativo: true,
    },
    userId,
  );

  const produto = await estoqueService.criarProduto(
    {
      codigo: `CMP-${runId}`,
      nome: `Filtro compra ${runId}`,
      categoria: 'FILTRO',
      unidade: 'UN',
      precoCompra: 25,
      precoVenda: 60,
      estoqueMinimo: 10,
    },
    userId,
  );

  const pedido = await estoqueService.criarPedido(
    {
      fornecedorId: fornecedor.data.id,
      observacoes: `Pedido ${runId}`,
      itens: [{ produtoId: produto.data.id, quantidade: 4, precoUnitario: 25 }],
    },
    userId,
  );

  await estoqueService.enviarPedido(pedido.data.id, userId);
  await estoqueService.receberPedido(pedido.data.id, userId);

  const produtoRecebido = await prisma.produto.findUniqueOrThrow({ where: { id: produto.data.id } });
  assert.equal(produtoRecebido.estoque.toNumber(), 4);
  const entrada = await prisma.movimentacaoEstoque.findFirstOrThrow({
    where: { produtoId: produto.data.id, pedidoId: pedido.data.id, tipo: 'ENTRADA' },
  });
  assert.equal(entrada.quantidade.toNumber(), 4);

  await processarEstoqueAlertas(prisma, 'public');

  const notificacao = await prisma.notificacao.findFirst({
    where: { usuarioId: owner.id, tipo: 'ESTOQUE_CRITICO', mensagem: { contains: produto.data.nome } },
  });
  assert.ok(notificacao, 'job deve enviar notificação para owner quando produto está abaixo do mínimo');
});

test('pátio aloca vaga para OS e libera automaticamente na entrega', async () => {
  const { cliente, veiculo } = await criarClienteVeiculo('pat');

  const vaga = await patioService.criarVaga(
    {
      codigo: `PAT-${runId}`,
      nome: `Baia ${runId}`,
      tipo: 'BAIA_INTERNA',
      capacidade: 1,
      observacoes: 'Criada pela jornada de pátio',
    },
    userId,
  );

  const os = await osService.criar(
    {
      clienteId: cliente.id,
      veiculoId: veiculo.id,
      kmEntrada: 12000,
      descricaoCliente: `Alocacao patio ${runId}`,
      vagaId: vaga.data.id,
    },
    userId,
  );

  const alocacaoAtiva = await prisma.alocacao.findFirstOrThrow({ where: { ordemServicoId: os.data.id, vagaId: vaga.data.id, ativa: true } });
  assert.equal(alocacaoAtiva.ativa, true);

  const statusOcupado = await patioService.statusPatio();
  assert.equal(statusOcupado.data.find((v) => v.id === vaga.data.id)?.status, 'OCUPADA');

  await osService.transitarStatus(os.data.id, { novoStatus: 'APROVADA' }, userId);
  await osService.transitarStatus(os.data.id, { novoStatus: 'EM_EXECUCAO' }, userId);
  await osService.transitarStatus(os.data.id, { novoStatus: 'PRONTA' }, userId);
  await osService.transitarStatus(os.data.id, { novoStatus: 'ENTREGUE', kmSaida: 12040 }, userId);

  const alocacaoEncerrada = await prisma.alocacao.findUniqueOrThrow({ where: { id: alocacaoAtiva.id } });
  assert.equal(alocacaoEncerrada.ativa, false);
  assert.ok(alocacaoEncerrada.fim);

  const statusLiberado = await patioService.statusPatio();
  assert.equal(statusLiberado.data.find((v) => v.id === vaga.data.id)?.status, 'LIVRE');
  assert.equal(await prisma.alocacao.count({ where: { vagaId: vaga.data.id, ativa: true } }), 0);
});
