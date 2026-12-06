import { Prisma, type PrismaClient } from '@prisma/client';
import type { z } from 'zod';
import {
  buildMeta,
  type AtualizarVendaItemInput,
  type CancelarVendaInput,
  type CriarVendaInput,
  type FinalizarVendaSchema,
  type ListarVendasQuerySchema,
  type TotaisVendasDTO,
  type VendaDTO,
  type VendaResumoDTO,
} from '@oficina/shared';

import { BusinessRuleError, NotFoundError, ValidationError } from '../../lib/errors.js';
import { assegurar, limitesEfetivos, podeDescontoAcimaDoLimite, type QuemGrava } from '../descontos/limites.service.js';
import { EstoqueService } from '../estoque/estoque.service.js';
import { criarPagamentoComTitulos } from '../financeiro/financeiro.service.js';
import { brl, centavos, dec, decDeEntrada, fmt, hoje } from '../financeiro/financeiro.money.js';
import { travarVenda } from '../os/os.lock.js';

// Venda de balcão (W1-11, j-20261205-w3 — D-W111-1..9). Só peças do estoque; cliente opcional.
// RASCUNHO → FINALIZADA (estoque, títulos, comissão numa transação) → CANCELADA (estorna tudo).

type Tx = Prisma.TransactionClient;
type DbClient = Tx | PrismaClient;

type ItemBody = { produtoId: string; quantidade: number; desconto: number };
type Listar = z.infer<typeof ListarVendasQuerySchema>;
type Finalizar = z.infer<typeof FinalizarVendaSchema>;

const ZERO = dec(0);
const UM = dec(1);

const INCLUDE_VENDA = {
  cliente: { select: { id: true, nome: true } },
  responsavel: { select: { id: true, nome: true, funcionario: { select: { id: true, nome: true, deletedAt: true } } } },
  funcionario: { select: { id: true, nome: true } },
  itens: {
    orderBy: { createdAt: 'asc' },
    include: { produto: { select: { id: true, nome: true, codigo: true, unidade: true, estoque: true } } },
  },
  pagamentos: { orderBy: { createdAt: 'asc' }, include: { formaPagamento: { select: { id: true, nome: true, tipo: true } } } },
} satisfies Prisma.VendaInclude;

type VendaCompleta = Prisma.VendaGetPayload<{ include: typeof INCLUDE_VENDA }>;
type VendaLista = Prisma.VendaGetPayload<{
  include: { cliente: { select: { id: true; nome: true } }; responsavel: { select: { id: true; nome: true } } };
}>;

/** Início do dia de calendário no fuso da oficina (America/Sao_Paulo, UTC−3 sem horário de verão). */
const inicioDoDia = (data: string) => new Date(`${data}T00:00:00.000-03:00`);

function resumoDTO(v: VendaLista | VendaCompleta): VendaResumoDTO {
  return {
    id: v.id,
    numero: v.numero,
    dataVenda: v.dataVenda.toISOString(),
    situacao: v.situacao,
    cliente: v.cliente,
    responsavel: v.responsavel ? { id: v.responsavel.id, nome: v.responsavel.nome } : null,
    totalBruto: fmt(v.totalBruto),
    desconto: v.desconto.toString(),
    total: fmt(v.total),
    finalizadaEm: v.finalizadaEm?.toISOString() ?? null,
    canceladaEm: v.canceladaEm?.toISOString() ?? null,
  };
}

/** Funcionário que recebe a comissão: o gravado no FINALIZAR; no rascunho, o do responsável. */
function funcionarioDaVenda(v: VendaCompleta) {
  if (v.situacao !== 'RASCUNHO') return v.funcionario;
  const f = v.responsavel?.funcionario;
  return f && !f.deletedAt ? { id: f.id, nome: f.nome } : null;
}

function vendaDTO(v: VendaCompleta): VendaDTO {
  return {
    ...resumoDTO(v),
    observacoes: v.observacoes,
    funcionario: funcionarioDaVenda(v),
    motivoCancelamento: v.motivoCancelamento,
    itens: v.itens.map((i) => ({
      id: i.id,
      produtoId: i.produtoId,
      produto: { ...i.produto, estoque: i.produto.estoque.toString() },
      descricao: i.descricao,
      quantidade: i.quantidade.toString(),
      precoUnitario: fmt(i.precoUnitario),
      desconto: i.desconto.toString(),
      total: fmt(i.total),
    })),
    pagamentos: v.pagamentos.map((p) => ({
      id: p.id,
      formaPagamento: p.formaPagamento,
      contaId: p.contaId,
      valor: fmt(p.valor),
      parcelas: p.parcelas,
      status: p.status,
    })),
    createdAt: v.createdAt.toISOString(),
    updatedAt: v.updatedAt.toISOString(),
  };
}

/** Desconto efetivo das peças (item + geral): 1 − líquido × (1 − geral) / bruto. */
function efetivo(itens: Array<{ precoUnitario: Prisma.Decimal; quantidade: Prisma.Decimal; desconto: Prisma.Decimal }>, geral: Prisma.Decimal) {
  let bruto = ZERO;
  let liquido = ZERO;
  for (const i of itens) {
    const valor = i.precoUnitario.mul(i.quantidade);
    bruto = bruto.add(valor);
    liquido = liquido.add(valor.mul(UM.minus(i.desconto)));
  }
  return bruto.isZero() ? geral : UM.minus(liquido.mul(UM.minus(geral)).div(bruto));
}

export class BalcaoService {
  constructor(private prisma: PrismaClient) {}

  // ---------- Leitura ----------

  async listar(params: Listar): Promise<{ data: VendaResumoDTO[]; meta: ReturnType<typeof buildMeta>; totais: TotaisVendasDTO }> {
    const dataVenda: Prisma.DateTimeFilter = {};
    if (params.de) dataVenda.gte = inicioDoDia(params.de);
    if (params.ate) dataVenda.lt = new Date(inicioDoDia(params.ate).getTime() + 24 * 3600 * 1000);
    const where: Prisma.VendaWhereInput = {
      deletedAt: null,
      ...(params.situacao ? { situacao: params.situacao } : {}),
      ...(params.clienteId ? { clienteId: params.clienteId } : {}),
      ...(params.de || params.ate ? { dataVenda } : {}),
    };
    const [total, data, soma] = await Promise.all([
      this.prisma.venda.count({ where }),
      this.prisma.venda.findMany({
        where,
        orderBy: [{ dataVenda: 'desc' }, { numero: 'desc' }],
        skip: (params.page - 1) * params.pageSize,
        take: params.pageSize,
        include: { cliente: { select: { id: true, nome: true } }, responsavel: { select: { id: true, nome: true } } },
      }),
      this.prisma.venda.aggregate({ where, _sum: { total: true } }),
    ]);
    return {
      data: data.map(resumoDTO),
      meta: buildMeta(total, params.page, params.pageSize),
      totais: { quantidade: total, total: fmt(soma._sum.total ?? ZERO) },
    };
  }

  async buscar(id: string) {
    return { data: vendaDTO(await this.carregar(this.prisma, id)) };
  }

  private async carregar(db: DbClient, id: string) {
    const v = await db.venda.findFirst({ where: { id, deletedAt: null }, include: INCLUDE_VENDA });
    if (!v) throw new NotFoundError('Venda não encontrada');
    return v;
  }

  async limitesDesconto(quem: QuemGrava, clienteId: string | null) {
    return { data: await limitesEfetivos(this.prisma, quem, clienteId) };
  }

  // ---------- Rascunho ----------

  private async rascunho(tx: Tx, id: string) {
    await travarVenda(tx, id);
    const v = await tx.venda.findFirst({ where: { id, deletedAt: null }, include: { itens: true } });
    if (!v) throw new NotFoundError('Venda não encontrada');
    if (v.situacao !== 'RASCUNHO') {
      throw new BusinessRuleError('Venda finalizada não pode ser alterada: cancele e faça uma nova');
    }
    return v;
  }

  private async validarCliente(db: DbClient, clienteId: string | null | undefined) {
    if (!clienteId) return;
    const c = await db.cliente.findFirst({ where: { id: clienteId, deletedAt: null } });
    if (!c) throw new NotFoundError('Cliente não encontrado');
  }

  private async responsavelPadrao(db: DbClient, quem: QuemGrava, responsavelId: string | null | undefined) {
    if (responsavelId) {
      const u = await db.usuario.findFirst({ where: { id: responsavelId, deletedAt: null, ativo: true } });
      if (!u) throw new NotFoundError('Responsável não encontrado');
      return u.id;
    }
    if (responsavelId === null) return null;
    const logado = await db.usuario.findFirst({ where: { clerkId: quem.id, deletedAt: null }, select: { id: true } });
    return logado?.id ?? null;
  }

  private async proximoNumero(tx: Tx) {
    await tx.sequencia.upsert({ where: { chave: 'venda_numero' }, create: { chave: 'venda_numero', valor: 0 }, update: {} });
    const s = await tx.sequencia.update({ where: { chave: 'venda_numero' }, data: { valor: { increment: 1 } } });
    return `VD-${String(s.valor).padStart(4, '0')}`;
  }

  async criar(body: CriarVendaInput, quem: QuemGrava) {
    const id = await this.prisma.$transaction(async (tx) => {
      await this.validarCliente(tx, body.clienteId);
      const responsavelId = await this.responsavelPadrao(tx, quem, body.responsavelId);
      const desconto = dec(body.desconto ?? 0);
      if (!desconto.isZero()) {
        assegurar(desconto, (await limitesEfetivos(tx, quem, body.clienteId ?? null)).pecas, 'geral da venda');
      }
      const v = await tx.venda.create({
        data: {
          numero: await this.proximoNumero(tx),
          dataVenda: body.dataVenda ? new Date(body.dataVenda) : new Date(),
          clienteId: body.clienteId ?? null,
          responsavelId,
          observacoes: body.observacoes ?? null,
          desconto,
          createdBy: quem.id,
          updatedBy: quem.id,
        },
      });
      return v.id;
    });
    return { data: vendaDTO(await this.carregar(this.prisma, id)), message: 'Venda criada' };
  }

  async atualizar(id: string, body: CriarVendaInput, quem: QuemGrava) {
    await this.prisma.$transaction(async (tx) => {
      const atual = await this.rascunho(tx, id);
      if (body.clienteId !== undefined) await this.validarCliente(tx, body.clienteId);
      const clienteId = body.clienteId !== undefined ? body.clienteId : atual.clienteId;
      const responsavelId =
        body.responsavelId !== undefined ? await this.responsavelPadrao(tx, quem, body.responsavelId) : atual.responsavelId;
      const desconto = body.desconto !== undefined ? dec(body.desconto) : atual.desconto;
      await tx.venda.update({
        where: { id },
        data: {
          clienteId,
          responsavelId,
          desconto,
          ...(body.dataVenda !== undefined ? { dataVenda: new Date(body.dataVenda) } : {}),
          ...(body.observacoes !== undefined ? { observacoes: body.observacoes } : {}),
          updatedBy: quem.id,
        },
      });
      // Trocar o cliente ou o desconto geral revalida os limites (o cliente pode ter limite menor).
      // M1 (rodada 2): com cliente novo, os descontos já gravados nos itens são conferidos de novo.
      if (clienteId !== atual.clienteId) await this.assegurarGravados(tx, quem, clienteId, atual);
      await this.revalidarDescontos(tx, id, quem, atual);
      await this.recalcular(tx, id);
    });
    return { data: vendaDTO(await this.carregar(this.prisma, id)), message: 'Venda atualizada' };
  }

  async remover(id: string, quem: QuemGrava) {
    await this.prisma.$transaction(async (tx) => {
      await this.rascunho(tx, id);
      await tx.venda.update({ where: { id }, data: { deletedAt: new Date(), updatedBy: quem.id } });
    });
    return { data: { id }, message: 'Venda excluída' };
  }

  async adicionarItem(id: string, body: ItemBody, quem: QuemGrava) {
    await this.prisma.$transaction(async (tx) => {
      const antes = await this.rascunho(tx, id);
      const produto = await tx.produto.findFirst({ where: { id: body.produtoId, deletedAt: null } });
      if (!produto) throw new NotFoundError('Produto não encontrado');
      if (!produto.ativo) throw new BusinessRuleError('Produto inativo');
      const quantidade = dec(body.quantidade);
      const desconto = dec(body.desconto);
      const precoUnitario = produto.precoVenda; // snapshot do PV, como a OS
      await tx.vendaItem.create({
        data: {
          vendaId: id,
          produtoId: produto.id,
          descricao: produto.nome,
          quantidade,
          precoUnitario,
          desconto,
          total: precoUnitario.mul(quantidade).mul(UM.minus(desconto)),
        },
      });
      await this.revalidarDescontos(tx, id, quem, antes, desconto);
      await this.recalcular(tx, id);
    });
    return { data: vendaDTO(await this.carregar(this.prisma, id)), message: 'Item adicionado' };
  }

  async atualizarItem(id: string, itemId: string, body: AtualizarVendaItemInput, quem: QuemGrava) {
    await this.prisma.$transaction(async (tx) => {
      const antes = await this.rascunho(tx, id);
      const item = antes.itens.find((i) => i.id === itemId);
      if (!item) throw new NotFoundError('Item não encontrado nesta venda');
      const quantidade = body.quantidade !== undefined ? dec(body.quantidade) : item.quantidade;
      const desconto = body.desconto !== undefined ? dec(body.desconto) : item.desconto;
      await tx.vendaItem.update({
        where: { id: itemId },
        data: { quantidade, desconto, total: item.precoUnitario.mul(quantidade).mul(UM.minus(desconto)) },
      });
      await this.revalidarDescontos(tx, id, quem, antes, body.desconto !== undefined ? desconto : undefined);
      await this.recalcular(tx, id);
    });
    return { data: vendaDTO(await this.carregar(this.prisma, id)), message: 'Item atualizado' };
  }

  async removerItem(id: string, itemId: string) {
    await this.prisma.$transaction(async (tx) => {
      const v = await this.rascunho(tx, id);
      if (!v.itens.some((i) => i.id === itemId)) throw new NotFoundError('Item não encontrado nesta venda');
      await tx.vendaItem.delete({ where: { id: itemId } });
      await this.recalcular(tx, id);
    });
    return { data: vendaDTO(await this.carregar(this.prisma, id)), message: 'Item removido' };
  }

  /**
   * Limites da W1-8 para peças: o desconto do item gravado (`descontoItem`) e o geral contra o limite; o
   * efetivo (item + geral) só é recusado se AUMENTOU além do limite. O dono é livre.
   */
  private async revalidarDescontos(
    tx: Tx,
    id: string,
    quem: QuemGrava,
    antes: { desconto: Prisma.Decimal; itens: Array<{ precoUnitario: Prisma.Decimal; quantidade: Prisma.Decimal; desconto: Prisma.Decimal }> },
    descontoItem?: Prisma.Decimal,
  ) {
    if (podeDescontoAcimaDoLimite(quem)) return;
    const v = await tx.venda.findUniqueOrThrow({ where: { id }, include: { itens: true } });
    const limite = (await limitesEfetivos(tx, quem, v.clienteId)).pecas;
    if (!limite) return;
    if (descontoItem) assegurar(descontoItem, limite, 'em peças');
    if (v.desconto.gt(antes.desconto)) assegurar(v.desconto, limite, 'geral da venda');
    if (v.desconto.isZero()) return;
    const depois = efetivo(v.itens, v.desconto);
    if (depois.toDecimalPlaces(8).gt(efetivo(antes.itens, antes.desconto).toDecimalPlaces(8))) {
      assegurar(depois, limite, 'em peças (efetivo: item + geral)');
    }
  }

  /**
   * Confere cada desconto gravado (itens e geral) contra o limite de peças de quem grava para o cliente
   * da venda — ao trocar o cliente e, como rede de segurança, no FINALIZAR (M1 da rodada 2). Dono é livre.
   *
   * Regra aceita (F2, W1-11): quem tem limite próprio não finaliza nem vincula cliente a uma venda cujo
   * desconto o dono gravou acima do limite dele (422); nesse caso só o dono finaliza.
   */
  private async assegurarGravados(
    tx: Tx,
    quem: QuemGrava,
    clienteId: string | null,
    v: { desconto: Prisma.Decimal; itens: Array<{ desconto: Prisma.Decimal }> },
  ) {
    if (podeDescontoAcimaDoLimite(quem)) return;
    const limite = (await limitesEfetivos(tx, quem, clienteId)).pecas;
    if (!limite) return;
    for (const item of v.itens) {
      if (!item.desconto.isZero()) assegurar(item.desconto, limite, 'em peças');
    }
    if (!v.desconto.isZero()) assegurar(v.desconto, limite, 'geral da venda');
  }

  private async recalcular(tx: Tx, id: string) {
    const v = await tx.venda.findUniqueOrThrow({ where: { id }, include: { itens: true } });
    const bruto = v.itens.reduce((s, i) => s.add(i.total), ZERO);
    await tx.venda.update({
      where: { id },
      data: { totalBruto: centavos(bruto), total: centavos(bruto.mul(UM.minus(v.desconto))) },
    });
  }

  // ---------- Finalizar ----------

  async finalizar(id: string, body: Finalizar, quem: QuemGrava) {
    const dataHoje = hoje();
    await this.prisma.$transaction(async (tx) => {
      // Trava primeiro: duas finalizações simultâneas — a segunda relê FINALIZADA e é recusada.
      await travarVenda(tx, id);
      const v = await tx.venda.findFirst({ where: { id, deletedAt: null }, include: { itens: true } });
      if (!v) throw new NotFoundError('Venda não encontrada');
      if (v.situacao !== 'RASCUNHO') throw new BusinessRuleError('Esta venda já foi finalizada ou cancelada');
      if (v.itens.length === 0 || !v.total.gt(0)) throw new BusinessRuleError('Adicione itens antes de finalizar a venda');
      await this.assegurarGravados(tx, quem, v.clienteId, v);

      const semCliente = !v.clienteId;
      if (semCliente && body.pagamentos.some((p) => p.parcelas > 1)) {
        throw new ValidationError('Venda sem cliente só aceita pagamento à vista: informe o cliente para parcelar');
      }
      const soma = body.pagamentos.reduce((s, p) => s.add(decDeEntrada(p.valor)), ZERO);
      if (!soma.eq(v.total)) {
        throw new BusinessRuleError(`A soma dos pagamentos (${brl(soma)}) precisa ser igual ao total da venda (${brl(v.total)})`);
      }

      const agora = new Date();
      // Estoque: saída com o custo vigente congelado (como a W0-1); insuficiente → mesma regra da OS.
      const estoque = new EstoqueService(tx);
      const custos = new Map(
        (
          await tx.produto.findMany({ where: { id: { in: v.itens.map((i) => i.produtoId) } }, select: { id: true, precoCompra: true } })
        ).map((p) => [p.id, p.precoCompra] as const),
      );
      for (const item of v.itens) {
        await estoque.registrarMovimentacao(
          {
            produtoId: item.produtoId,
            tipo: 'SAIDA',
            quantidade: item.quantidade.toNumber(),
            custo: custos.get(item.produtoId)?.toNumber(),
            motivo: `Venda ${v.numero}`,
          },
          quem.id,
          { vendaId: v.id },
        );
      }

      // Recebimento: mesmas formas, contas e títulos da OS. Sem cliente → baixa imediata.
      for (const p of body.pagamentos) {
        const forma = await tx.formaPagamento.findFirst({ where: { id: p.formaPagamentoId, deletedAt: null } });
        if (!forma || !forma.ativo) throw new BusinessRuleError('Forma de pagamento inexistente ou inativa');
        if (p.parcelas > forma.maxParcelas) {
          throw new BusinessRuleError(`A forma "${forma.nome}" aceita no máximo ${forma.maxParcelas} parcela(s); pedido: ${p.parcelas}`);
        }
        let contaId = forma.contaDestinoId;
        if (p.contaId) {
          const conta = await tx.contaFinanceira.findFirst({ where: { id: p.contaId, deletedAt: null } });
          if (!conta || !conta.ativo) throw new BusinessRuleError('Conta inexistente ou inativa');
          contaId = conta.id;
        }
        const valor = decDeEntrada(p.valor);
        if (valor.mul(100).lt(p.parcelas)) {
          throw new BusinessRuleError(`Não dá para dividir ${brl(valor)} em ${p.parcelas} parcelas`);
        }
        await criarPagamentoComTitulos(tx, {
          dono: { vendaId: v.id },
          clienteId: v.clienteId,
          forma,
          contaId,
          valor,
          parcelas: p.parcelas,
          efetuadoEm: dataHoje,
          observacoes: `Venda ${v.numero}`,
          userId: quem.id,
          baixaImediata: semCliente,
          baixaEm: agora,
        });
      }

      // Comissão do vendedor sobre o total (D-W111-6; "quando nasce" é decisão pendente — W2-8).
      const funcionario = v.responsavelId
        ? (await tx.usuario.findUnique({ where: { id: v.responsavelId }, select: { funcionario: true } }))?.funcionario
        : null;
      const comissionado = funcionario && !funcionario.deletedAt ? funcionario : null;
      if (comissionado) {
        const percentual = comissionado.tipoComissao === 'PERCENTUAL' ? (comissionado.percentualComissao ?? ZERO) : null;
        const valorFixo = comissionado.tipoComissao === 'VALOR_FIXO' ? (comissionado.valorComissao ?? ZERO) : null;
        await tx.comissao.create({
          data: {
            vendaId: v.id,
            funcionarioId: comissionado.id,
            tipo: comissionado.tipoComissao,
            percentual,
            valorFixo,
            base: v.total,
            valorCalculado: percentual ? centavos(v.total.mul(percentual)) : (valorFixo ?? ZERO),
          },
        });
      }

      await tx.venda.update({
        where: { id },
        data: {
          situacao: 'FINALIZADA',
          funcionarioId: comissionado?.id ?? null,
          finalizadaEm: agora,
          finalizadaPor: quem.id,
          updatedBy: quem.id,
        },
      });
    });
    return { data: vendaDTO(await this.carregar(this.prisma, id)), message: 'Venda finalizada' };
  }

  // ---------- Cancelar ----------

  async cancelar(id: string, body: CancelarVendaInput, quem: QuemGrava) {
    await this.prisma.$transaction(async (tx) => {
      await travarVenda(tx, id);
      const v = await tx.venda.findFirst({ where: { id, deletedAt: null } });
      if (!v) throw new NotFoundError('Venda não encontrada');
      if (v.situacao === 'RASCUNHO') throw new BusinessRuleError('Rascunho não se cancela: exclua a venda');
      if (v.situacao === 'CANCELADA') throw new BusinessRuleError('Esta venda já está cancelada');

      // Baixas do próprio ato da venda (à vista/baixa automática) nascem com created_at = finalizada_em e são
      // estornadas aqui; qualquer baixa posterior (contas a receber) bloqueia o cancelamento.
      const baixaPosterior = await tx.baixaTitulo.count({
        where: { estornadaEm: null, titulo: { vendaId: id }, createdAt: { gt: v.finalizadaEm! } },
      });
      if (baixaPosterior > 0) {
        throw new BusinessRuleError('Venda com título já baixado em contas a receber: estorne a baixa antes de cancelar');
      }

      const agora = new Date();
      await tx.pagamentoOs.updateMany({
        where: { vendaId: id, status: 'ATIVO' },
        data: { status: 'ESTORNADO', estornadoEm: agora, estornadoPor: quem.id, motivoEstorno: 'Venda cancelada' },
      });
      await tx.baixaTitulo.updateMany({ where: { estornadaEm: null, titulo: { vendaId: id } }, data: { estornadaEm: agora } });
      await tx.tituloReceber.updateMany({ where: { vendaId: id }, data: { situacao: 'CANCELADO' } });

      // Estoque volta com o mesmo custo da saída (entrada de estorno ligada à venda).
      const estoque = new EstoqueService(tx);
      const saidas = await tx.movimentacaoEstoque.findMany({ where: { vendaId: id, tipo: 'SAIDA' } });
      for (const s of saidas) {
        await estoque.registrarMovimentacao(
          {
            produtoId: s.produtoId,
            tipo: 'ENTRADA',
            quantidade: s.quantidade.toNumber(),
            custo: s.custo?.toNumber(),
            motivo: `Cancelamento da venda ${v.numero}`,
          },
          quem.id,
          { vendaId: id },
        );
      }

      await tx.comissao.deleteMany({ where: { vendaId: id } });
      await tx.venda.update({
        where: { id },
        data: {
          situacao: 'CANCELADA',
          canceladaEm: agora,
          canceladaPor: quem.id,
          motivoCancelamento: body.motivo ?? null,
          updatedBy: quem.id,
        },
      });
    });
    return { data: vendaDTO(await this.carregar(this.prisma, id)), message: 'Venda cancelada' };
  }
}
