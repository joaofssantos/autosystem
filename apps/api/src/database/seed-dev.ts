import { Prisma } from '@prisma/client';
import { getPrismaClient } from '../lib/prisma-tenant.js';
import { seedFinanceiroPadrao } from '../modules/financeiro/financeiro.seed.js';

// INFRA-007 — Seed de Dados de Desenvolvimento
//
// Diferente de `seed.ts` (defaults de tenant: tipos de serviço, template de checklist),
// este script cria ENTIDADES DE NEGÓCIO para que a UI e os testes E2E (Playwright) tenham
// dados reais para listar/filtrar/abrir. É idempotente: todos os registros usam ids fixos
// (UUID determinístico) e `upsert`, então rodar múltiplas vezes não duplica nada.
//
// Uso: `npm run db:seed:dev -w apps/api` (ou `tsx src/database/seed-dev.ts`).

function id(suffix: string): string {
  // UUIDs determinísticos e legíveis para dado de seed (não usados em produção).
  return `00000000-0000-4000-8000-${suffix.padStart(12, '0')}`;
}

const CLIENTE_ANA = { id: id('100000000001'), tipo: 'PF' as const, nome: 'Ana Paula Ferreira', documento: '111.111.111-11', telefone: '34999990001', email: 'ana.ferreira@exemplo.com' };
const CLIENTE_CARLOS = { id: id('100000000002'), tipo: 'PF' as const, nome: 'Carlos Eduardo Souza', documento: '222.222.222-22', telefone: '34999990002', email: 'carlos.souza@exemplo.com' };
const CLIENTE_BEATRIZ = { id: id('100000000003'), tipo: 'PF' as const, nome: 'Beatriz Lima Santos', documento: '333.333.333-33', telefone: '34999990003', email: 'beatriz.lima@exemplo.com' };
const CLIENTE_VALE_VERDE = { id: id('100000000004'), tipo: 'PJ' as const, nome: 'Transportes Vale Verde Ltda', documento: '11.111.111/0001-11', telefone: '3433330001', email: 'contato@valeverde.exemplo.com' };
const CLIENTE_RIO_CLARO = { id: id('100000000005'), tipo: 'PJ' as const, nome: 'Distribuidora Rio Claro ME', documento: '22.222.222/0001-22', telefone: '3433330002', email: 'contato@rioclaro.exemplo.com' };

const FORNECEDORES = [
  { id: id('700000000001'), nome: 'Auto Peças Triângulo Ltda', documento: '33.333.333/0001-33', email: 'vendas@trianguloautopecas.exemplo.com', telefone: '3433330003', contato: 'Marcos' },
  { id: id('700000000002'), nome: 'Lubrificantes Cerrado ME', documento: '44.444.444/0001-44', email: 'comercial@cerradolub.exemplo.com', telefone: '3433330004', contato: 'Helena' },
];

const CLIENTES = [CLIENTE_ANA, CLIENTE_CARLOS, CLIENTE_BEATRIZ, CLIENTE_VALE_VERDE, CLIENTE_RIO_CLARO];

const VEICULO_UNO = { id: id('200000000001'), clienteId: CLIENTE_ANA.id, placa: 'DEV0A01', marca: 'Fiat', modelo: 'Uno', ano: 2018, cor: 'Branco', km: 45000 };
const VEICULO_GOL = { id: id('200000000002'), clienteId: CLIENTE_CARLOS.id, placa: 'DEV0B02', marca: 'Volkswagen', modelo: 'Gol', ano: 2020, cor: 'Prata', km: 22000 };
const VEICULO_S10 = { id: id('200000000003'), clienteId: CLIENTE_VALE_VERDE.id, placa: 'DEV0C03', marca: 'Chevrolet', modelo: 'S10', ano: 2019, cor: 'Preto', km: 78000 };

const VEICULOS = [VEICULO_UNO, VEICULO_GOL, VEICULO_S10];

const FUNCIONARIO_MECANICO = {
  id: id('300000000001'),
  nome: 'João Mecânico',
  documento: '444.444.444-44',
  email: 'joao.mecanico@exemplo.com',
  especialidades: ['Motor', 'Freios', 'Suspensão'],
  tipoComissao: 'PERCENTUAL' as const,
  percentualComissao: new Prisma.Decimal(0.1),
};
const FUNCIONARIO_RECEPCAO = {
  id: id('300000000002'),
  nome: 'Mariana Recepção',
  documento: '555.555.555-55',
  email: 'mariana.recepcao@exemplo.com',
  especialidades: [] as string[],
  tipoComissao: 'VALOR_FIXO' as const,
  valorComissao: new Prisma.Decimal(0),
};

const FUNCIONARIOS = [FUNCIONARIO_MECANICO, FUNCIONARIO_RECEPCAO];

// 10 produtos — os 2 últimos ficam abaixo do estoqueMinimo de propósito (para testar alertas).
const PRODUTOS = [
  { id: id('400000000001'), codigo: 'DEV-P001', nome: 'Óleo Motor 5W30 (1L)', categoria: 'FLUIDO' as const, precoCompra: 18, precoVenda: 32, estoque: 40, estoqueMinimo: 10 },
  { id: id('400000000002'), codigo: 'DEV-P002', nome: 'Filtro de Óleo', categoria: 'FILTRO' as const, precoCompra: 12, precoVenda: 25, estoque: 30, estoqueMinimo: 8 },
  { id: id('400000000003'), codigo: 'DEV-P003', nome: 'Filtro de Ar', categoria: 'FILTRO' as const, precoCompra: 15, precoVenda: 28, estoque: 25, estoqueMinimo: 6 },
  { id: id('400000000004'), codigo: 'DEV-P004', nome: 'Pastilha de Freio Dianteira', categoria: 'PECA' as const, precoCompra: 60, precoVenda: 120, estoque: 18, estoqueMinimo: 4 },
  { id: id('400000000005'), codigo: 'DEV-P005', nome: 'Pastilha de Freio Traseira', categoria: 'PECA' as const, precoCompra: 55, precoVenda: 110, estoque: 16, estoqueMinimo: 4 },
  { id: id('400000000006'), codigo: 'DEV-P006', nome: 'Disco de Freio', categoria: 'PECA' as const, precoCompra: 90, precoVenda: 180, estoque: 12, estoqueMinimo: 3 },
  { id: id('400000000007'), codigo: 'DEV-P007', nome: 'Amortecedor Dianteiro', categoria: 'PECA' as const, precoCompra: 150, precoVenda: 280, estoque: 8, estoqueMinimo: 2 },
  { id: id('400000000008'), codigo: 'DEV-P008', nome: 'Correia Dentada', categoria: 'PECA' as const, precoCompra: 70, precoVenda: 140, estoque: 10, estoqueMinimo: 3 },
  // Abaixo do mínimo (para alerta):
  { id: id('400000000009'), codigo: 'DEV-P009', nome: 'Vela de Ignição', categoria: 'PECA' as const, precoCompra: 20, precoVenda: 40, estoque: 2, estoqueMinimo: 8 },
  { id: id('400000000010'), codigo: 'DEV-P010', nome: 'Fluido de Freio DOT4', categoria: 'FLUIDO' as const, precoCompra: 14, precoVenda: 30, estoque: 1, estoqueMinimo: 5 },
];

const VAGA_ELEVADOR = { id: id('500000000001'), codigo: 'V01', nome: 'Elevador 1', tipo: 'ELEVADOR' as const };
const VAGA_BAIA = { id: id('500000000002'), codigo: 'V02', nome: 'Baia Interna 1', tipo: 'BAIA_INTERNA' as const };
const VAGA_ESTACIONAMENTO = { id: id('500000000003'), codigo: 'V03', nome: 'Estacionamento 1', tipo: 'ESTACIONAMENTO' as const };

const VAGAS = [VAGA_ELEVADOR, VAGA_BAIA, VAGA_ESTACIONAMENTO];

const OS_ABERTA = { id: id('600000000001'), numero: 'OS-DEV001', clienteId: CLIENTE_ANA.id, veiculoId: VEICULO_UNO.id };
const OS_EM_EXECUCAO = { id: id('600000000002'), numero: 'OS-DEV002', clienteId: CLIENTE_CARLOS.id, veiculoId: VEICULO_GOL.id };
const OS_ENTREGUE = { id: id('600000000003'), numero: 'OS-DEV003', clienteId: CLIENTE_VALE_VERDE.id, veiculoId: VEICULO_S10.id };

async function seedDev() {
  const schema = process.env.DATABASE_SCHEMA ?? process.env.DEV_TENANT_SCHEMA ?? 'oficina_dev';
  const prisma = getPrismaClient(schema);

  console.log(`[seed-dev] schema=${schema}`);

  // --- Clientes (5 — mix PF/PJ) ---
  for (const c of CLIENTES) {
    await prisma.cliente.upsert({
      where: { id: c.id },
      update: { nome: c.nome, tipo: c.tipo, documento: c.documento, telefone: c.telefone, email: c.email, deletedAt: null },
      create: { ...c, createdBy: 'seed-dev' },
    });
  }
  console.log(`[seed-dev] clientes: ${CLIENTES.length}`);

  // --- Fornecedores (2) ---
  for (const f of FORNECEDORES) {
    await prisma.fornecedor.upsert({
      where: { id: f.id },
      update: { nome: f.nome, documento: f.documento, email: f.email, telefone: f.telefone, contato: f.contato, ativo: true, deletedAt: null },
      create: { ...f, createdBy: 'seed-dev' },
    });
  }
  console.log(`[seed-dev] fornecedores: ${FORNECEDORES.length}`);

  // --- Veículos (3 — vinculados a clientes diferentes) ---
  for (const v of VEICULOS) {
    await prisma.veiculo.upsert({
      where: { id: v.id },
      update: { clienteId: v.clienteId, placa: v.placa, marca: v.marca, modelo: v.modelo, ano: v.ano, cor: v.cor, km: v.km, deletedAt: null },
      create: { ...v, createdBy: 'seed-dev' },
    });
  }
  console.log(`[seed-dev] veiculos: ${VEICULOS.length}`);

  // --- Funcionários (2 — um mecânico, um recepcionista) ---
  for (const f of FUNCIONARIOS) {
    await prisma.funcionario.upsert({
      where: { id: f.id },
      update: {
        nome: f.nome,
        documento: f.documento,
        email: f.email,
        especialidades: f.especialidades,
        tipoComissao: f.tipoComissao,
        percentualComissao: 'percentualComissao' in f ? f.percentualComissao : null,
        valorComissao: 'valorComissao' in f ? f.valorComissao : null,
        deletedAt: null,
      },
      create: { ...f, createdBy: 'seed-dev' },
    });
  }
  console.log(`[seed-dev] funcionarios: ${FUNCIONARIOS.length}`);

  // --- Produtos (10 — 2 abaixo do estoqueMinimo) + movimentação de ENTRADA inicial ---
  // Segue o fluxo documentado no MOD-03 (BUG-005): o produto nasce com estoque=0 e o
  // estoque real é aplicado via MovimentacaoEstoque, nunca escrito direto no create.
  for (const p of PRODUTOS) {
    const { estoque, ...produtoData } = p;
    await prisma.produto.upsert({
      where: { id: p.id },
      update: {
        codigo: produtoData.codigo,
        nome: produtoData.nome,
        categoria: produtoData.categoria,
        precoCompra: produtoData.precoCompra,
        precoVenda: produtoData.precoVenda,
        estoqueMinimo: produtoData.estoqueMinimo,
        deletedAt: null,
        ativo: true,
      },
      create: { ...produtoData, estoque: 0, createdBy: 'seed-dev', ativo: true },
    });

    const jaTemMovimentacao = await prisma.movimentacaoEstoque.findFirst({
      where: { produtoId: p.id, motivo: 'Seed de desenvolvimento' },
    });
    if (!jaTemMovimentacao && estoque > 0) {
      await prisma.movimentacaoEstoque.create({
        data: {
          produtoId: p.id,
          tipo: 'ENTRADA',
          quantidade: estoque,
          motivo: 'Seed de desenvolvimento',
          userId: 'seed-dev',
        },
      });
      await prisma.produto.update({ where: { id: p.id }, data: { estoque } });
    }
  }
  console.log(`[seed-dev] produtos: ${PRODUTOS.length} (2 abaixo do estoqueMinimo)`);

  // --- Vagas de pátio (1 ocupada, 2 livres) ---
  for (const v of VAGAS) {
    await prisma.vaga.upsert({
      where: { id: v.id },
      update: { codigo: v.codigo, nome: v.nome, tipo: v.tipo, deletedAt: null },
      create: { ...v, status: 'LIVRE', createdBy: 'seed-dev' },
    });
  }
  console.log(`[seed-dev] vagas: ${VAGAS.length}`);

  // --- Sequência de numeração de OS (necessária para criação de novas OS via API) ---
  await prisma.sequencia.upsert({
    where: { chave: 'os_numero' },
    update: {},
    create: { chave: 'os_numero', valor: 0 },
  });

  // --- OS (3 — ABERTA, EM_EXECUCAO, ENTREGUE) ---
  await prisma.ordemServico.upsert({
    where: { id: OS_ABERTA.id },
    update: { status: 'ABERTA', deletedAt: null },
    create: {
      ...OS_ABERTA,
      kmEntrada: 45000,
      status: 'ABERTA',
      descricaoCliente: 'Cliente relata barulho no motor ao acelerar.',
      createdBy: 'seed-dev',
    },
  });

  await prisma.ordemServico.upsert({
    where: { id: OS_EM_EXECUCAO.id },
    update: { status: 'EM_EXECUCAO', deletedAt: null },
    create: {
      ...OS_EM_EXECUCAO,
      kmEntrada: 22000,
      status: 'EM_EXECUCAO',
      descricaoCliente: 'Revisão preventiva + troca de pastilhas.',
      iniciadoEm: new Date(),
      createdBy: 'seed-dev',
    },
  });

  await prisma.ordemServico.upsert({
    where: { id: OS_ENTREGUE.id },
    update: { status: 'ENTREGUE', deletedAt: null },
    create: {
      ...OS_ENTREGUE,
      kmEntrada: 77500,
      kmSaida: 78000,
      status: 'ENTREGUE',
      descricaoCliente: 'Troca de óleo e filtros.',
      iniciadoEm: new Date(),
      concluidoEm: new Date(),
      entregueEm: new Date(),
      createdBy: 'seed-dev',
    },
  });
  console.log('[seed-dev] os: 3 (ABERTA, EM_EXECUCAO, ENTREGUE)');

  // --- Aloca a vaga V01 (elevador) para a OS EM_EXECUCAO, deixando 2 vagas livres ---
  const alocacaoExistente = await prisma.alocacao.findFirst({
    where: { vagaId: VAGA_ELEVADOR.id, ordemServicoId: OS_EM_EXECUCAO.id, ativa: true },
  });
  if (!alocacaoExistente) {
    await prisma.alocacao.create({
      data: {
        vagaId: VAGA_ELEVADOR.id,
        ordemServicoId: OS_EM_EXECUCAO.id,
        funcionarioId: FUNCIONARIO_MECANICO.id,
        ativa: true,
      },
    });
  }
  await prisma.vaga.update({ where: { id: VAGA_ELEVADOR.id }, data: { status: 'OCUPADA' } });
  console.log('[seed-dev] patio: 1 vaga ocupada (V01), 2 livres (V02, V03)');

  // --- Financeiro: contas e formas de pagamento padrão (idempotente) ---
  const fin = await seedFinanceiroPadrao(prisma, 'seed-dev');
  console.log(`[seed-dev] financeiro: ${fin.contas} contas, ${fin.formas} formas de pagamento (${fin.formasCriadas} novas)`);

  console.log('[seed-dev] concluído com sucesso.');
}

await seedDev();
