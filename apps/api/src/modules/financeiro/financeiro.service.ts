import type {
  BaixaTitulo,
  ContaFinanceira,
  FormaPagamento,
  PagamentoOs,
  Prisma,
  PrismaClient,
  TituloReceber,
} from '@prisma/client';
import {
  buildMeta,
  type BaixaTituloDTO,
  type ContaFinanceiraDTO,
  type FormaPagamentoDTO,
  type InadimplenteDTO,
  type PagamentoOsDTO,
  type PagamentosDaOsDTO,
  type ResumoTitulosDTO,
  type StatusTitulo,
  type TituloReceberDTO,
} from '@oficina/shared';

import { BusinessRuleError, ConflictError, NotFoundError } from '../../lib/errors.js';
import { travarDonoDoTitulo, travarOs, travarTitulo } from '../os/os.lock.js';
import {
  addDias,
  brl,
  centavos,
  dec,
  decDeEntrada,
  deDate,
  dividirEmParcelas,
  fmt,
  hoje,
  paraDate,
} from './financeiro.money.js';
import type {
  AtualizarContaBody,
  AtualizarFormaBody,
  BaixarTituloBody,
  CriarContaBody,
  CriarFormaBody,
  EstornarPagamentoBody,
  LancarPagamentoBody,
  ListarTitulosQuery,
} from './financeiro.schema.js';

type DbClient = Prisma.TransactionClient | PrismaClient;

type TituloComRelacoes = TituloReceber & {
  cliente?: { id: string; nome: string } | null;
  ordemServico?: { id: string; numero: string } | null;
  venda?: { id: string; numero: string } | null;
  formaPagamento?: { id: string; nome: string; tipo: FormaPagamento['tipo'] } | null;
};

type PagamentoComRelacoes = PagamentoOs & {
  formaPagamento: { id: string; nome: string; tipo: FormaPagamento['tipo'] };
  titulos: TituloReceber[];
};

const ZERO = dec(0);

// ---------- DTOs ----------

function contaDTO(c: ContaFinanceira): ContaFinanceiraDTO {
  return {
    id: c.id,
    nome: c.nome,
    tipo: c.tipo,
    saldoInicial: fmt(c.saldoInicial),
    ativo: c.ativo,
    createdAt: c.createdAt.toISOString(),
    updatedAt: c.updatedAt.toISOString(),
  };
}

function formaDTO(f: FormaPagamento): FormaPagamentoDTO {
  return {
    id: f.id,
    nome: f.nome,
    tipo: f.tipo,
    contaDestinoId: f.contaDestinoId,
    tarifa: f.tarifa.toString(),
    maxParcelas: f.maxParcelas,
    diasPrimeiroVencimento: f.diasPrimeiroVencimento,
    intervaloDias: f.intervaloDias,
    baixaAutomatica: f.baixaAutomatica,
    ativo: f.ativo,
    createdAt: f.createdAt.toISOString(),
    updatedAt: f.updatedAt.toISOString(),
  };
}

export function statusTitulo(t: Pick<TituloReceber, 'situacao' | 'vencimento'>, dataHoje: string): StatusTitulo {
  if (t.situacao === 'CANCELADO') return 'CANCELADO';
  if (t.situacao === 'PAGO') return 'PAGO';
  return deDate(t.vencimento) < dataHoje ? 'ATRASADO' : 'A_VENCER';
}

function valorAberto(t: Pick<TituloReceber, 'situacao' | 'valor' | 'valorPago'>) {
  if (t.situacao !== 'ABERTO') return ZERO;
  return t.valor.minus(t.valorPago);
}

function tituloDTO(t: TituloComRelacoes, dataHoje: string): TituloReceberDTO {
  return {
    id: t.id,
    pagamentoId: t.pagamentoId,
    ordemServicoId: t.ordemServicoId,
    vendaId: t.vendaId,
    clienteId: t.clienteId,
    formaPagamentoId: t.formaPagamentoId,
    contaId: t.contaId,
    numeroParcela: t.numeroParcela,
    totalParcelas: t.totalParcelas,
    valor: fmt(t.valor),
    valorPago: fmt(t.valorPago),
    valorAberto: fmt(valorAberto(t)),
    vencimento: deDate(t.vencimento),
    pagoEm: t.pagoEm ? deDate(t.pagoEm) : null,
    situacao: t.situacao,
    status: statusTitulo(t, dataHoje),
    ...(t.cliente ? { cliente: t.cliente } : {}),
    ...(t.ordemServico ? { ordemServico: t.ordemServico } : {}),
    ...(t.venda ? { venda: t.venda } : {}),
    ...(t.formaPagamento ? { formaPagamento: t.formaPagamento } : {}),
  };
}

function pagamentoDTO(p: PagamentoComRelacoes, dataHoje: string): PagamentoOsDTO {
  return {
    id: p.id,
    ordemServicoId: p.ordemServicoId,
    formaPagamentoId: p.formaPagamentoId,
    formaPagamento: p.formaPagamento,
    contaId: p.contaId,
    valor: fmt(p.valor),
    parcelas: p.parcelas,
    tarifa: p.tarifa.toString(),
    tarifaValor: fmt(p.tarifaValor),
    efetuadoEm: deDate(p.efetuadoEm),
    observacoes: p.observacoes,
    status: p.status,
    estornadoEm: p.estornadoEm ? p.estornadoEm.toISOString() : null,
    motivoEstorno: p.motivoEstorno,
    createdAt: p.createdAt.toISOString(),
    titulos: [...p.titulos].sort((a, b) => a.numeroParcela - b.numeroParcela).map((t) => tituloDTO(t, dataHoje)),
  };
}

function baixaDTO(b: BaixaTitulo): BaixaTituloDTO['baixa'] {
  return {
    id: b.id,
    tituloId: b.tituloId,
    valor: fmt(b.valor),
    dataPagamento: deDate(b.dataPagamento),
    contaId: b.contaId,
    observacoes: b.observacoes,
  };
}

const INCLUDE_PAGAMENTO = {
  formaPagamento: { select: { id: true, nome: true, tipo: true } },
  titulos: true,
} satisfies Prisma.PagamentoOsInclude;

// ---------- Consultas reaproveitadas pela OS ----------

/** Soma em aberto dos títulos vencidos (vencimento < hoje) do cliente. */
export async function valorAtrasadoCliente(db: DbClient, clienteId: string, dataHoje = hoje()) {
  const agg = await db.tituloReceber.aggregate({
    where: { clienteId, situacao: 'ABERTO', vencimento: { lt: paraDate(dataHoje) } },
    _sum: { valor: true, valorPago: true },
  });
  return (agg._sum.valor ?? ZERO).minus(agg._sum.valorPago ?? ZERO);
}


/**
 * Cria o pagamento e as parcelas (títulos) — o mesmo caminho para OS e venda de balcão. Com baixa automática
 * da forma (ou `baixaImediata`), cada título nasce pago com a baixa registrada (`baixaEm`, se informado, vira
 * o `created_at` da baixa: a venda usa o instante da finalização para separar essas baixas das posteriores).
 */
export async function criarPagamentoComTitulos(
  tx: Prisma.TransactionClient,
  p: {
    dono: { ordemServicoId: string } | { vendaId: string };
    clienteId: string | null;
    forma: FormaPagamento;
    contaId: string | null;
    valor: Prisma.Decimal;
    parcelas: number;
    efetuadoEm: string;
    observacoes: string | null;
    userId: string;
    baixaImediata?: boolean;
    baixaEm?: Date;
  },
) {
  const { forma, contaId, valor, efetuadoEm, userId } = p;
  const pago = forma.baixaAutomatica || p.baixaImediata === true;
  const ordemServicoId = 'ordemServicoId' in p.dono ? p.dono.ordemServicoId : null;
  const vendaId = 'vendaId' in p.dono ? p.dono.vendaId : null;
  const criado = await tx.pagamentoOs.create({
    data: {
      ordemServicoId,
      vendaId,
      formaPagamentoId: forma.id,
      contaId,
      valor,
      parcelas: p.parcelas,
      tarifa: forma.tarifa,
      tarifaValor: centavos(valor.mul(forma.tarifa)),
      efetuadoEm: paraDate(efetuadoEm),
      observacoes: p.observacoes,
      status: 'ATIVO',
      createdBy: userId,
    },
  });

  const partes = dividirEmParcelas(valor, p.parcelas);
  for (const [i, parte] of partes.entries()) {
    // Baixa imediata sem a forma pedir: vence no ato (não há prazo para quem já pagou).
    const dias = forma.baixaAutomatica || !pago ? forma.diasPrimeiroVencimento + i * forma.intervaloDias : 0;
    const vencimento = addDias(efetuadoEm, dias);
    const titulo = await tx.tituloReceber.create({
      data: {
        pagamentoId: criado.id,
        ordemServicoId,
        vendaId,
        clienteId: p.clienteId,
        formaPagamentoId: forma.id,
        contaId,
        numeroParcela: i + 1,
        totalParcelas: p.parcelas,
        valor: parte,
        valorPago: pago ? parte : ZERO,
        vencimento: paraDate(vencimento),
        pagoEm: pago ? paraDate(efetuadoEm) : null,
        situacao: pago ? 'PAGO' : 'ABERTO',
      },
    });
    if (pago) {
      await tx.baixaTitulo.create({
        data: {
          tituloId: titulo.id,
          contaId,
          valor: parte,
          dataPagamento: paraDate(efetuadoEm),
          observacoes: forma.baixaAutomatica ? 'Baixa automática da forma de pagamento' : 'Baixa imediata da venda de balcão',
          createdBy: userId,
          ...(p.baixaEm ? { createdAt: p.baixaEm } : {}),
        },
      });
    }
  }
  return criado;
}

export class FinanceiroService {
  constructor(private prisma: PrismaClient) {}

  // ---------- Contas ----------

  async listarContas() {
    const data = await this.prisma.contaFinanceira.findMany({
      where: { deletedAt: null },
      orderBy: { nome: 'asc' },
    });
    return { data: data.map(contaDTO) };
  }

  async criarConta(body: CriarContaBody, userId: string) {
    const conta = await this.prisma.contaFinanceira.create({
      data: {
        nome: body.nome,
        tipo: body.tipo,
        saldoInicial: decDeEntrada(body.saldoInicial ?? 0),
        ativo: body.ativo ?? true,
        createdBy: userId,
      },
    });
    return { data: contaDTO(conta), message: 'Conta criada' };
  }

  async atualizarConta(id: string, body: AtualizarContaBody, userId: string) {
    await this.buscarConta(this.prisma, id);
    const conta = await this.prisma.contaFinanceira.update({
      where: { id },
      data: {
        ...(body.nome !== undefined ? { nome: body.nome } : {}),
        ...(body.tipo !== undefined ? { tipo: body.tipo } : {}),
        ...(body.saldoInicial !== undefined ? { saldoInicial: decDeEntrada(body.saldoInicial) } : {}),
        ...(body.ativo !== undefined ? { ativo: body.ativo } : {}),
        updatedBy: userId,
      },
    });
    return { data: contaDTO(conta), message: 'Conta atualizada' };
  }

  async removerConta(id: string, userId: string) {
    await this.buscarConta(this.prisma, id);
    await this.prisma.contaFinanceira.update({
      where: { id },
      data: { deletedAt: new Date(), ativo: false, updatedBy: userId },
    });
    return { data: { id }, message: 'Conta removida' };
  }

  private async buscarConta(db: DbClient, id: string) {
    const conta = await db.contaFinanceira.findFirst({ where: { id, deletedAt: null } });
    if (!conta) throw new NotFoundError('Conta não encontrada');
    return conta;
  }

  private async contaAtiva(db: DbClient, id: string) {
    const conta = await db.contaFinanceira.findFirst({ where: { id, deletedAt: null } });
    if (!conta || !conta.ativo) throw new BusinessRuleError('Conta inexistente ou inativa');
    return conta;
  }

  // ---------- Formas de pagamento ----------

  async listarFormas() {
    const data = await this.prisma.formaPagamento.findMany({
      where: { deletedAt: null },
      orderBy: { nome: 'asc' },
    });
    return { data: data.map(formaDTO) };
  }

  private async nomeFormaLivre(nome: string, ignorarId?: string) {
    const existente = await this.prisma.formaPagamento.findFirst({
      where: {
        deletedAt: null,
        nome: { equals: nome, mode: 'insensitive' },
        ...(ignorarId ? { id: { not: ignorarId } } : {}),
      },
    });
    if (existente) throw new ConflictError(`Já existe uma forma de pagamento com o nome "${nome}"`);
  }

  async criarForma(body: CriarFormaBody, userId: string) {
    await this.nomeFormaLivre(body.nome);
    if (body.contaDestinoId) await this.contaAtiva(this.prisma, body.contaDestinoId);
    const forma = await this.prisma.formaPagamento.create({
      data: {
        nome: body.nome,
        tipo: body.tipo,
        contaDestinoId: body.contaDestinoId ?? null,
        tarifa: dec(body.tarifa),
        maxParcelas: body.maxParcelas,
        diasPrimeiroVencimento: body.diasPrimeiroVencimento,
        intervaloDias: body.intervaloDias,
        baixaAutomatica: body.baixaAutomatica,
        ativo: body.ativo ?? true,
        createdBy: userId,
      },
    });
    return { data: formaDTO(forma), message: 'Forma de pagamento criada' };
  }

  async atualizarForma(id: string, body: AtualizarFormaBody, userId: string) {
    const atual = await this.prisma.formaPagamento.findFirst({ where: { id, deletedAt: null } });
    if (!atual) throw new NotFoundError('Forma de pagamento não encontrada');
    if (body.nome !== undefined) await this.nomeFormaLivre(body.nome, id);
    if (body.contaDestinoId) await this.contaAtiva(this.prisma, body.contaDestinoId);

    const baixaAutomatica = body.baixaAutomatica ?? atual.baixaAutomatica;
    const maxParcelas = body.maxParcelas ?? atual.maxParcelas;
    if (baixaAutomatica && maxParcelas > 1) {
      throw new BusinessRuleError('Forma com baixa automática aceita só 1 parcela');
    }

    const forma = await this.prisma.formaPagamento.update({
      where: { id },
      data: {
        ...(body.nome !== undefined ? { nome: body.nome } : {}),
        ...(body.tipo !== undefined ? { tipo: body.tipo } : {}),
        ...(body.contaDestinoId !== undefined ? { contaDestinoId: body.contaDestinoId } : {}),
        ...(body.tarifa !== undefined ? { tarifa: dec(body.tarifa) } : {}),
        ...(body.maxParcelas !== undefined ? { maxParcelas: body.maxParcelas } : {}),
        ...(body.diasPrimeiroVencimento !== undefined ? { diasPrimeiroVencimento: body.diasPrimeiroVencimento } : {}),
        ...(body.intervaloDias !== undefined ? { intervaloDias: body.intervaloDias } : {}),
        ...(body.baixaAutomatica !== undefined ? { baixaAutomatica: body.baixaAutomatica } : {}),
        ...(body.ativo !== undefined ? { ativo: body.ativo } : {}),
        updatedBy: userId,
      },
    });
    return { data: formaDTO(forma), message: 'Forma de pagamento atualizada' };
  }

  async removerForma(id: string, userId: string) {
    const atual = await this.prisma.formaPagamento.findFirst({ where: { id, deletedAt: null } });
    if (!atual) throw new NotFoundError('Forma de pagamento não encontrada');
    await this.prisma.formaPagamento.update({
      where: { id },
      data: { deletedAt: new Date(), ativo: false, updatedBy: userId },
    });
    return { data: { id }, message: 'Forma de pagamento removida' };
  }

  // ---------- Pagamentos da OS ----------

  async pagamentosDaOs(osId: string): Promise<{ data: PagamentosDaOsDTO }> {
    const os = await this.prisma.ordemServico.findFirst({ where: { id: osId, deletedAt: null } });
    if (!os) throw new NotFoundError('OS não encontrada');

    const dataHoje = hoje();
    const pagamentos = await this.prisma.pagamentoOs.findMany({
      where: { ordemServicoId: osId },
      orderBy: { createdAt: 'asc' },
      include: INCLUDE_PAGAMENTO,
    });
    const recebidoAgg = await this.prisma.baixaTitulo.aggregate({
      where: { estornadaEm: null, titulo: { ordemServicoId: osId } },
      _sum: { valor: true },
    });

    const totalOs = centavos(os.total);
    let totalLancado = ZERO;
    let emAberto = ZERO;
    let atrasado = ZERO;
    for (const p of pagamentos) {
      if (p.status !== 'ATIVO') continue;
      totalLancado = totalLancado.add(p.valor);
      for (const t of p.titulos) {
        const aberto = valorAberto(t);
        emAberto = emAberto.add(aberto);
        if (statusTitulo(t, dataHoje) === 'ATRASADO') atrasado = atrasado.add(aberto);
      }
    }
    const saldo = totalOs.minus(totalLancado);

    return {
      data: {
        resumo: {
          totalOs: fmt(totalOs),
          totalLancado: fmt(totalLancado),
          saldoALancar: fmt(saldo.isNegative() ? ZERO : saldo),
          recebido: fmt(recebidoAgg._sum.valor ?? ZERO),
          emAberto: fmt(emAberto),
          atrasado: fmt(atrasado),
          faturada: totalOs.gt(0) && totalLancado.gte(totalOs),
        },
        pagamentos: pagamentos.map((p) => pagamentoDTO(p, dataHoje)),
      },
    };
  }

  async lancarPagamento(osId: string, body: LancarPagamentoBody, userId: string) {
    const dataHoje = hoje();
    const pagamento = await this.prisma.$transaction(async (tx) => {
      await travarOs(tx, osId);
      const os = await tx.ordemServico.findFirst({ where: { id: osId, deletedAt: null } });
      if (!os) throw new NotFoundError('OS não encontrada');
      if (os.status === 'CANCELADA') throw new BusinessRuleError('Não é possível lançar pagamento em OS cancelada');

      const totalOs = centavos(os.total);
      if (!totalOs.gt(0)) {
        throw new BusinessRuleError('A OS ainda não tem valor: adicione itens antes de lançar pagamento');
      }

      const forma = await tx.formaPagamento.findFirst({ where: { id: body.formaPagamentoId, deletedAt: null } });
      if (!forma || !forma.ativo) throw new BusinessRuleError('Forma de pagamento inexistente ou inativa');
      if (body.parcelas > forma.maxParcelas) {
        throw new BusinessRuleError(
          `A forma "${forma.nome}" aceita no máximo ${forma.maxParcelas} parcela(s); pedido: ${body.parcelas}`,
        );
      }

      let contaId = forma.contaDestinoId;
      if (body.contaId) contaId = (await this.contaAtiva(tx, body.contaId)).id;

      const valor = decDeEntrada(body.valor);
      if (valor.mul(100).lt(body.parcelas)) {
        throw new BusinessRuleError(
          `Não dá para dividir ${brl(valor)} em ${body.parcelas} parcelas: cada parcela precisa de pelo menos R$ 0,01`,
        );
      }
      const lancado = await tx.pagamentoOs.aggregate({
        where: { ordemServicoId: osId, status: 'ATIVO' },
        _sum: { valor: true },
      });
      const totalLancado = lancado._sum.valor ?? ZERO;
      const saldo = totalOs.minus(totalLancado);
      if (!body.confirmarExcedente && totalLancado.add(valor).gt(totalOs)) {
        throw new BusinessRuleError(
          `O pagamento de ${brl(valor)} passa do saldo da OS (${brl(saldo.isNegative() ? ZERO : saldo)}). ` +
            'Para lançar mesmo assim, confirme o excedente.',
        );
      }

      const efetuadoEm = body.efetuadoEm ?? dataHoje;
      const criado = await criarPagamentoComTitulos(tx, {
        dono: { ordemServicoId: osId },
        clienteId: os.clienteId,
        forma,
        contaId,
        valor,
        parcelas: body.parcelas,
        efetuadoEm,
        observacoes: body.observacoes ?? null,
        userId,
      });

      return tx.pagamentoOs.findUniqueOrThrow({ where: { id: criado.id }, include: INCLUDE_PAGAMENTO });
    });

    return { data: pagamentoDTO(pagamento, dataHoje), message: 'Pagamento lançado' };
  }

  async estornarPagamento(osId: string, pagamentoId: string, body: EstornarPagamentoBody, userId: string) {
    const pagamento = await this.prisma.$transaction(async (tx) => {
      await travarOs(tx, osId);
      const atual = await tx.pagamentoOs.findFirst({ where: { id: pagamentoId, ordemServicoId: osId } });
      if (!atual) throw new NotFoundError('Pagamento não encontrado nesta OS');
      if (atual.status === 'ESTORNADO') throw new BusinessRuleError('Este pagamento já foi estornado');

      const agora = new Date();
      await tx.pagamentoOs.update({
        where: { id: pagamentoId },
        data: { status: 'ESTORNADO', estornadoEm: agora, estornadoPor: userId, motivoEstorno: body.motivo ?? null },
      });
      await tx.baixaTitulo.updateMany({
        where: { estornadaEm: null, titulo: { pagamentoId } },
        data: { estornadaEm: agora },
      });
      await tx.tituloReceber.updateMany({ where: { pagamentoId }, data: { situacao: 'CANCELADO' } });

      return tx.pagamentoOs.findUniqueOrThrow({ where: { id: pagamentoId }, include: INCLUDE_PAGAMENTO });
    });

    return { data: pagamentoDTO(pagamento, hoje()), message: 'Pagamento estornado' };
  }

  // ---------- Títulos ----------

  async baixarTitulo(tituloId: string, body: BaixarTituloBody, userId: string): Promise<{ data: BaixaTituloDTO; message: string }> {
    const dataHoje = hoje();
    const alvo = await this.prisma.tituloReceber.findUnique({
      where: { id: tituloId },
      select: { ordemServicoId: true, vendaId: true },
    });
    if (!alvo) throw new NotFoundError('Título não encontrado');

    const resultado = await this.prisma.$transaction(async (tx) => {
      // Mesma ordem de travas em todo o financeiro: OS → título. O estorno trava a OS; sem isso, uma baixa
      // concorrente podia ficar ativa num título que o estorno acabou de cancelar (QA rodada 2).
      // Venda de balcão: a trava do dono é a da venda (o cancelamento da venda trava a venda).
      await travarDonoDoTitulo(tx, alvo);
      await travarTitulo(tx, tituloId);
      // Relido depois das travas: o estorno pode ter cancelado o título enquanto esperávamos.
      const titulo = await tx.tituloReceber.findUnique({ where: { id: tituloId } });
      if (!titulo) throw new NotFoundError('Título não encontrado');
      if (titulo.situacao === 'PAGO') throw new BusinessRuleError('Título já está pago');
      if (titulo.situacao === 'CANCELADO') {
        throw new BusinessRuleError(
          titulo.vendaId ? 'Título cancelado (venda cancelada)' : 'Título cancelado (pagamento estornado)',
        );
      }

      const aberto = valorAberto(titulo);
      const valor = body.valor !== undefined ? decDeEntrada(body.valor) : aberto;
      if (valor.gt(aberto)) {
        throw new BusinessRuleError(`Valor da baixa (${brl(valor)}) maior que o valor em aberto (${brl(aberto)})`);
      }

      let contaId = titulo.contaId;
      if (body.contaId) contaId = (await this.contaAtiva(tx, body.contaId)).id;

      const dataPagamento = body.dataPagamento ?? dataHoje;
      const baixa = await tx.baixaTitulo.create({
        data: {
          tituloId,
          contaId,
          valor,
          dataPagamento: paraDate(dataPagamento),
          observacoes: body.observacoes ?? null,
          createdBy: userId,
        },
      });

      const valorPago = titulo.valorPago.add(valor);
      const quitado = valorPago.gte(titulo.valor);
      const atualizado = await tx.tituloReceber.update({
        where: { id: tituloId },
        data: {
          valorPago,
          ...(quitado ? { situacao: 'PAGO' as const, pagoEm: paraDate(dataPagamento) } : {}),
        },
      });
      return { baixa, titulo: atualizado };
    });

    return {
      data: { baixa: baixaDTO(resultado.baixa), titulo: tituloDTO(resultado.titulo, dataHoje) },
      message: 'Baixa registrada',
    };
  }

  private filtroStatus(status: StatusTitulo | undefined, dataHoje: string): Prisma.TituloReceberWhereInput {
    const hojeDate = paraDate(dataHoje);
    switch (status) {
      case 'PAGO':
        return { situacao: 'PAGO' };
      case 'CANCELADO':
        return { situacao: 'CANCELADO' };
      case 'ATRASADO':
        return { situacao: 'ABERTO', vencimento: { lt: hojeDate } };
      case 'A_VENCER':
        return { situacao: 'ABERTO', vencimento: { gte: hojeDate } };
      default:
        return {};
    }
  }

  async listarTitulos(params: ListarTitulosQuery) {
    const dataHoje = hoje();
    const base: Prisma.TituloReceberWhereInput[] = [];
    if (params.clienteId) base.push({ clienteId: params.clienteId });
    if (params.ordemServicoId) base.push({ ordemServicoId: params.ordemServicoId });
    if (params.vendaId) base.push({ vendaId: params.vendaId });
    if (params.de) base.push({ vencimento: { gte: paraDate(params.de) } });
    if (params.ate) base.push({ vencimento: { lte: paraDate(params.ate) } });

    const where: Prisma.TituloReceberWhereInput = { AND: [...base, this.filtroStatus(params.status, dataHoje)] };

    const [total, data, resumo] = await Promise.all([
      this.prisma.tituloReceber.count({ where }),
      this.prisma.tituloReceber.findMany({
        where,
        orderBy: [{ vencimento: 'asc' }, { numeroParcela: 'asc' }],
        skip: (params.page - 1) * params.pageSize,
        take: params.pageSize,
        include: {
          cliente: { select: { id: true, nome: true } },
          ordemServico: { select: { id: true, numero: true } },
          venda: { select: { id: true, numero: true } },
          formaPagamento: { select: { id: true, nome: true, tipo: true } },
        },
      }),
      this.resumoTitulos(base, dataHoje),
    ]);

    return {
      data: data.map((t) => tituloDTO(t, dataHoje)),
      meta: buildMeta(total, params.page, params.pageSize),
      resumo,
    };
  }

  private async resumoTitulos(base: Prisma.TituloReceberWhereInput[], dataHoje: string): Promise<ResumoTitulosDTO> {
    const somaAberta = async (status: 'A_VENCER' | 'ATRASADO') => {
      const agg = await this.prisma.tituloReceber.aggregate({
        where: { AND: [...base, this.filtroStatus(status, dataHoje)] },
        _sum: { valor: true, valorPago: true },
      });
      return (agg._sum.valor ?? ZERO).minus(agg._sum.valorPago ?? ZERO);
    };
    const [aVencer, atrasado, pago] = await Promise.all([
      somaAberta('A_VENCER'),
      somaAberta('ATRASADO'),
      this.prisma.tituloReceber.aggregate({
        where: { AND: [...base, { situacao: { not: 'CANCELADO' } }] },
        _sum: { valorPago: true },
      }),
    ]);
    return { aVencer: fmt(aVencer), atrasado: fmt(atrasado), pago: fmt(pago._sum.valorPago ?? ZERO) };
  }

  // ---------- Inadimplência ----------

  async inadimplentes(): Promise<{ data: InadimplenteDTO[] }> {
    const dataHoje = hoje();
    const grupos = await this.prisma.tituloReceber.groupBy({
      by: ['clienteId'],
      // Título sem cliente (venda de balcão) nunca fica em aberto; o filtro explícito só garante o tipo.
      where: {
        situacao: 'ABERTO',
        vencimento: { lt: paraDate(dataHoje) },
        clienteId: { not: null },
        cliente: { deletedAt: null },
      },
      _sum: { valor: true, valorPago: true },
      _count: { _all: true },
      _min: { vencimento: true },
    });
    if (grupos.length === 0) return { data: [] };

    const clientes = await this.prisma.cliente.findMany({
      where: { id: { in: grupos.flatMap((g) => (g.clienteId ? [g.clienteId] : [])) } },
      select: {
        id: true,
        nome: true,
        telefone: true,
        whatsapp: true,
        bloqueioInadimplencia: true,
        limiteInadimplencia: true,
      },
    });
    const porId = new Map(clientes.map((c) => [c.id, c] as const));
    const cobradas = await this.prisma.interacaoCrm.findMany({
      where: { tipo: 'COBRANCA', clienteId: { in: clientes.map((c) => c.id) } },
      orderBy: { createdAt: 'desc' },
      select: { clienteId: true, createdAt: true, status: true },
    });
    const ultimaPorCliente = new Map<string, (typeof cobradas)[number]>();
    for (const i of cobradas) if (!ultimaPorCliente.has(i.clienteId)) ultimaPorCliente.set(i.clienteId, i);

    const data = grupos
      .map((g) => {
        const c = porId.get(g.clienteId!)!;
        const atrasado = (g._sum.valor ?? ZERO).minus(g._sum.valorPago ?? ZERO);
        return {
          atrasado,
          dto: {
            clienteId: c.id,
            nome: c.nome,
            telefone: c.telefone,
            whatsapp: c.whatsapp,
            valorAtrasado: fmt(atrasado),
            titulosAtrasados: g._count._all,
            vencimentoMaisAntigo: deDate(g._min.vencimento!),
            bloqueioInadimplencia: c.bloqueioInadimplencia,
            limiteInadimplencia: fmt(c.limiteInadimplencia),
            bloqueado: c.bloqueioInadimplencia && atrasado.gt(c.limiteInadimplencia),
            ultimaCobranca: ultimaPorCliente.has(c.id)
              ? { em: ultimaPorCliente.get(c.id)!.createdAt.toISOString(), status: ultimaPorCliente.get(c.id)!.status }
              : null,
          } satisfies InadimplenteDTO,
        };
      })
      .filter((x) => x.atrasado.gt(0))
      .sort((a, b) => b.atrasado.comparedTo(a.atrasado))
      .map((x) => x.dto);

    return { data };
  }
}
