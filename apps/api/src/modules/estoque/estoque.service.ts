import { Prisma, type PrismaClient } from '@prisma/client';
import { buildMeta, calcularPrecoVenda, ERRO_MARGEM_MAXIMA, type MetodoPreco } from '@oficina/shared';
import { BusinessRuleError, ConflictError, NotFoundError, ValidationError } from '../../lib/errors.js';
import { NotificacaoService, buscarUsuariosPorRoles } from '../notificacoes/notificacoes.service.js';
import type {
  AtualizarPedidoBody,
  AtualizarProdutoBody,
  CriarPedidoBody,
  CriarProdutoBody,
  ListarMovimentacoesQuery,
  ListarPedidosQuery,
  ListarProdutosQuery,
  RegistrarMovimentacaoBody,
} from './estoque.schema.js';

function toDecimal(value: number) {
  return new Prisma.Decimal(value);
}

function isEntrada(tipo: RegistrarMovimentacaoBody['tipo']) {
  return tipo === 'ENTRADA' || tipo === 'AJUSTE_POSITIVO';
}

type Db = PrismaClient | Prisma.TransactionClient;

export async function metodoPreco(db: Db): Promise<MetodoPreco> {
  const config = await db.configuracao.findFirst({ select: { metodoPreco: true } });
  return config?.metodoPreco ?? 'MARGEM';
}

function assegurarLucroNoMetodo(lucro: number, metodo: MetodoPreco) {
  if (metodo === 'MARGEM' && lucro >= 100) throw new ValidationError(ERRO_MARGEM_MAXIMA);
}

export class EstoqueService {
  constructor(private prisma: PrismaClient | Prisma.TransactionClient) {}

  async listarProdutos(params: ListarProdutosQuery) {
    const where = {
      deletedAt: null,
      ativo: true,
      ...(params.categoria ? { categoria: params.categoria } : {}),
      ...(params.search
        ? {
            OR: [
              { nome: { contains: params.search, mode: 'insensitive' as const } },
              { codigo: { contains: params.search, mode: 'insensitive' as const } },
              { partNumber: { contains: params.search, mode: 'insensitive' as const } },
            ],
          }
        : {}),
    } satisfies Prisma.ProdutoWhereInput;

    // Prisma não permite comparar Decimal com outro campo diretamente (estoque <= estoqueMinimo);
    // para o filtro `alerta`, filtramos em memória sobre a página retornada.
    const [total, data] = await Promise.all([
      this.prisma.produto.count({ where }),
      this.prisma.produto.findMany({
        where,
        orderBy: { nome: 'asc' },
        skip: (params.page - 1) * params.pageSize,
        take: params.pageSize,
      }),
    ]);

    if (params.alerta) {
      const filtered = data.filter((p) => p.estoque.lte(p.estoqueMinimo));
      return { data: filtered, meta: buildMeta(total, params.page, params.pageSize) };
    }

    return { data, meta: buildMeta(total, params.page, params.pageSize) };
  }

  async buscarProduto(id: string) {
    const produto = await this.prisma.produto.findFirst({ where: { id, deletedAt: null } });
    if (!produto) throw new NotFoundError('Produto não encontrado');

    const movimentacoes = await this.prisma.movimentacaoEstoque.findMany({
      where: { produtoId: id },
      orderBy: { createdAt: 'desc' },
      take: 10,
    });

    return { data: { produto, movimentacoes } };
  }

  async criarProduto(data: CriarProdutoBody, userId: string) {
    if (data.codigo) {
      const existing = await this.prisma.produto.findFirst({ where: { codigo: data.codigo, deletedAt: null } });
      if (existing) throw new ConflictError('Já existe um produto com este código');
    }

    let precoVenda = data.precoVenda;
    if (data.lucroPadrao != null) {
      const metodo = await metodoPreco(this.prisma);
      assegurarLucroNoMetodo(data.lucroPadrao, metodo);
      precoVenda ??= calcularPrecoVenda(data.precoCompra, data.lucroPadrao, metodo);
    }

    const created = await this.prisma.produto.create({
      data: {
        ...data,
        precoCompra: toDecimal(data.precoCompra),
        precoVenda: toDecimal(precoVenda ?? 0),
        estoqueMinimo: toDecimal(data.estoqueMinimo),
        estoque: toDecimal(0),
        createdBy: userId,
        ativo: true,
      },
    });
    return { data: created, message: 'Produto criado com sucesso' };
  }

  async atualizarProduto(id: string, data: AtualizarProdutoBody, userId: string) {
    const run = async (tx: Db) => {
      // Trava a linha: custo e lucro alterados ao mesmo tempo não calculam o preço com valor velho.
      await tx.$queryRaw`SELECT id FROM produtos WHERE id = ${id} FOR UPDATE`;
      const produto = await tx.produto.findFirst({ where: { id, deletedAt: null } });
      if (!produto) throw new NotFoundError('Produto não encontrado');

      if (data.codigo && data.codigo !== produto.codigo) {
        const existing = await tx.produto.findFirst({ where: { codigo: data.codigo, deletedAt: null } });
        if (existing) throw new ConflictError('Já existe um produto com este código');
      }

      const precoVenda = data.precoVenda ?? (await this.precoRecalculado(tx, produto, data));
      // O teto do método só vale para lucro novo: o antigo não impede editar o resto.
      const lucroNovo = data.lucroPadrao != null && !produto.lucroPadrao?.equals(data.lucroPadrao);
      if (lucroNovo) assegurarLucroNoMetodo(data.lucroPadrao!, await metodoPreco(tx));

      return tx.produto.update({
        where: { id },
        data: {
          ...data,
          ...(typeof data.precoCompra === 'number' ? { precoCompra: toDecimal(data.precoCompra) } : {}),
          ...(typeof precoVenda === 'number' ? { precoVenda: toDecimal(precoVenda) } : {}),
          ...(typeof data.estoqueMinimo === 'number' ? { estoqueMinimo: toDecimal(data.estoqueMinimo) } : {}),
          updatedBy: userId,
        },
      });
    };
    const updated =
      typeof (this.prisma as PrismaClient).$transaction === 'function'
        ? await (this.prisma as PrismaClient).$transaction((tx) => run(tx))
        : await run(this.prisma);
    return { data: updated, message: 'Produto atualizado com sucesso' };
  }

  /**
   * Preço calculado numa edição sem `precoVenda`: quando o corpo informa o lucro padrão ou muda o custo
   * de um produto que o tem. `undefined` = o preço não muda.
   */
  private async precoRecalculado(
    db: Db,
    produto: { precoCompra: Prisma.Decimal; lucroPadrao: Prisma.Decimal | null },
    data: AtualizarProdutoBody,
  ) {
    const lucro = data.lucroPadrao !== undefined ? data.lucroPadrao : (produto.lucroPadrao?.toNumber() ?? null);
    if (lucro === null) return undefined;
    const mudouCusto = data.precoCompra !== undefined && !produto.precoCompra.equals(data.precoCompra);
    if (data.lucroPadrao === undefined && !mudouCusto) return undefined;

    const metodo = await metodoPreco(db);
    assegurarLucroNoMetodo(lucro, metodo);
    return calcularPrecoVenda(data.precoCompra ?? produto.precoCompra.toNumber(), lucro, metodo);
  }

  /**
   * Regra de precificação da W1-12 aplicada a um custo novo (usada na importação da NF-e): o PV acompanha o custo
   * só quando o produto tem lucro padrão. `undefined` = o preço não muda (preço manual, ou lucro que o método
   * da oficina não aceita mais).
   */
  async precoPorRegra(db: Db, lucroPadrao: Prisma.Decimal | null, custo: number): Promise<number | undefined> {
    if (lucroPadrao === null) return undefined;
    try {
      return calcularPrecoVenda(custo, lucroPadrao.toNumber(), await metodoPreco(db));
    } catch (e) {
      if (e instanceof RangeError) return undefined;
      throw e;
    }
  }

  async inativarProduto(id: string, userId: string) {
    const produto = await this.prisma.produto.findFirst({ where: { id, deletedAt: null } });
    if (!produto) throw new NotFoundError('Produto não encontrado');

    const movimentacoes = await this.prisma.movimentacaoEstoque.count({ where: { produtoId: id } });
    if (movimentacoes > 0) {
      // Mantém histórico: marca inativo (sem deletar)
      const updated = await this.prisma.produto.update({
        where: { id },
        data: { ativo: false, updatedBy: userId },
      });
      return { data: updated, message: 'Produto inativado (histórico preservado)' };
    }

    // Sem movimentações, permite soft delete
    const deleted = await this.prisma.produto.update({
      where: { id },
      data: { ativo: false, deletedAt: new Date(), updatedBy: userId },
    });
    return { data: deleted, message: 'Produto removido' };
  }

  async listarAlertas() {
    const data = await this.prisma.produto.findMany({
      where: { deletedAt: null, ativo: true },
      orderBy: { nome: 'asc' },
    });

    return { data: data.filter((p) => p.estoque.lte(p.estoqueMinimo)) };
  }

  /**
   * `vinculo` (só uso interno; a rota não aceita): `vendaId` = saída/estorno de venda de balcão;
   * `importacaoNfeId` = entrada gerada pela importação da NF-e de compra (W2-4).
   */
  async registrarMovimentacao(
    data: RegistrarMovimentacaoBody,
    userId: string,
    vinculo?: { vendaId?: string; importacaoNfeId?: string },
  ) {
    const produto = await this.prisma.produto.findFirst({
      where: { id: data.produtoId, deletedAt: null },
    });
    if (!produto) throw new NotFoundError('Produto não encontrado');

    const qtd = toDecimal(data.quantidade);
    const isSaida = !isEntrada(data.tipo);

    const insuficiente = (disponivel: Prisma.Decimal) =>
      new BusinessRuleError(`Estoque insuficiente. Disponível: ${disponivel.toString()} ${produto.unidade}`);
    if (isSaida && produto.estoque.lt(qtd)) throw insuficiente(produto.estoque);

    const client = this.prisma;

    const runInTx = async (tx: PrismaClient | Prisma.TransactionClient) => {
      // M2 (rodada 2 da W1-11): a baixa é um UPDATE condicional (estoque >= qtd) — o Postgres trava a linha
      // e reavalia a condição depois que a outra transação confirma, então duas saídas da última unidade
      // (venda ou OS) não deixam o estoque negativo: a segunda afeta 0 linhas e é recusada.
      if (isSaida) {
        const baixa = await tx.produto.updateMany({
          where: { id: data.produtoId, estoque: { gte: qtd } },
          data: { estoque: { decrement: qtd } },
        });
        if (baixa.count === 0) {
          const atual = await tx.produto.findUnique({ where: { id: data.produtoId }, select: { estoque: true } });
          throw insuficiente(atual?.estoque ?? produto.estoque);
        }
      } else {
        await tx.produto.update({ where: { id: data.produtoId }, data: { estoque: { increment: qtd } } });
      }

      const mov = await tx.movimentacaoEstoque.create({
        data: {
          produtoId: data.produtoId,
          tipo: data.tipo,
          quantidade: qtd,
          custo: typeof data.custo === 'number' ? toDecimal(data.custo) : undefined,
          motivo: data.motivo,
          osId: data.osId,
          pedidoId: data.pedidoId,
          vendaId: vinculo?.vendaId,
          importacaoNfeId: vinculo?.importacaoNfeId,
          userId,
        },
      });

      if (isSaida) {
        const updatedProduto = await tx.produto.findFirst({
          where: { id: data.produtoId, deletedAt: null },
          select: { id: true, nome: true, unidade: true, estoque: true, estoqueMinimo: true },
        });
        if (updatedProduto && updatedProduto.estoque.lte(updatedProduto.estoqueMinimo)) {
          const destinatarios = await buscarUsuariosPorRoles(tx, ['OWNER', 'MANAGER']);
          const notif = new NotificacaoService(tx);
          await Promise.all(
            destinatarios.map((usuarioId) =>
              notif.criar({
                usuarioId,
                tipo: 'ESTOQUE_CRITICO',
                titulo: 'Estoque crítico',
                mensagem: `${updatedProduto.nome} — ${updatedProduto.estoque.toString()} ${updatedProduto.unidade} restantes`,
                link: `/estoque/produtos/${updatedProduto.id}`,
              }),
            ),
          );
        }
      }

      return mov;
    };

    const mov =
      typeof (client as PrismaClient).$transaction === 'function'
        ? await (client as PrismaClient).$transaction(async (tx) => runInTx(tx))
        : await runInTx(client);

    return { data: mov, message: 'Movimentação registrada com sucesso' };
  }

  async listarMovimentacoes(params: ListarMovimentacoesQuery) {
    const from = params.from ? new Date(params.from) : undefined;
    const to = params.to ? new Date(params.to) : undefined;

    const where = {
      ...(params.produtoId ? { produtoId: params.produtoId } : {}),
      ...(params.tipo ? { tipo: params.tipo } : {}),
      ...(from || to
        ? {
            createdAt: {
              ...(from ? { gte: from } : {}),
              ...(to ? { lt: to } : {}),
            },
          }
        : {}),
    } satisfies Prisma.MovimentacaoEstoqueWhereInput;

    const [total, data] = await Promise.all([
      this.prisma.movimentacaoEstoque.count({ where }),
      this.prisma.movimentacaoEstoque.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (params.page - 1) * params.pageSize,
        take: params.pageSize,
        include: { produto: { select: { id: true, nome: true, unidade: true } } },
      }),
    ]);

    return { data, meta: buildMeta(total, params.page, params.pageSize) };
  }

  async listarPedidos(params: ListarPedidosQuery) {
    const where = {
      deletedAt: null,
      ...(params.status ? { status: params.status } : {}),
      ...(params.fornecedorId ? { fornecedorId: params.fornecedorId } : {}),
    } satisfies Prisma.PedidoCompraWhereInput;

    const [total, data] = await Promise.all([
      this.prisma.pedidoCompra.count({ where }),
      this.prisma.pedidoCompra.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (params.page - 1) * params.pageSize,
        take: params.pageSize,
        include: { fornecedor: { select: { id: true, nome: true } } },
      }),
    ]);

    return { data, meta: buildMeta(total, params.page, params.pageSize) };
  }

  async criarPedido(data: CriarPedidoBody, userId: string) {
    const pedido = await this.prisma.pedidoCompra.create({
      data: {
        fornecedorId: data.fornecedorId,
        status: 'RASCUNHO',
        observacoes: data.observacoes,
        total: toDecimal(
          data.itens.reduce((sum, i) => sum + i.quantidade * i.precoUnitario, 0),
        ),
        createdBy: userId,
        itens: {
          create: data.itens.map((i) => ({
            produtoId: i.produtoId,
            quantidade: toDecimal(i.quantidade),
            precoUnitario: toDecimal(i.precoUnitario),
          })),
        },
      },
      include: { itens: true },
    });
    return { data: pedido, message: 'Pedido criado com sucesso' };
  }

  async atualizarPedido(id: string, data: AtualizarPedidoBody) {
    const pedido = await this.prisma.pedidoCompra.findFirst({
      where: { id, deletedAt: null },
      include: { itens: true },
    });
    if (!pedido) throw new NotFoundError('Pedido não encontrado');
    if (pedido.status !== 'RASCUNHO') {
      throw new BusinessRuleError('Apenas pedidos com status RASCUNHO podem ser atualizados');
    }

    const itens = data.itens ?? [];
    const total = itens.length ? itens.reduce((sum, i) => sum + i.quantidade * i.precoUnitario, 0) : null;

    const client = this.prisma;

    const run = async (tx: PrismaClient | Prisma.TransactionClient) => {
      // Estratégia simples: apaga itens e recria quando enviados
      if (data.itens) {
        await tx.pedidoCompraItem.deleteMany({ where: { pedidoId: id } });
        await tx.pedidoCompraItem.createMany({
          data: data.itens.map((i) => ({
            pedidoId: id,
            produtoId: i.produtoId,
            quantidade: toDecimal(i.quantidade),
            precoUnitario: toDecimal(i.precoUnitario),
          })),
        });
      }

      return tx.pedidoCompra.update({
        where: { id },
        data: {
          observacoes: data.observacoes ?? pedido.observacoes ?? null,
          ...(total !== null ? { total: toDecimal(total) } : {}),
        },
        include: { itens: true },
      });
    };

    const updated =
      typeof (client as PrismaClient).$transaction === 'function'
        ? await (client as PrismaClient).$transaction(async (tx) => run(tx))
        : await run(client);

    return { data: updated, message: 'Pedido atualizado com sucesso' };
  }

  async enviarPedido(id: string, userId: string) {
    const pedido = await this.prisma.pedidoCompra.findFirst({ where: { id, deletedAt: null } });
    if (!pedido) throw new NotFoundError('Pedido não encontrado');
    if (pedido.status !== 'RASCUNHO') {
      throw new BusinessRuleError('Apenas pedidos com status RASCUNHO podem ser enviados');
    }

    const updated = await this.prisma.pedidoCompra.update({
      where: { id },
      data: { status: 'ENVIADO', updatedBy: userId },
    });
    return { data: updated, message: 'Pedido enviado' };
  }

  async receberPedido(id: string, userId: string) {
    const pedido = await this.prisma.pedidoCompra.findFirst({
      where: { id, deletedAt: null },
      include: { itens: true },
    });
    if (!pedido) throw new NotFoundError('Pedido não encontrado');
    if (pedido.status !== 'ENVIADO') {
      throw new BusinessRuleError('Apenas pedidos com status ENVIADO podem ser recebidos');
    }

    for (const item of pedido.itens) {
      await this.registrarMovimentacao(
        {
          produtoId: item.produtoId,
          tipo: 'ENTRADA',
          quantidade: item.quantidade.toNumber(),
          custo: item.precoUnitario.toNumber(),
          motivo: `Recebimento pedido #${pedido.id}`,
          pedidoId: pedido.id,
        },
        userId,
      );
    }

    const updated = await this.prisma.pedidoCompra.update({
      where: { id },
      data: { status: 'RECEBIDO', updatedBy: userId },
    });
    return { data: updated, message: 'Pedido recebido' };
  }

  async cancelarPedido(id: string, userId: string) {
    const pedido = await this.prisma.pedidoCompra.findFirst({ where: { id, deletedAt: null } });
    if (!pedido) throw new NotFoundError('Pedido não encontrado');

    const updated = await this.prisma.pedidoCompra.update({
      where: { id },
      data: { status: 'CANCELADO', updatedBy: userId },
    });
    return { data: updated, message: 'Pedido cancelado' };
  }

  async buscarPedido(id: string) {
    const pedido = await this.prisma.pedidoCompra.findFirst({
      where: { id, deletedAt: null },
      include: { itens: true, fornecedor: true },
    });
    if (!pedido) throw new NotFoundError('Pedido não encontrado');
    return { data: pedido };
  }
}
