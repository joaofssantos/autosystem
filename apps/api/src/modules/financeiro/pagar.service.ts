import type { BaixaPagar, Prisma, PrismaClient, SituacaoTitulo } from '@prisma/client';
import {
  buildMeta,
  MAX_OCORRENCIAS,
  OCORRENCIAS_FUTURAS,
  type BaixaPagarDTO,
  type BaixarTituloPagarSchema,
  type CancelarTituloPagarSchema,
  type EditarTituloPagarSchema,
  type LancarDespesaSchema,
  type ListarTitulosPagarQuerySchema,
  type ResumoTitulosPagarDTO,
  type StatusTitulo,
  type TituloPagarDTO,
} from '@oficina/shared';
import type { z } from 'zod';

import { BusinessRuleError, NotFoundError } from '../../lib/errors.js';
import { brl, centavos, dec, decDeEntrada, deDate, fmt, hoje, paraDate } from './financeiro.money.js';
import { statusTitulo } from './financeiro.service.js';
import { dividirComRestoNaUltima, vencimentoDaOcorrencia } from './pagar.datas.js';

type LancarBody = z.infer<typeof LancarDespesaSchema>;
type EditarBody = z.infer<typeof EditarTituloPagarSchema>;
type CancelarBody = z.infer<typeof CancelarTituloPagarSchema>;
type BaixarBody = z.infer<typeof BaixarTituloPagarSchema>;
type ListarQuery = z.infer<typeof ListarTitulosPagarQuerySchema>;

type Tx = Prisma.TransactionClient;
type DbClient = Tx | PrismaClient;

const ZERO = dec(0);
/** Trava de segurança: ocorrências já vencidas geradas de uma vez (início muito no passado). */
const MAX_TITULOS_POR_LANCAMENTO = 600;

const INCLUDE_TITULO = {
  categoria: { select: { id: true, titulo: true, cor: true } },
  lancamento: {
    select: { modo: true, totalParcelas: true, observacoes: true, fornecedor: { select: { id: true, nome: true } } },
  },
  baixas: { orderBy: { createdAt: 'asc' } },
} satisfies Prisma.TituloPagarInclude;

type TituloCompleto = Prisma.TituloPagarGetPayload<{ include: typeof INCLUDE_TITULO }>;

function baixaDTO(b: BaixaPagar): BaixaPagarDTO {
  return {
    id: b.id,
    tituloId: b.tituloId,
    contaId: b.contaId,
    valor: fmt(b.valor),
    ajuste: fmt(b.ajuste),
    totalPago: fmt(b.valor.add(b.ajuste)),
    dataPagamento: deDate(b.dataPagamento),
    observacoes: b.observacoes,
    estornadaEm: b.estornadaEm ? b.estornadaEm.toISOString() : null,
  };
}

function tituloDTO(t: TituloCompleto, dataHoje: string): TituloPagarDTO {
  return {
    id: t.id,
    lancamentoId: t.lancamentoId,
    descricao: t.descricao,
    numeroParcela: t.numeroParcela,
    totalParcelas: t.lancamento.totalParcelas,
    modo: t.lancamento.modo,
    valor: fmt(t.valor),
    valorPago: fmt(t.valorPago),
    valorAberto: fmt(t.situacao === 'ABERTO' ? t.valor.minus(t.valorPago) : ZERO),
    vencimento: deDate(t.vencimento),
    dataCompetencia: deDate(t.dataCompetencia),
    pagoEm: t.pagoEm ? deDate(t.pagoEm) : null,
    situacao: t.situacao,
    status: statusTitulo(t, dataHoje),
    categoria: t.categoria,
    fornecedor: t.lancamento.fornecedor,
    contaId: t.contaId,
    formaPagamentoId: t.formaPagamentoId,
    observacoes: t.lancamento.observacoes,
    baixas: t.baixas.map(baixaDTO),
  };
}

// ---------- Travas ----------
// Ordem em todo o módulo: lançamento → título. A baixa e o estorno travam só o título.

async function travarLancamento(tx: Tx, id: string) {
  await tx.$queryRaw`SELECT id FROM despesas_lancamentos WHERE id = ${id} FOR UPDATE`;
}

async function travarTituloPagar(tx: Tx, id: string) {
  await tx.$queryRaw`SELECT id FROM titulos_pagar WHERE id = ${id} FOR UPDATE`;
}

async function travarTitulosDoLancamento(tx: Tx, lancamentoId: string) {
  await tx.$queryRaw`SELECT id FROM titulos_pagar WHERE lancamento_id = ${lancamentoId} ORDER BY numero_parcela FOR UPDATE`;
}

// ---------- Validações de referência ----------

export async function categoriaDeDespesa(db: DbClient, id: string) {
  const c = await db.categoriaFinanceira.findFirst({ where: { id, deletedAt: null } });
  if (!c || !c.ativa) throw new BusinessRuleError('Categoria inexistente ou inativa');
  if (c.tipo !== 'DESPESA') throw new BusinessRuleError('Escolha uma categoria de despesa');
}

async function contaAtiva(db: DbClient, id: string) {
  const c = await db.contaFinanceira.findFirst({ where: { id, deletedAt: null } });
  if (!c || !c.ativo) throw new BusinessRuleError('Conta inexistente ou inativa');
}

async function formaAtiva(db: DbClient, id: string) {
  const f = await db.formaPagamento.findFirst({ where: { id, deletedAt: null } });
  if (!f || !f.ativo) throw new BusinessRuleError('Forma de pagamento inexistente ou inativa');
}

// ---------- Recorrência ----------

/**
 * Completa as ocorrências de um lançamento recorrente. Idempotente: com fim, cria só o que falta até o total;
 * sem fim, mantém OCORRENCIAS_FUTURAS com vencimento >= hoje. Chamar dentro de transação com o lançamento travado.
 * Os valores vêm do lançamento (modelo), que "esta e as seguintes" atualiza.
 */
async function completarOcorrencias(tx: Tx, lancamentoId: string, dataHoje: string) {
  const l = await tx.despesaLancamento.findUniqueOrThrow({ where: { id: lancamentoId } });
  if (l.modo !== 'RECORRENTE' || !l.intervalo || l.encerradoEm) return 0;

  const inicio = deDate(l.primeiroVencimento);
  const maior = await tx.tituloPagar.aggregate({ where: { lancamentoId }, _max: { numeroParcela: true } });
  let n = maior._max.numeroParcela ?? 0;
  let futuras = await tx.tituloPagar.count({ where: { lancamentoId, vencimento: { gte: paraDate(dataHoje) } } });

  // Competência acompanha o deslocamento do vencimento (mesma distância da 1ª ocorrência).
  const competenciaInicial = deDate(l.dataCompetencia);
  const novos: Prisma.TituloPagarCreateManyInput[] = [];
  const falta = () => (l.totalParcelas ? n < l.totalParcelas : futuras < OCORRENCIAS_FUTURAS);
  while (falta() && novos.length < MAX_TITULOS_POR_LANCAMENTO) {
    n += 1;
    const vencimento = vencimentoDaOcorrencia(inicio, l.intervalo, n);
    if (vencimento >= dataHoje) futuras += 1;
    novos.push({
      lancamentoId,
      numeroParcela: n,
      descricao: l.descricao,
      categoriaId: l.categoriaId,
      contaId: l.contaId,
      formaPagamentoId: l.formaPagamentoId,
      valor: l.valor,
      vencimento: paraDate(vencimento),
      dataCompetencia: paraDate(vencimentoDaOcorrencia(competenciaInicial, l.intervalo, n)),
    });
  }
  if (novos.length) await tx.tituloPagar.createMany({ data: novos });
  return novos.length;
}

/** Job/ação: gera as próximas ocorrências de todas as recorrências sem fim. Pode rodar quantas vezes for. */
export async function gerarRecorrencias(prisma: PrismaClient, dataHoje = hoje()) {
  const abertas = await prisma.despesaLancamento.findMany({
    where: { modo: 'RECORRENTE', totalParcelas: null, encerradoEm: null },
    select: { id: true },
  });
  let geradas = 0;
  for (const { id } of abertas) {
    geradas += await prisma.$transaction(async (tx) => {
      await travarLancamento(tx, id);
      return completarOcorrencias(tx, id, dataHoje);
    });
  }
  return geradas;
}

/** Quantidade de ocorrências quando há fim (por quantidade ou data); null = sem fim. */
function totalDaRecorrencia(body: LancarBody): number | null {
  if (body.quantidade) return body.quantidade;
  if (!body.dataFim) return null;
  let n = 0;
  while (n <= MAX_OCORRENCIAS && vencimentoDaOcorrencia(body.vencimento, body.intervalo!, n + 1) <= body.dataFim) n += 1;
  if (n > MAX_OCORRENCIAS) {
    throw new BusinessRuleError(`A recorrência passa de ${MAX_OCORRENCIAS} ocorrências; reduza o período ou deixe sem data final`);
  }
  return n;
}

export class PagarService {
  constructor(private prisma: PrismaClient) {}

  async lancar(body: LancarBody, userId: string) {
    const dataHoje = hoje();
    const total =
      body.modo === 'AVISTA' ? 1 : body.modo === 'PARCELADO' ? body.parcelas! : totalDaRecorrencia(body);

    const id = await this.prisma.$transaction(async (tx) => {
      await categoriaDeDespesa(tx, body.categoriaId);
      if (body.contaId) await contaAtiva(tx, body.contaId);
      if (body.formaPagamentoId) await formaAtiva(tx, body.formaPagamentoId);
      if (body.fornecedorId) {
        const f = await tx.fornecedor.findFirst({ where: { id: body.fornecedorId, deletedAt: null } });
        if (!f) throw new BusinessRuleError('Fornecedor inexistente');
      }

      const valor = decDeEntrada(body.valor);
      const l = await tx.despesaLancamento.create({
        data: {
          descricao: body.descricao,
          fornecedorId: body.fornecedorId ?? null,
          categoriaId: body.categoriaId,
          contaId: body.contaId ?? null,
          formaPagamentoId: body.formaPagamentoId ?? null,
          valor,
          dataCompetencia: paraDate(body.dataCompetencia),
          primeiroVencimento: paraDate(body.vencimento),
          observacoes: body.observacoes ?? null,
          modo: body.modo,
          totalParcelas: total,
          intervalo: body.modo === 'RECORRENTE' ? body.intervalo : null,
          createdBy: userId,
        },
      });

      if (body.modo === 'RECORRENTE') {
        await completarOcorrencias(tx, l.id, dataHoje);
      } else {
        const partes = dividirComRestoNaUltima(valor, total!);
        await tx.tituloPagar.createMany({
          data: partes.map((parte, i) => ({
            lancamentoId: l.id,
            numeroParcela: i + 1,
            descricao: l.descricao,
            categoriaId: l.categoriaId,
            contaId: l.contaId,
            formaPagamentoId: l.formaPagamentoId,
            valor: parte,
            vencimento: paraDate(vencimentoDaOcorrencia(body.vencimento, 'MENSAL', i + 1)),
            dataCompetencia: l.dataCompetencia,
          })),
        });
      }
      return l.id;
    });

    const titulos = await this.prisma.tituloPagar.findMany({
      where: { lancamentoId: id },
      orderBy: { numeroParcela: 'asc' },
      include: INCLUDE_TITULO,
    });
    return {
      data: { id, modo: body.modo, titulos: titulos.map((t) => tituloDTO(t, dataHoje)) },
      message: 'Despesa lançada',
    };
  }

  async detalhar(id: string) {
    const t = await this.prisma.tituloPagar.findUnique({ where: { id }, include: INCLUDE_TITULO });
    if (!t) throw new NotFoundError('Título não encontrado');
    return { data: tituloDTO(t, hoje()) };
  }

  private async idLancamento(tituloId: string) {
    const t = await this.prisma.tituloPagar.findUnique({ where: { id: tituloId }, select: { lancamentoId: true } });
    if (!t) throw new NotFoundError('Título não encontrado');
    return t.lancamentoId;
  }

  /** Trava e devolve o título alvo + as parcelas atingidas pelo escopo que ainda podem mudar. */
  private async alvosDoEscopo(tx: Tx, tituloId: string, lancamentoId: string, escopo: EditarBody['escopo']) {
    await travarLancamento(tx, lancamentoId);
    await travarTitulosDoLancamento(tx, lancamentoId);
    const titulo = await tx.tituloPagar.findUniqueOrThrow({ where: { id: tituloId }, include: { lancamento: true } });
    if (escopo === 'ESTA_E_SEGUINTES' && titulo.lancamento.modo !== 'RECORRENTE') {
      throw new BusinessRuleError('"Esta e as seguintes" só vale para despesas recorrentes');
    }
    if (titulo.situacao === 'CANCELADO') throw new BusinessRuleError('Parcela cancelada');
    if (titulo.situacao === 'PAGO' || titulo.valorPago.gt(0)) {
      throw new BusinessRuleError('Parcela com baixa não pode ser alterada: estorne a baixa antes');
    }
    // Das seguintes, só as abertas sem nenhuma baixa; pagas (total ou parcialmente) ficam como estão.
    const ids =
      escopo === 'ESTA'
        ? [tituloId]
        : (
            await tx.tituloPagar.findMany({
              where: { lancamentoId, numeroParcela: { gte: titulo.numeroParcela }, situacao: 'ABERTO', valorPago: 0 },
              select: { id: true },
            })
          ).map((t) => t.id);
    return { titulo, ids };
  }

  async editar(tituloId: string, body: EditarBody, userId: string) {
    const lancamentoId = await this.idLancamento(tituloId);
    if (body.escopo === 'ESTA_E_SEGUINTES' && body.vencimento) {
      throw new BusinessRuleError('O vencimento só pode ser alterado parcela por parcela ("só esta")');
    }
    await this.prisma.$transaction(async (tx) => {
      const { ids } = await this.alvosDoEscopo(tx, tituloId, lancamentoId, body.escopo);
      if (body.categoriaId) await categoriaDeDespesa(tx, body.categoriaId);
      if (body.contaId) await contaAtiva(tx, body.contaId);
      if (body.formaPagamentoId) await formaAtiva(tx, body.formaPagamentoId);

      const campos = {
        ...(body.descricao !== undefined ? { descricao: body.descricao } : {}),
        ...(body.valor !== undefined ? { valor: decDeEntrada(body.valor) } : {}),
        ...(body.categoriaId !== undefined ? { categoriaId: body.categoriaId } : {}),
        ...(body.contaId !== undefined ? { contaId: body.contaId } : {}),
        ...(body.formaPagamentoId !== undefined ? { formaPagamentoId: body.formaPagamentoId } : {}),
      };
      await tx.tituloPagar.updateMany({
        where: { id: { in: ids } },
        data: { ...campos, ...(body.vencimento ? { vencimento: paraDate(body.vencimento) } : {}), updatedBy: userId },
      });
      if (body.escopo === 'ESTA_E_SEGUINTES') {
        await tx.despesaLancamento.update({ where: { id: lancamentoId }, data: { ...campos, updatedBy: userId } });
      }
    });
    return { ...(await this.detalhar(tituloId)), message: 'Parcela atualizada' };
  }

  async cancelar(tituloId: string, body: CancelarBody, userId: string) {
    const lancamentoId = await this.idLancamento(tituloId);
    await this.prisma.$transaction(async (tx) => {
      const { ids } = await this.alvosDoEscopo(tx, tituloId, lancamentoId, body.escopo);
      await tx.tituloPagar.updateMany({ where: { id: { in: ids } }, data: { situacao: 'CANCELADO', updatedBy: userId } });
      if (body.escopo === 'ESTA_E_SEGUINTES') {
        await tx.despesaLancamento.update({
          where: { id: lancamentoId },
          data: { encerradoEm: new Date(), updatedBy: userId },
        });
      }
    });
    return { ...(await this.detalhar(tituloId)), message: 'Parcela cancelada' };
  }

  async baixar(tituloId: string, body: BaixarBody, userId: string) {
    await this.idLancamento(tituloId);
    const dataHoje = hoje();
    const baixa = await this.prisma.$transaction(async (tx) => {
      await travarTituloPagar(tx, tituloId);
      const titulo = await tx.tituloPagar.findUniqueOrThrow({ where: { id: tituloId } });
      if (titulo.situacao === 'PAGO') throw new BusinessRuleError('Título já está pago');
      if (titulo.situacao === 'CANCELADO') throw new BusinessRuleError('Título cancelado');

      const aberto = titulo.valor.minus(titulo.valorPago);
      const valor = body.valor !== undefined ? decDeEntrada(body.valor) : aberto;
      if (valor.gt(aberto)) {
        throw new BusinessRuleError(`Valor da baixa (${brl(valor)}) maior que o valor em aberto (${brl(aberto)})`);
      }
      const ajuste = centavos(dec(body.ajuste.toFixed(2)));
      if (valor.add(ajuste).lt(0)) throw new BusinessRuleError('O desconto não pode ser maior que o valor da baixa');
      if (body.contaId) await contaAtiva(tx, body.contaId);

      const dataPagamento = paraDate(body.dataPagamento ?? dataHoje);
      const criada = await tx.baixaPagar.create({
        data: {
          tituloId,
          contaId: body.contaId ?? titulo.contaId,
          valor,
          ajuste,
          dataPagamento,
          observacoes: body.observacoes ?? null,
          createdBy: userId,
        },
      });
      const valorPago = titulo.valorPago.add(valor);
      await tx.tituloPagar.update({
        where: { id: tituloId },
        data: { valorPago, ...(valorPago.gte(titulo.valor) ? { situacao: 'PAGO' as const, pagoEm: dataPagamento } : {}) },
      });
      return criada;
    });
    return { data: { baixa: baixaDTO(baixa), titulo: (await this.detalhar(tituloId)).data }, message: 'Baixa registrada' };
  }

  async estornarBaixa(baixaId: string, userId: string) {
    const alvo = await this.prisma.baixaPagar.findUnique({ where: { id: baixaId }, select: { tituloId: true } });
    if (!alvo) throw new NotFoundError('Baixa não encontrada');
    await this.prisma.$transaction(async (tx) => {
      await travarTituloPagar(tx, alvo.tituloId);
      const baixa = await tx.baixaPagar.findUniqueOrThrow({ where: { id: baixaId }, include: { titulo: true } });
      if (baixa.estornadaEm) throw new BusinessRuleError('Esta baixa já foi estornada');
      await tx.baixaPagar.update({ where: { id: baixaId }, data: { estornadaEm: new Date(), estornadaPor: userId } });
      await tx.tituloPagar.update({
        where: { id: alvo.tituloId },
        data: { valorPago: baixa.titulo.valorPago.minus(baixa.valor), situacao: 'ABERTO', pagoEm: null },
      });
    });
    return { ...(await this.detalhar(alvo.tituloId)), message: 'Baixa estornada' };
  }

  private filtroStatus(status: StatusTitulo | undefined, dataHoje: string): Prisma.TituloPagarWhereInput {
    const d = paraDate(dataHoje);
    const aberto: SituacaoTitulo = 'ABERTO';
    switch (status) {
      case 'PAGO':
        return { situacao: 'PAGO' };
      case 'CANCELADO':
        return { situacao: 'CANCELADO' };
      case 'ATRASADO':
        return { situacao: aberto, vencimento: { lt: d } };
      case 'A_VENCER':
        return { situacao: aberto, vencimento: { gte: d } };
      default:
        return {};
    }
  }

  async listar(params: ListarQuery) {
    const dataHoje = hoje();
    const base: Prisma.TituloPagarWhereInput[] = [];
    if (params.lancamentoId) base.push({ lancamentoId: params.lancamentoId });
    if (params.categoriaId) base.push({ categoriaId: params.categoriaId });
    if (params.fornecedorId) base.push({ lancamento: { fornecedorId: params.fornecedorId } });
    if (params.de) base.push({ vencimento: { gte: paraDate(params.de) } });
    if (params.ate) base.push({ vencimento: { lte: paraDate(params.ate) } });
    const where: Prisma.TituloPagarWhereInput = { AND: [...base, this.filtroStatus(params.status, dataHoje)] };

    const soma = (extra: Prisma.TituloPagarWhereInput) =>
      this.prisma.tituloPagar.aggregate({ where: { AND: [...base, extra] }, _sum: { valor: true, valorPago: true } });

    const [total, data, aVencer, atrasado, pago] = await Promise.all([
      this.prisma.tituloPagar.count({ where }),
      this.prisma.tituloPagar.findMany({
        where,
        orderBy: [{ vencimento: 'asc' }, { numeroParcela: 'asc' }, { id: 'asc' }],
        skip: (params.page - 1) * params.pageSize,
        take: params.pageSize,
        include: INCLUDE_TITULO,
      }),
      soma(this.filtroStatus('A_VENCER', dataHoje)),
      soma(this.filtroStatus('ATRASADO', dataHoje)),
      soma({ situacao: { not: 'CANCELADO' } }),
    ]);
    const aberto = (a: typeof aVencer) => (a._sum.valor ?? ZERO).minus(a._sum.valorPago ?? ZERO);
    const resumo: ResumoTitulosPagarDTO = {
      aVencer: fmt(aberto(aVencer)),
      atrasado: fmt(aberto(atrasado)),
      pago: fmt(pago._sum.valorPago ?? ZERO),
    };
    return {
      data: data.map((t) => tituloDTO(t, dataHoje)),
      meta: buildMeta(total, params.page, params.pageSize),
      resumo,
    };
  }
}
