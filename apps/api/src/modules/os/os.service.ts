import { Prisma, type PrismaClient, type StatusOs, type TipoOsItem } from '@prisma/client';
import { buildMeta, hasPermission, origemDaPeca, type OrigemPeca, type Role } from '@oficina/shared';

import { BusinessRuleError, ConflictError, NotFoundError, ValidationError } from '../../lib/errors.js';
import { EstoqueService } from '../estoque/estoque.service.js';
import { PatioService } from '../patio/patio.service.js';
import { NotificacaoService, buscarUsuariosPorRoles } from '../notificacoes/notificacoes.service.js';
import { valorAtrasadoCliente } from '../financeiro/financeiro.service.js';
import { brl } from '../financeiro/financeiro.money.js';
import { contarPagamentosAtivos, travarOs } from './os.lock.js';
import { gerarPreventivasNaEntrega } from '../preventiva/preventiva.service.js';
import {
  assegurarDescontoGeral,
  assegurarDescontoItem,
  comTetoEfetivo,
  limitesEfetivos,
  type QuemGrava,
} from '../descontos/limites.service.js';
import type {
  AdicionarItemBody,
  AlocarVagaBody,
  AtualizarGrupoBody,
  AtualizarItemBody,
  InformarCustoItemBody,
  AtualizarOsBody,
  CriarOsBody,
  GrupoBody,
  ListarOsQuery,
  TransitarStatusBody,
} from './os.schema.js';

function toDecimal(value: number) {
  return new Prisma.Decimal(value);
}

function computeItemTotal(params: {
  tipo: TipoOsItem;
  precoUnitario: Prisma.Decimal;
  quantidade: Prisma.Decimal;
  desconto: Prisma.Decimal;
  fornecidoPeloCliente: boolean;
}) {
  if (params.tipo === 'PECA' && params.fornecidoPeloCliente) {
    return toDecimal(0);
  }
  const oneMinusDiscount = toDecimal(1).minus(params.desconto);
  return params.precoUnitario.mul(params.quantidade).mul(oneMinusDiscount);
}

const FORNECEDOR_ITEM = { select: { id: true, nome: true } } as const;

const veCusto = (quem: QuemGrava) => hasPermission(quem.role as Role, 'custo:ver');

/** W3-A: preço (já com desconto) abaixo do custo da compra → aviso, nunca bloqueio. Só para quem vê custo. */
function avisosDoItem(item: { origem: OrigemPeca | null; precoUnitario: Prisma.Decimal; desconto: Prisma.Decimal; custoUnitario: Prisma.Decimal | null }, quem: QuemGrava) {
  if (!veCusto(quem) || item.origem !== 'COMPRA_OS' || item.custoUnitario === null) return {};
  const precoLiquido = item.precoUnitario.mul(toDecimal(1).minus(item.desconto));
  if (precoLiquido.gte(item.custoUnitario)) return {};
  return { avisos: [{ codigo: 'PRECO_ABAIXO_CUSTO', mensagem: 'O preço de venda está abaixo do custo desta peça.' }] };
}

/** Fornecedor da compra: ativo e do mesmo tenant (a conexão já é do schema do tenant); senão 400. */
async function assegurarFornecedor(tx: Prisma.TransactionClient, fornecedorId: string, gravado?: string | null) {
  // N2 (W3-A): manter o fornecedor que já está gravado no item é sempre válido, mesmo inativo (o histórico não some).
  if (gravado && fornecedorId === gravado) return;
  const f = await tx.fornecedor.findFirst({ where: { id: fornecedorId, deletedAt: null, ativo: true }, select: { id: true } });
  if (!f) throw new ValidationError('Fornecedor não encontrado ou inativo');
}

/**
 * W3-B: tipo de OS escolhido deve ser ativo e do tenant (a conexão já é do schema dele). Reenviar o tipo que a OS
 * já tem é sempre válido — mesmo inativo — para não travar a edição de outros dados de uma OS antiga (D-W3B-2).
 */
async function assegurarTipoOs(tx: Prisma.TransactionClient, tipoOsId: string, gravado?: string | null) {
  if (gravado && tipoOsId === gravado) return;
  const t = await tx.tipoOs.findFirst({ where: { id: tipoOsId, deletedAt: null, ativo: true }, select: { id: true } });
  if (!t) throw new ValidationError('Tipo de OS não encontrado ou inativo');
}

const TIPO_OS_RESUMO = { select: { id: true, nome: true, ativo: true } } as const;

type NextOsNumberResult = { numero: string; seq: number };
type DbClient = Prisma.TransactionClient | PrismaClient;

export class OsService {
  constructor(private prisma: PrismaClient) {}

  private validarTransicao(atual: StatusOs, novo: StatusOs) {
    const transicoes: Record<StatusOs, StatusOs[]> = {
      ABERTA: ['AGUARDANDO_APROVACAO', 'APROVADA', 'EM_EXECUCAO', 'CANCELADA'],
      AGUARDANDO_APROVACAO: ['APROVADA', 'CANCELADA'],
      APROVADA: ['EM_EXECUCAO', 'CANCELADA'],
      EM_EXECUCAO: ['AGUARDANDO_PECA', 'PRONTA', 'CANCELADA'],
      AGUARDANDO_PECA: ['EM_EXECUCAO', 'CANCELADA'],
      // PRONTA → EM_EXECUCAO: reabrir a OS finalizada (remove a comissão — D-FIN-1).
      PRONTA: ['ENTREGUE', 'CANCELADA', 'EM_EXECUCAO'],
      ENTREGUE: [],
      CANCELADA: [],
    };

    if (!transicoes[atual].includes(novo)) {
      throw new BusinessRuleError(`Transição inválida: ${atual} → ${novo}`);
    }
  }

  private async nextOsNumero(tx: DbClient): Promise<NextOsNumberResult> {
    // tx pode ser PrismaClient ou TransactionClient
    await tx.sequencia.upsert({
      where: { chave: 'os_numero' },
      create: { chave: 'os_numero', valor: 0 },
      update: {},
    });

    const updated = await tx.sequencia.update({
      where: { chave: 'os_numero' },
      data: { valor: { increment: 1 } },
    });

    const seq = updated.valor;
    const numero = `OS-${String(seq).padStart(4, '0')}`;
    return { numero, seq };
  }

  async listar(params: ListarOsQuery) {
    const from = params.from ? new Date(params.from) : undefined;
    const to = params.to ? new Date(params.to) : undefined;

    const where = {
      deletedAt: null,
      ...(params.status ? { status: params.status } : {}),
      ...(params.clienteId ? { clienteId: params.clienteId } : {}),
      ...(params.veiculoId ? { veiculoId: params.veiculoId } : {}),
      ...(params.prioridade ? { prioridade: true } : {}),
      ...(params.semVaga
        ? { status: params.status ?? { notIn: ['ENTREGUE', 'CANCELADA'] as StatusOs[] }, alocacoes: { none: { ativa: true } } }
        : {}),
      ...(params.tipoOsId ? { tipoOsId: params.tipoOsId === 'sem-tipo' ? null : params.tipoOsId } : {}),
      ...(params.search
        ? {
            OR: [
              { controleInterno: { contains: params.search, mode: 'insensitive' as const } },
              { numero: { contains: params.search, mode: 'insensitive' as const } },
            ],
          }
        : {}),
      ...(from || to
        ? {
            createdAt: {
              ...(from ? { gte: from } : {}),
              ...(to ? { lt: to } : {}),
            },
          }
        : {}),
    } satisfies Prisma.OrdemServicoWhereInput;

    const [total, data] = await Promise.all([
      this.prisma.ordemServico.count({ where }),
      this.prisma.ordemServico.findMany({
        where,
        // W3-B: prioritárias primeiro; dentro de cada grupo a ordem de sempre (mais nova primeiro). `id` desempata:
        // sem ele, linhas com o mesmo createdAt poderiam repetir/sumir entre páginas.
        orderBy: [{ prioridade: 'desc' }, { createdAt: 'desc' }, { id: 'desc' }],
        skip: (params.page - 1) * params.pageSize,
        take: params.pageSize,
        include: {
          tipoOs: { select: { id: true, nome: true } },
          cliente: { select: { id: true, nome: true } },
          veiculo: { select: { id: true, placa: true, marca: true, modelo: true } },
        },
      }),
    ]);

    return { data, meta: buildMeta(total, params.page, params.pageSize) };
  }

  async buscarPorId(id: string) {
    const os = await this.prisma.ordemServico.findFirst({
      where: { id, deletedAt: null },
      include: {
        tipoOs: TIPO_OS_RESUMO,
        cliente: true,
        veiculo: true,
        grupos: { orderBy: { ordem: 'asc' } },
        itens: { orderBy: { createdAt: 'asc' }, include: { fornecedor: FORNECEDOR_ITEM } },
        checklist: true,
        alocacoes: { where: { ativa: true }, orderBy: { inicio: 'desc' }, take: 1, include: { vaga: true, funcionario: true } },
      },
    });
    if (!os) throw new NotFoundError('OS não encontrada');
    return { data: os };
  }

  async buscarPorNumero(numero: string) {
    const os = await this.prisma.ordemServico.findFirst({ where: { numero, deletedAt: null } });
    if (!os) throw new NotFoundError('OS não encontrada');
    return { data: os };
  }

  /** Bloqueio opcional por inadimplência (configurado no cliente): atraso ACIMA do limite → 422. */
  private async verificarInadimplencia(clienteId: string, db: DbClient) {
    const cliente = await db.cliente.findFirst({
      where: { id: clienteId, deletedAt: null },
      select: { bloqueioInadimplencia: true, limiteInadimplencia: true },
    });
    if (!cliente?.bloqueioInadimplencia) return;
    const atrasado = await valorAtrasadoCliente(db, clienteId);
    if (atrasado.gt(cliente.limiteInadimplencia)) {
      throw new BusinessRuleError(
        `Não é possível criar a OS: o cliente está inadimplente em ${brl(atrasado)}, ` +
          `acima do limite de ${brl(cliente.limiteInadimplencia)}. Receba os títulos em atraso ou ajuste o limite no cadastro do cliente.`,
      );
    }
  }

  /**
   * Desconto e itens mexem no total (receita). Depois da entrega ou com pagamento lançado, o total fica
   * congelado: 422 com mensagem clara. Chamado com a OS já travada.
   */
  private async assegurarTotalEditavel(tx: DbClient, os: { id: string; status: StatusOs; faturadaEm: Date | null }) {
    if (os.status === 'ENTREGUE') {
      throw new BusinessRuleError('OS entregue: desconto e itens não podem mais ser alterados');
    }
    if (os.faturadaEm) {
      throw new BusinessRuleError('OS faturada: estorne o faturamento antes de alterar desconto ou itens');
    }
    if ((await contarPagamentosAtivos(tx, os.id)) > 0) {
      throw new BusinessRuleError(
        'OS com pagamento lançado: estorne os pagamentos antes de alterar desconto ou itens',
      );
    }
  }

  /** (Re)gera as comissões da OS a partir dos itens de mão de obra atuais — idempotente (D-FIN-1). */
  private async gerarComissoes(tx: DbClient, osId: string) {
    await tx.comissao.deleteMany({ where: { ordemServicoId: osId } });

    const maoObraItens = await tx.osItem.findMany({
      where: { ordemServicoId: osId, aprovado: true, tipo: 'MAO_OBRA', funcionarioId: { not: null } },
    });
    for (const item of maoObraItens) {
      const funcionario = await tx.funcionario.findFirst({
        where: { id: item.funcionarioId!, deletedAt: null },
      });
      if (!funcionario) continue;

      // Base = valor do item de mão de obra; o desconto geral da OS (OrdemServico.desconto) não reduz.
      const base = item.total;
      if (funcionario.tipoComissao === 'PERCENTUAL') {
        const perc = funcionario.percentualComissao ?? toDecimal(0);
        await tx.comissao.create({
          data: {
            ordemServicoId: osId,
            osItemId: item.id,
            funcionarioId: funcionario.id,
            tipo: 'PERCENTUAL',
            percentual: perc,
            valorFixo: null,
            base,
            valorCalculado: base.mul(perc),
          },
        });
      } else {
        const fixo = funcionario.valorComissao ?? toDecimal(0);
        await tx.comissao.create({
          data: {
            ordemServicoId: osId,
            osItemId: item.id,
            funcionarioId: funcionario.id,
            tipo: 'VALOR_FIXO',
            percentual: null,
            valorFixo: fixo,
            base,
            valorCalculado: fixo,
          },
        });
      }
    }
  }

  /** Trava a OS e revalida a transição com o status atual (evita duas transições concorrentes). */
  private async travarParaTransicao(tx: DbClient, osId: string, novo: StatusOs) {
    await travarOs(tx, osId);
    const atual = await tx.ordemServico.findFirst({ where: { id: osId, deletedAt: null } });
    if (!atual) throw new NotFoundError('OS não encontrada');
    this.validarTransicao(atual.status, novo);
    return atual;
  }

  async criar(data: CriarOsBody, userId: string) {
    const created = await this.prisma.$transaction((tx) => this.criarNaTransacao(tx, data, userId));

    return { data: created, message: 'OS criada com sucesso' };
  }

  /** Criação da OS dentro de uma transação já aberta (usada também por "Abrir OS" da agenda). */
  async criarNaTransacao(tx: Prisma.TransactionClient, data: CriarOsBody, userId: string) {
    await this.verificarInadimplencia(data.clienteId, tx);
    if (data.tipoOsId) await assegurarTipoOs(tx, data.tipoOsId);
    const { numero } = await this.nextOsNumero(tx);

    const os = await tx.ordemServico.create({
      data: {
        numero,
        clienteId: data.clienteId,
        veiculoId: data.veiculoId,
        kmEntrada: data.kmEntrada,
        previsaoEntrega: data.previsaoEntrega ? new Date(data.previsaoEntrega) : null,
        descricaoCliente: data.descricaoCliente ?? null,
        observacoes: data.observacoes ?? null,
        status: 'ABERTA',
        createdBy: userId,
        desconto: toDecimal(0),
        tipoOsId: data.tipoOsId ?? null,
        prioridade: data.prioridade ?? false,
        nivelTanque: data.nivelTanque ?? null,
        controleInterno: data.controleInterno ?? null,
      },
    });

    if (data.vagaId) {
      const patio = new PatioService(tx);
      await patio.criarAlocacao({
        vagaId: data.vagaId,
        ordemServicoId: os.id,
        funcionarioId: data.funcionarioId,
      });
    }

    if (data.funcionarioId) {
      const usuario = await tx.usuario.findFirst({
        where: { deletedAt: null, ativo: true, funcionarioId: data.funcionarioId },
        select: { id: true },
      });
      if (usuario) {
        const veiculo = await tx.veiculo.findFirst({
          where: { id: os.veiculoId, deletedAt: null },
          select: { placa: true },
        });
        const notif = new NotificacaoService(tx);
        await notif.criar({
          usuarioId: usuario.id,
          tipo: 'OS_ALOCADA',
          titulo: 'Nova OS alocada para você',
          mensagem: `OS #${os.numero} — ${veiculo?.placa ?? ''}`.trim(),
          link: `/os/${os.id}`,
        });
      }
    }

    return os;
  }

  async atualizar(id: string, data: AtualizarOsBody, quem: QuemGrava) {
    const userId = quem.id;
    const existing = await this.prisma.ordemServico.findFirst({ where: { id, deletedAt: null } });
    if (!existing) throw new NotFoundError('OS não encontrada');

    const updated = await this.prisma.$transaction(async (tx) => {
      await travarOs(tx, id);
      // W3-B: campos de cabeçalho (tipo, prioridade, tanque, controle interno). Não mexem em total, estoque, comissão
      // nem títulos: valem em qualquer status, menos OS cancelada (excluída já é 404).
      const mexeCabecalho =
        data.tipoOsId !== undefined || data.prioridade !== undefined || data.nivelTanque !== undefined || data.controleInterno !== undefined;
      if (mexeCabecalho) {
        const cab = await tx.ordemServico.findUniqueOrThrow({ where: { id }, select: { status: true, tipoOsId: true } });
        if (cab.status === 'CANCELADA') {
          throw new BusinessRuleError('OS cancelada: tipo, prioridade, tanque e controle interno não podem ser alterados');
        }
        if (data.tipoOsId) await assegurarTipoOs(tx, data.tipoOsId, cab.tipoOsId);
      }
      if (typeof data.desconto === 'number') {
        // Só desconto NOVO é checado: reenviar o já gravado não trava a edição de outros campos.
        const atual = await tx.ordemServico.findUniqueOrThrow({ where: { id } });
        const novo = toDecimal(data.desconto);
        if (!atual.desconto.equals(novo)) {
          assegurarDescontoGeral(await limitesEfetivos(tx, quem, atual.clienteId), novo);
        }
      }
      const gravar = () => tx.ordemServico.update({
        where: { id },
        data: {
          ...(typeof data.kmEntrada === 'number' ? { kmEntrada: data.kmEntrada } : {}),
          ...(data.descricaoCliente !== undefined ? { descricaoCliente: data.descricaoCliente ?? null } : {}),
          ...(data.observacoes !== undefined ? { observacoes: data.observacoes ?? null } : {}),
          ...(data.previsaoEntrega !== undefined ? { previsaoEntrega: data.previsaoEntrega ? new Date(data.previsaoEntrega) : null } : {}),
          ...(typeof data.desconto === 'number' ? { desconto: toDecimal(data.desconto) } : {}),
          ...(data.tipoOsId !== undefined ? { tipoOsId: data.tipoOsId } : {}),
          ...(data.prioridade !== undefined ? { prioridade: data.prioridade } : {}),
          ...(data.nivelTanque !== undefined ? { nivelTanque: data.nivelTanque } : {}),
          ...(data.controleInterno !== undefined ? { controleInterno: data.controleInterno } : {}),
          updatedBy: userId,
        },
        include: { tipoOs: TIPO_OS_RESUMO },
      });

      if (typeof data.desconto !== 'number') return gravar();
      await comTetoEfetivo(tx, quem, id, gravar);
      // `total` depende do desconto: reaproveita a fórmula única de recalcularTotais.
      await this.recalcularTotais(id, tx);
      return tx.ordemServico.findUniqueOrThrow({ where: { id } });
    });

    return { data: updated, message: 'OS atualizada com sucesso' };
  }

  async deletar(id: string, userId: string) {
    const os = await this.prisma.ordemServico.findFirst({ where: { id, deletedAt: null } });
    if (!os) throw new NotFoundError('OS não encontrada');
    if (!(os.status === 'ABERTA' || os.status === 'CANCELADA')) {
      throw new BusinessRuleError('Só é possível remover OS com status ABERTA ou CANCELADA');
    }
    if ((await contarPagamentosAtivos(this.prisma, id)) > 0) {
      throw new BusinessRuleError('OS com pagamento lançado: estorne os pagamentos antes de remover');
    }

    const deleted = await this.prisma.ordemServico.update({
      where: { id },
      data: { deletedAt: new Date(), updatedBy: userId },
    });
    return { data: deleted, message: 'OS removida' };
  }

  async adicionarGrupo(osId: string, data: GrupoBody, userId: string) {
    const os = await this.prisma.ordemServico.findFirst({ where: { id: osId, deletedAt: null } });
    if (!os) throw new NotFoundError('OS não encontrada');
    if (os.status === 'ENTREGUE' || os.status === 'CANCELADA') {
      throw new BusinessRuleError('Não é possível alterar grupos em OS finalizada');
    }

    const created = await this.prisma.osGrupo.create({
      data: {
        ordemServicoId: osId,
        nome: data.nome,
        ordem: data.ordem ?? 0,
        subtotal: toDecimal(0),
      },
    });
    return { data: created, message: 'Grupo adicionado' };
  }

  async atualizarGrupo(osId: string, grupoId: string, data: AtualizarGrupoBody) {
    const grupo = await this.prisma.osGrupo.findFirst({ where: { id: grupoId, ordemServicoId: osId } });
    if (!grupo) throw new NotFoundError('Grupo não encontrado');

    const updated = await this.prisma.osGrupo.update({
      where: { id: grupoId },
      data: {
        ...(data.nome ? { nome: data.nome } : {}),
        ...(typeof data.ordem === 'number' ? { ordem: data.ordem } : {}),
      },
    });
    return { data: updated, message: 'Grupo atualizado' };
  }

  async deletarGrupo(osId: string, grupoId: string, quem: QuemGrava) {
    const grupo = await this.prisma.osGrupo.findFirst({ where: { id: grupoId, ordemServicoId: osId } });
    if (!grupo) throw new NotFoundError('Grupo não encontrado');

    await this.prisma.$transaction(async (tx) => {
      await travarOs(tx, osId);
      await tx.comissao.deleteMany({ where: { ordemServicoId: osId, osItem: { grupoId } } });
      await comTetoEfetivo(tx, quem, osId, () => tx.osItem.deleteMany({ where: { grupoId, ordemServicoId: osId } }));
      await tx.osGrupo.delete({ where: { id: grupoId } });
      await this.recalcularTotais(osId, tx);
    });

    return { data: { id: grupoId }, message: 'Grupo removido' };
  }

  /** Limites de desconto que valem para `quem` nesta OS (a tela mostra antes de gravar). */
  async limitesDesconto(osId: string, quem: QuemGrava) {
    const os = await this.prisma.ordemServico.findFirst({ where: { id: osId, deletedAt: null } });
    if (!os) throw new NotFoundError('OS não encontrada');
    return { data: await limitesEfetivos(this.prisma, quem, os.clienteId) };
  }

  async adicionarItem(osId: string, data: AdicionarItemBody, quem: QuemGrava) {
    const os = await this.prisma.ordemServico.findFirst({ where: { id: osId, deletedAt: null } });
    if (!os) throw new NotFoundError('OS não encontrada');
    if (os.status === 'ENTREGUE' || os.status === 'CANCELADA') {
      throw new BusinessRuleError('Não é possível alterar itens em OS finalizada');
    }

    const created = await this.prisma.$transaction(async (tx) => {
      await travarOs(tx, osId);
      let precoUnitario = toDecimal(data.precoUnitario);
      // Peça: `origem` manda; sem ela vale o flag legado. Mão de obra não tem origem.
      const origem: OrigemPeca | null = data.tipo === 'PECA' ? origemDaPeca(data) : null;
      if (data.tipo === 'PECA' && origem === null) {
        throw new ValidationError('origem e fornecidoPeloCliente em contradição');
      }
      let custoUnitario: Prisma.Decimal | null = null;
      let fornecedorId: string | null = null;

      if (data.tipo === 'PECA') {
        if (origem === 'COMPRA_OS') {
          // Peça comprada para esta OS: produto opcional; preço e custo são os da compra; nunca mexe em estoque.
          if (data.produtoId) {
            const produto = await tx.produto.findFirst({ where: { id: data.produtoId, deletedAt: null } });
            if (!produto) throw new NotFoundError('Produto não encontrado');
          }
          if (data.fornecedorId) {
            await assegurarFornecedor(tx, data.fornecedorId);
            fornecedorId = data.fornecedorId;
          }
          if (veCusto(quem)) {
            if (data.custoUnitario === undefined) throw new ValidationError('Informe o custo unitário da peça comprada');
            custoUnitario = toDecimal(data.custoUnitario);
          } // sem custo:ver: o campo é ignorado e o custo fica pendente (nulo) para o dono/gerente preencher
        } else {
          if (!data.produtoId) throw new BusinessRuleError('PECA requer produtoId');
          const produto = await tx.produto.findFirst({ where: { id: data.produtoId, deletedAt: null } });
          if (!produto) throw new NotFoundError('Produto não encontrado');
          // SNAPSHOT obrigatório
          precoUnitario = produto.precoVenda;
        }
      } else {
        // BUG-003 (decisão: manter tipoServicoId obrigatório — ver specs/modules/05-os/spec-completo.md)
        if (!data.tipoServicoId) {
          throw new BusinessRuleError(
            'Item do tipo MAO_OBRA requer tipoServicoId. Consulte GET /api/v1/servicos para listar os tipos de serviço cadastrados, ou cadastre um novo tipo em POST /api/v1/servicos antes de adicionar este item.',
          );
        }
      }

      const quantidade = toDecimal(data.quantidade);
      const desconto = toDecimal(data.desconto ?? 0);
      // `fornecidoPeloCliente` fica sincronizado com a origem (true ⇔ CLIENTE); em mão de obra segue o legado.
      const fornecidoPeloCliente = origem !== null ? origem === 'CLIENTE' : (data.fornecidoPeloCliente ?? false);
      assegurarDescontoItem(await limitesEfetivos(tx, quem, os.clienteId), {
        tipo: data.tipo,
        desconto,
        fornecidoPeloCliente,
      });
      const total = computeItemTotal({
        tipo: data.tipo,
        precoUnitario,
        quantidade,
        desconto,
        fornecidoPeloCliente,
      });

      const config = await tx.configuracao.findFirst({ select: { itensNascemAprovados: true } });

      const item = await comTetoEfetivo(tx, quem, osId, () => tx.osItem.create({
        data: {
          ordemServicoId: osId,
          grupoId: data.grupoId ?? null,
          tipo: data.tipo,
          produtoId: data.produtoId ?? null,
          tipoServicoId: data.tipoServicoId ?? null,
          funcionarioId: data.funcionarioId ?? null,
          descricao: data.descricao,
          quantidade,
          precoUnitario,
          desconto,
          total,
          fornecidoPeloCliente,
          origem,
          fornecedorId,
          custoUnitario,
          observacoes: data.observacoes ?? null,
          aprovado: config?.itensNascemAprovados ?? true,
        },
        include: { fornecedor: FORNECEDOR_ITEM },
      }));

      await this.recalcularTotais(osId, tx);
      return item;
    });

    return { data: created, message: 'Item adicionado', ...avisosDoItem(created, quem) };

  }

  async atualizarItem(osId: string, itemId: string, data: AtualizarItemBody, quem: QuemGrava) {
    const updated = await this.prisma.$transaction(async (tx) => {
      await travarOs(tx, osId);
      // N1 (W3-A): o item é lido DEPOIS da trava da OS — lido antes, um PUT concorrente sobrescrevia (lost update)
      // o custo que o PATCH /custo acabara de gravar.
      const existing = await tx.osItem.findFirst({ where: { id: itemId, ordemServicoId: osId } });
      if (!existing) throw new NotFoundError('Item não encontrado');

      // Trocar o tipo mexe em estoque e comissão: o caminho é remover o item e incluir de novo.
      if (data.tipo && data.tipo !== existing.tipo) {
        throw new ValidationError('Não é possível trocar o tipo do item: remova-o e inclua de novo');
      }
      let precoUnitario: Prisma.Decimal | undefined;

      if (existing.tipo === 'PECA') {
        // mantém snapshot do preço da peça, não recalcula pelo produto atual
        precoUnitario = existing.precoUnitario;
      }

      if (data.tipo === 'MAO_OBRA' && data.precoUnitario !== undefined) {
        precoUnitario = toDecimal(data.precoUnitario);
      }

      // W3-A: origem (só peça). `origem` manda; o flag legado sozinho: true → CLIENTE; false tira de CLIENTE.
      // A baixa de estoque só acontece na entrega (transitarStatus) e depois dela os itens não editam mais
      // (recalcularTotais → assegurarTotalEditavel): trocar a origem antes disso nunca deixa movimentação órfã.
      if (existing.tipo !== 'PECA' && data.origem !== undefined) throw new ValidationError('Origem só vale para peça');
      const origemAtual = existing.origem as OrigemPeca | null;
      let origem: OrigemPeca | null = origemAtual;
      if (existing.tipo === 'PECA') {
        if (data.origem !== undefined) origem = data.origem;
        else if (data.fornecidoPeloCliente === true) origem = 'CLIENTE';
        else if (data.fornecidoPeloCliente === false && origemAtual === 'CLIENTE') origem = 'ESTOQUE';
      }
      const trocou = origem !== origemAtual;
      let produtoId = existing.produtoId;
      let fornecedorId = existing.fornecedorId;
      let custoUnitario = existing.custoUnitario;
      const dadosCompra = data.fornecedorId !== undefined || data.custoUnitario !== undefined;

      if (origem !== 'COMPRA_OS' && dadosCompra) {
        throw new ValidationError('Fornecedor e custo só valem para peça comprada para a OS');
      }
      if (origem === 'COMPRA_OS') {
        if (data.produtoId !== undefined) {
          const produto = await tx.produto.findFirst({ where: { id: data.produtoId, deletedAt: null } });
          if (!produto) throw new NotFoundError('Produto não encontrado');
          produtoId = data.produtoId;
        }
        if (data.fornecedorId !== undefined) {
          if (data.fornecedorId !== null) await assegurarFornecedor(tx, data.fornecedorId, existing.fornecedorId);
          fornecedorId = data.fornecedorId;
        }
        if (veCusto(quem)) {
          if (data.custoUnitario !== undefined) custoUnitario = toDecimal(data.custoUnitario);
          else if (trocou) throw new ValidationError('Informe o custo unitário da peça comprada');
        } else if (trocou) {
          custoUnitario = null; // quem não vê custo deixa o custo pendente
        } // sem custo:ver e sem troca: o custo que o dono informou não é tocado
        const preco = data.precoUnitario !== undefined ? toDecimal(data.precoUnitario) : existing.precoUnitario;
        if (!preco.gt(0)) throw new ValidationError('Informe o preço unitário da peça comprada (maior que zero)');
        precoUnitario = preco;
      } else if (trocou) {
        // Saiu de COMPRA_OS (ou foi de/para CLIENTE): fornecedor e custo da compra desfeita saem do item.
        fornecedorId = null;
        custoUnitario = null;
        if (origemAtual === 'COMPRA_OS') {
          const id = data.produtoId ?? produtoId ?? null; // o produto enviado vale (mesma validação do POST)
          if (!id) throw new ValidationError('Informe o produto: peça do estoque ou do cliente exige produto');
          const produto = await tx.produto.findFirst({ where: { id, deletedAt: null } });
          if (!produto) throw new NotFoundError('Produto não encontrado');
          produtoId = id;
          // ESTOQUE volta ao preço do produto (snapshot); CLIENTE fica sem valor de qualquer forma.
          if (origem === 'ESTOQUE') precoUnitario = produto.precoVenda;
        }
      }

      const quantidade = data.quantidade !== undefined ? toDecimal(data.quantidade) : existing.quantidade;
      const desconto = data.desconto !== undefined ? toDecimal(data.desconto) : existing.desconto;
      const fornecidoPeloCliente =
        existing.tipo === 'PECA'
          ? origem === 'CLIENTE'
          : data.fornecidoPeloCliente !== undefined
            ? data.fornecidoPeloCliente
            : existing.fornecidoPeloCliente;

      // Checa quando o desconto muda ou a peça passa a ser cobrada.
      const passaASerCobrada = existing.tipo === 'PECA' && existing.fornecidoPeloCliente && !fornecidoPeloCliente;
      if (!desconto.equals(existing.desconto) || passaASerCobrada) {
        const os = await tx.ordemServico.findUniqueOrThrow({ where: { id: osId } });
        assegurarDescontoItem(await limitesEfetivos(tx, quem, os.clienteId), {
          tipo: existing.tipo,
          desconto,
          fornecidoPeloCliente,
        });
      }

      const total = computeItemTotal({
        tipo: existing.tipo,
        precoUnitario: precoUnitario ?? existing.precoUnitario,
        quantidade,
        desconto,
        fornecidoPeloCliente,
      });

      const item = await comTetoEfetivo(tx, quem, osId, () => tx.osItem.update({
        where: { id: itemId },
        data: {
          ...(data.grupoId !== undefined ? { grupoId: data.grupoId ?? null } : {}),
          ...(data.funcionarioId !== undefined ? { funcionarioId: data.funcionarioId ?? null } : {}),
          ...(data.descricao !== undefined ? { descricao: data.descricao } : {}),
          ...(data.quantidade !== undefined ? { quantidade } : {}),
          ...(precoUnitario ? { precoUnitario } : {}),
          ...(data.desconto !== undefined ? { desconto } : {}),
          ...(existing.tipo === 'PECA'
            ? {
                origem, fornecidoPeloCliente, produtoId, fornecedorId, custoUnitario,
                // N4 (W3-A): custo limpo (saiu de COMPRA_OS ou ficou pendente) leva junto o rastro de quem informou.
                ...(custoUnitario === null ? { custoInformadoPor: null, custoInformadoEm: null } : {}),
              }
            : data.fornecidoPeloCliente !== undefined ? { fornecidoPeloCliente } : {}),
          ...(data.observacoes !== undefined ? { observacoes: data.observacoes ?? null } : {}),
          total,
        },
        include: { fornecedor: FORNECEDOR_ITEM },
      }));

      await this.recalcularTotais(osId, tx);
      return item;
    });

    return { data: updated, message: 'Item atualizado', ...avisosDoItem(updated, quem) };
  }

  /**
   * W3-A (M-1): informa/corrige o custo de uma peça COMPRA_OS em qualquer status da OS (menos cancelada/excluída).
   * Custo não entra no total: não recalcula nada, não mexe em estoque, comissão, títulos nem pagamento.
   */
  async informarCustoItem(osId: string, itemId: string, data: InformarCustoItemBody, quem: QuemGrava) {
    const updated = await this.prisma.$transaction(async (tx) => {
      await travarOs(tx, osId);
      const os = await tx.ordemServico.findFirst({ where: { id: osId }, select: { status: true, deletedAt: true } });
      const existing = os && (await tx.osItem.findFirst({ where: { id: itemId, ordemServicoId: osId } }));
      if (!os || !existing) throw new NotFoundError('Item não encontrado');
      if (os.deletedAt) throw new BusinessRuleError('OS excluída: o custo não pode ser alterado');
      if (os.status === 'CANCELADA') throw new BusinessRuleError('OS cancelada: o custo não pode ser alterado');
      if (existing.tipo !== 'PECA' || existing.origem !== 'COMPRA_OS') {
        throw new BusinessRuleError('Só a peça comprada para a OS tem custo a informar');
      }
      if (data.fornecedorId) await assegurarFornecedor(tx, data.fornecedorId, existing.fornecedorId);
      return tx.osItem.update({
        where: { id: itemId },
        data: {
          custoUnitario: toDecimal(data.custoUnitario),
          ...(data.fornecedorId !== undefined ? { fornecedorId: data.fornecedorId } : {}),
          custoInformadoPor: quem.id,
          custoInformadoEm: new Date(),
        },
        include: { fornecedor: FORNECEDOR_ITEM },
      });
    });
    return { data: updated, message: 'Custo informado', ...avisosDoItem(updated, quem) };
  }

  async deletarItem(osId: string, itemId: string, quem: QuemGrava) {
    const existing = await this.prisma.osItem.findFirst({ where: { id: itemId, ordemServicoId: osId } });
    if (!existing) throw new NotFoundError('Item não encontrado');

    await this.prisma.$transaction(async (tx) => {
      await travarOs(tx, osId);
      // Comissão referencia o item (FK): sai antes; recalcularTotais regera as da OS se ela estiver PRONTA.
      await tx.comissao.deleteMany({ where: { osItemId: itemId } });
      await comTetoEfetivo(tx, quem, osId, () => tx.osItem.delete({ where: { id: itemId } }));
      await this.recalcularTotais(osId, tx);
    });

    return { data: { id: itemId }, message: 'Item removido' };
  }

  /** Equipe aprova/reprova um item. Mesmas travas de qualquer edição de item. */
  async alternarAprovacaoItem(osId: string, itemId: string, aprovado: boolean, quem: QuemGrava) {
    const updated = await this.prisma.$transaction(async (tx) => {
      await travarOs(tx, osId);
      const os = await tx.ordemServico.findFirst({ where: { id: osId, deletedAt: null } });
      const existing = os && (await tx.osItem.findFirst({ where: { id: itemId, ordemServicoId: osId } }));
      if (!os || !existing) throw new NotFoundError('Item não encontrado');
      if (os.status === 'ENTREGUE' || os.status === 'CANCELADA') {
        throw new BusinessRuleError('Não é possível alterar itens em OS finalizada');
      }
      if (existing.aprovado === aprovado) return existing;
      // Aprovar devolve o desconto ao total: reaprovação não pode furar o teto.
      if (aprovado) assegurarDescontoItem(await limitesEfetivos(tx, quem, os.clienteId), existing);

      const item = await comTetoEfetivo(tx, quem, osId, () =>
        tx.osItem.update({
          where: { id: itemId },
          data: { aprovado, aprovadoAlteradoEm: new Date(), aprovadoPor: quem.id },
        }),
      );
      await this.recalcularTotais(osId, tx);
      return item;
    });

    return { data: updated, message: aprovado ? 'Item aprovado' : 'Item reprovado' };
  }

  /**
   * Aprovação do orçamento pelo cliente (portal): marca os itens e leva a OS a APROVADA numa transação só.
   * Sem `itensAprovados`, aprova todos. Devolve quantos itens ficaram recusados.
   */
  async aprovarPeloCliente(
    osId: string,
    clienteId: string,
    itensAprovados?: string[],
    itensExibidos?: string[],
    versaoExibida?: string,
  ) {
    return this.prisma.$transaction(async (tx) => {
      await travarOs(tx, osId);
      const os = await tx.ordemServico.findFirst({ where: { id: osId, clienteId, deletedAt: null } });
      if (!os) throw new NotFoundError('OS não encontrada');
      if (os.status !== 'AGUARDANDO_APROVACAO') throw new BusinessRuleError('OS não está aguardando aprovação');

      const itens = await tx.osItem.findMany({ where: { ordemServicoId: osId }, select: { id: true, aprovado: true } });
      const lista = new Set(itensAprovados ?? itens.map((i) => i.id));
      const daOs = new Set(itens.map((i) => i.id));
      // O cliente decide sobre o que viu: item incluído/removido ou OS alterada depois (preço, quantidade,
      // desconto — toda mudança de total atualiza a OS) → recarregar, sem gravar nada.
      if (versaoExibida && new Date(versaoExibida).getTime() !== os.updatedAt.getTime()) {
        throw new ConflictError('O orçamento mudou, recarregue a página');
      }
      if (itensExibidos) {
        const vistos = new Set(itensExibidos);
        if (vistos.size !== daOs.size || [...daOs].some((id) => !vistos.has(id))) {
          throw new ConflictError('O orçamento mudou, recarregue a página');
        }
      }
      if ([...lista].some((id) => !daOs.has(id))) throw new ValidationError('Item não pertence a esta OS');

      const mudam = itens.filter((i) => i.aprovado !== lista.has(i.id));
      // A trava de pagamento continua valendo; só a mensagem é a do portal (a interna fala em estorno).
      if (mudam.length && (await contarPagamentosAtivos(tx, osId)) > 0) {
        throw new BusinessRuleError(
          'Este orçamento já tem pagamento registrado; fale com a oficina para alterar itens',
        );
      }
      const agora = new Date();
      for (const aprovado of [true, false]) {
        const ids = mudam.filter((i) => i.aprovado !== aprovado).map((i) => i.id);
        if (!ids.length) continue;
        await tx.osItem.updateMany({
          where: { id: { in: ids } },
          data: { aprovado, aprovadoAlteradoEm: agora, aprovadoPor: `cliente:${clienteId}` },
        });
      }
      // Só recalcula se algo mudou: aprovar o orçamento inteiro não esbarra nas travas de pagamento.
      if (mudam.length) await this.recalcularTotais(osId, tx);

      await tx.ordemServico.update({
        where: { id: osId },
        data: { status: 'APROVADA', aprovadoEm: agora, updatedBy: clienteId },
      });
      return { recusados: itens.length - lista.size };
    });
  }

  async recalcularTotais(osId: string, tx: DbClient = this.prisma) {
    // Trava a linha da OS: leituras abaixo (desconto + itens) e a escrita do total viram atômicas frente a
    // outras mutações da mesma OS (QA j-20261205-q3: PUT desconto × POST item perdia valor).
    await travarOs(tx, osId);
    const os = await tx.ordemServico.findFirst({ where: { id: osId, deletedAt: null } });
    if (!os) throw new NotFoundError('OS não encontrada');
    await this.assegurarTotalEditavel(tx, os);

    const itens = await tx.osItem.findMany({ where: { ordemServicoId: osId } });

    const updates: Array<Promise<unknown>> = [];
    const totalsByGroup = new Map<string, Prisma.Decimal>();

    let totalPecas = toDecimal(0);
    let totalMaoObra = toDecimal(0);

    for (const item of itens) {
      const nextTotal = computeItemTotal({
        tipo: item.tipo,
        precoUnitario: item.precoUnitario,
        quantidade: item.quantidade,
        desconto: item.desconto,
        fornecidoPeloCliente: item.fornecidoPeloCliente,
      });

      if (!item.total.equals(nextTotal)) {
        updates.push(tx.osItem.update({ where: { id: item.id }, data: { total: nextTotal } }));
      }

      // Reprovado mantém o próprio valor (exibição), mas não soma em lugar nenhum.
      if (!item.aprovado) continue;

      if (item.grupoId) {
        totalsByGroup.set(item.grupoId, (totalsByGroup.get(item.grupoId) ?? toDecimal(0)).add(nextTotal));
      }

      if (item.tipo === 'PECA') {
        if (!item.fornecidoPeloCliente) totalPecas = totalPecas.add(nextTotal);
      } else {
        totalMaoObra = totalMaoObra.add(nextTotal);
      }
    }

    const grupos = await tx.osGrupo.findMany({ where: { ordemServicoId: osId } });
    for (const g of grupos) {
      const subtotal = totalsByGroup.get(g.id) ?? toDecimal(0);
      if (!g.subtotal.equals(subtotal)) {
        updates.push(tx.osGrupo.update({ where: { id: g.id }, data: { subtotal } }));
      }
    }

    await Promise.all(updates);

    const total = totalPecas.add(totalMaoObra).mul(toDecimal(1).minus(os.desconto));

    await tx.ordemServico.update({
      where: { id: osId },
      data: {
        totalPecas,
        totalMaoObra,
        total,
      },
    });

    // OS finalizada editada (sem pagamento, senão o guard acima já barrou): a comissão acompanha os itens.
    if (os.status === 'PRONTA') await this.gerarComissoes(tx, osId);
  }

  async transitarStatus(osId: string, data: TransitarStatusBody, userId: string) {
    const os = await this.prisma.ordemServico.findFirst({
      where: { id: osId, deletedAt: null },
      include: { itens: true, cliente: { select: { nome: true } } },
    });
    if (!os) throw new NotFoundError('OS não encontrada');

    const novoStatus = data.novoStatus as StatusOs;
    this.validarTransicao(os.status, novoStatus);

    if (novoStatus === 'ENTREGUE') {
      if (typeof data.kmSaida !== 'number') throw new BusinessRuleError('KM de saída obrigatório ao entregar');

      const updated = await this.prisma.$transaction(async (tx) => {
        await this.travarParaTransicao(tx, osId, novoStatus);
        const itens = await tx.osItem.findMany({ where: { ordemServicoId: osId, aprovado: true } });

        // 1) Atualizar KM do veículo
        await tx.veiculo.update({ where: { id: os.veiculoId }, data: { km: data.kmSaida } });

        // 2) Encerrar alocação ativa (via PatioService)
        const patio = new PatioService(tx);
        await patio.encerrarAlocacoesAtivasPorOs(os.id);

        // 3) Baixar estoque das peças (via EstoqueService)
        const estoque = new EstoqueService(tx);
        // Só origem ESTOQUE baixa estoque; COMPRA_OS e CLIENTE nunca (sem checagem de saldo).
        const pecas = itens.filter((i) => i.tipo === 'PECA' && i.origem === 'ESTOQUE' && i.produtoId);
        // Custo unitário vigente de cada produto no momento da baixa — alimenta o CMV da DRE e do
        // relatório financeiro (SUM(custo * quantidade) das saídas com os_id).
        const custos = new Map(
          (
            await tx.produto.findMany({
              where: { id: { in: pecas.map((p) => p.produtoId!) } },
              select: { id: true, precoCompra: true },
            })
          ).map((p) => [p.id, p.precoCompra] as const),
        );
        for (const peca of pecas) {
          await estoque.registrarMovimentacao(
            {
              produtoId: peca.produtoId!,
              tipo: 'SAIDA',
              quantidade: peca.quantidade.toNumber(),
              custo: custos.get(peca.produtoId!)?.toNumber(),
              osId: os.id,
              motivo: `OS ${os.numero}`,
            },
            userId,
          );
        }

        // 4) Comissão: nasce na PRONTA (D-FIN-1); a entrega não gera nem duplica. Rede de segurança para
        //    OS que ficaram PRONTA antes desta regra (sem nenhuma comissão): gera uma única vez.
        if ((await tx.comissao.count({ where: { ordemServicoId: os.id } })) === 0) {
          await this.gerarComissoes(tx, os.id);
        }

        // 5) Preventivas por validade (W1-10): nascem na mesma transação da entrega.
        const entregueEm = new Date();
        await gerarPreventivasNaEntrega(tx, os, entregueEm, data.kmSaida as number, userId);

        return tx.ordemServico.update({
          where: { id: osId },
          data: {
            status: 'ENTREGUE',
            kmSaida: data.kmSaida,
            entregueEm,
            updatedBy: userId,
          },
        });
      });

      return { data: updated, message: 'Status atualizado' };
    }

    if (novoStatus === 'CANCELADA') {
      const updated = await this.prisma.$transaction(async (tx) => {
        const atual = await this.travarParaTransicao(tx, osId, novoStatus);
        if (atual.faturadaEm) {
          throw new BusinessRuleError('OS faturada: estorne o faturamento antes de cancelar');
        }
        if ((await contarPagamentosAtivos(tx, osId)) > 0) {
          throw new BusinessRuleError('OS com pagamento lançado: estorne os pagamentos antes de cancelar');
        }

        // Liberar alocação de vaga (sem baixar estoque) e remover comissões (D-FIN-1)
        const patio = new PatioService(tx);
        await patio.encerrarAlocacoesAtivasPorOs(os.id);
        await tx.comissao.deleteMany({ where: { ordemServicoId: os.id } });

        return tx.ordemServico.update({
          where: { id: osId },
          data: {
            status: 'CANCELADA',
            updatedBy: userId,
          },
        });
      });
      return { data: updated, message: 'Status atualizado' };
    }

    if (novoStatus === 'PRONTA') {
      // OS finalizada: (re)calcula a comissão na mesma transação da mudança de status (D-FIN-1).
      const updated = await this.prisma.$transaction(async (tx) => {
        await this.travarParaTransicao(tx, osId, novoStatus);
        await this.gerarComissoes(tx, osId);
        return tx.ordemServico.update({
          where: { id: osId },
          data: { status: 'PRONTA', concluidoEm: new Date(), updatedBy: userId },
        });
      });

      const destinatarios = await buscarUsuariosPorRoles(this.prisma, ['OWNER', 'MANAGER', 'RECEPTIONIST']);
      const notif = new NotificacaoService(this.prisma);
      await Promise.all(
        destinatarios.map((usuarioId) =>
          notif.criar({
            usuarioId,
            tipo: 'OS_PRONTA',
            titulo: 'OS pronta para entrega',
            mensagem: `OS #${os.numero} — ${os.cliente.nome}`,
            link: `/os/${os.id}`,
          }),
        ),
      );

      return { data: updated, message: 'Status atualizado' };
    }

    if (os.status === 'PRONTA' && novoStatus === 'EM_EXECUCAO') {
      // Reabrir OS finalizada: a comissão sai até a OS ser finalizada de novo (D-FIN-1).
      const updated = await this.prisma.$transaction(async (tx) => {
        const atual = await this.travarParaTransicao(tx, osId, novoStatus);
        if (atual.faturadaEm) {
          throw new BusinessRuleError('OS faturada: estorne o faturamento antes de reabrir');
        }
        await tx.comissao.deleteMany({ where: { ordemServicoId: osId } });
        return tx.ordemServico.update({
          where: { id: osId },
          data: { status: 'EM_EXECUCAO', concluidoEm: null, updatedBy: userId },
        });
      });
      return { data: updated, message: 'Status atualizado' };
    }

    const updated = await this.prisma.ordemServico.update({
      where: { id: osId },
      data: {
        status: novoStatus,
        ...(novoStatus === 'APROVADA' ? { aprovadoEm: new Date() } : {}),
        ...(novoStatus === 'EM_EXECUCAO' ? { iniciadoEm: new Date() } : {}),
        updatedBy: userId,
      },
    });

    return { data: updated, message: 'Status atualizado' };
  }

  /** Reconhece a receita da OS (PRONTA ou ENTREGUE), independentemente da entrega. */
  async faturar(osId: string, userId: string) {
    const updated = await this.prisma.$transaction(async (tx) => {
      await travarOs(tx, osId);
      const os = await tx.ordemServico.findFirst({ where: { id: osId, deletedAt: null } });
      if (!os) throw new NotFoundError('OS não encontrada');
      if (os.faturadaEm) throw new ConflictError('OS já faturada');
      if (os.status !== 'PRONTA' && os.status !== 'ENTREGUE') {
        throw new BusinessRuleError('Só é possível faturar OS pronta ou entregue');
      }
      const config = await tx.configuracao.findFirst({ select: { faturarSomenteComPagamento: true } });
      if (config?.faturarSomenteComPagamento && (await contarPagamentosAtivos(tx, osId)) === 0) {
        throw new BusinessRuleError('Lance ao menos um pagamento antes de faturar esta OS');
      }
      return tx.ordemServico.update({
        where: { id: osId },
        data: { faturadaEm: new Date(), faturadaPor: userId, updatedBy: userId },
      });
    });
    return { data: updated, message: 'OS faturada' };
  }

  /** Desfaz o faturamento. Quando houver nota fiscal (W2-1), deverá ser bloqueado para OS com nota. */
  async estornarFaturamento(osId: string, userId: string) {
    const updated = await this.prisma.$transaction(async (tx) => {
      await travarOs(tx, osId);
      const os = await tx.ordemServico.findFirst({ where: { id: osId, deletedAt: null } });
      if (!os) throw new NotFoundError('OS não encontrada');
      if (!os.faturadaEm) throw new BusinessRuleError('Esta OS não está faturada');
      return tx.ordemServico.update({
        where: { id: osId },
        data: { faturadaEm: null, faturadaPor: null, updatedBy: userId },
      });
    });
    return { data: updated, message: 'Faturamento estornado' };
  }

  async alocarVaga(osId: string, data: AlocarVagaBody, userId: string) {
    const os = await this.prisma.ordemServico.findFirst({ where: { id: osId, deletedAt: null } });
    if (!os) throw new NotFoundError('OS não encontrada');
    if (os.status === 'ENTREGUE' || os.status === 'CANCELADA') {
      throw new BusinessRuleError('Não é possível alocar vaga em OS finalizada');
    }

    const created = await this.prisma.$transaction(async (tx) => {
      // Encerra qualquer alocação ativa atual desta OS
      const patio = new PatioService(tx);
      await patio.encerrarAlocacoesAtivasPorOs(osId);
      const res = await patio.criarAlocacao({
        vagaId: data.vagaId,
        ordemServicoId: osId,
        funcionarioId: data.funcionarioId,
      });

      if (data.funcionarioId) {
        const usuario = await tx.usuario.findFirst({
          where: { deletedAt: null, ativo: true, funcionarioId: data.funcionarioId },
          select: { id: true },
        });
        if (usuario) {
          const veiculo = await tx.veiculo.findFirst({
            where: { id: os.veiculoId, deletedAt: null },
            select: { placa: true },
          });
          const notif = new NotificacaoService(tx);
          await notif.criar({
            usuarioId: usuario.id,
            tipo: 'OS_ALOCADA',
            titulo: 'Nova OS alocada para você',
            mensagem: `OS #${os.numero} — ${veiculo?.placa ?? ''}`.trim(),
            link: `/os/${os.id}`,
          });
        }
      }

      return res.data;
    });

    return { data: created, message: 'Vaga alocada com sucesso' };
  }
}
