import { Prisma, type PrismaClient } from '@prisma/client';
import { BusinessRuleError, ForbiddenError, NotFoundError } from '../../lib/errors.js';
import { buildMeta, type Pagination } from '@oficina/shared';
import type { ListarClientesQuery, CriarClienteBody, AtualizarClienteBody } from './clientes.schema.js';

const OS_ATIVAS = [
  'ABERTA',
  'AGUARDANDO_APROVACAO',
  'APROVADA',
  'EM_EXECUCAO',
  'AGUARDANDO_PECA',
  'PRONTA',
] as const;

const PODE_LIMITAR_DESCONTO = new Set(['owner', 'manager']);
const CAMPOS_LIMITE = ['limiteDescontoPecas', 'limiteDescontoServicos'] as const;

/**
 * Os limites de desconto do cliente só mudam por dono/gerente. Para os demais papéis: valor diferente
 * do atual → 403; igual (o formulário reenvia tudo) → o campo é descartado da gravação.
 */
function semLimitesNaoPermitidos<T extends Partial<Record<(typeof CAMPOS_LIMITE)[number], number | null>>>(
  data: T,
  atual: Partial<Record<(typeof CAMPOS_LIMITE)[number], Prisma.Decimal | null>>,
  role: string,
): T {
  if (PODE_LIMITAR_DESCONTO.has(role)) return data;
  const limpo = { ...data };
  for (const campo of CAMPOS_LIMITE) {
    const novo = data[campo];
    if (novo === undefined) continue;
    const antigo = atual[campo];
    if (novo !== (antigo == null ? null : Number(antigo))) {
      throw new ForbiddenError('Só o dono ou o gerente podem alterar o limite de desconto do cliente');
    }
    delete limpo[campo];
  }
  return limpo;
}

export class ClienteService {
  constructor(private prisma: PrismaClient) {}

  private normalizeJson(value: unknown): Prisma.InputJsonValue {
    return JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;
  }

  async listar(params: ListarClientesQuery, _userId: string) {
    const where = {
      deletedAt: null,
      ...(params.tipo ? { tipo: params.tipo } : {}),
      ...(typeof params.ativo === 'boolean' ? { ativo: params.ativo } : {}),
      ...(params.search
        ? {
            OR: [
              { nome: { contains: params.search, mode: 'insensitive' as const } },
              { documento: { contains: params.search, mode: 'insensitive' as const } },
              { email: { contains: params.search, mode: 'insensitive' as const } },
              { telefone: { contains: params.search, mode: 'insensitive' as const } },
              { whatsapp: { contains: params.search, mode: 'insensitive' as const } },
              { veiculos: { some: { deletedAt: null, placa: { contains: params.search, mode: 'insensitive' as const } } } },
            ],
          }
        : {}),
    };

    const [total, data] = await Promise.all([
      this.prisma.cliente.count({ where }),
      this.prisma.cliente.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (params.page - 1) * params.pageSize,
        take: params.pageSize,
      }),
    ]);

    return { data, meta: buildMeta(total, params.page, params.pageSize) };
  }

  async buscarPorId(id: string) {
    const cliente = await this.prisma.cliente.findFirst({
      where: { id, deletedAt: null },
      include: { veiculos: { where: { deletedAt: null } } },
    });
    if (!cliente) throw new NotFoundError('Cliente não encontrado');
    return { data: cliente };
  }

  async criar(entrada: CriarClienteBody, userId: string, role: string) {
    const data = semLimitesNaoPermitidos(entrada, {}, role);
    const endereco =
      typeof data.endereco === 'undefined'
        ? undefined
        : this.normalizeJson(data.endereco);

    const dataNascimento = data.dataNascimento ? new Date(data.dataNascimento) : undefined;

    const createData: Prisma.ClienteUncheckedCreateInput = {
      ...data,
      endereco,
      dataNascimento,
      createdBy: userId,
    };

    const created = await this.prisma.cliente.create({
      data: createData,
    });
    return { data: created, message: 'Cliente criado com sucesso' };
  }

  async atualizar(id: string, entrada: AtualizarClienteBody, userId: string, role: string) {
    const existing = await this.prisma.cliente.findFirst({ where: { id, deletedAt: null } });
    if (!existing) throw new NotFoundError('Cliente não encontrado');
    const data = semLimitesNaoPermitidos(entrada, existing, role);

    const endereco =
      typeof data.endereco === 'undefined'
        ? undefined
        : this.normalizeJson(data.endereco);

    const dataNascimento = data.dataNascimento ? new Date(data.dataNascimento) : undefined;

    const updateData: Prisma.ClienteUncheckedUpdateInput = {
      ...data,
      endereco,
      dataNascimento,
      updatedBy: userId,
    };

    const updated = await this.prisma.cliente.update({ where: { id }, data: updateData });

    return { data: updated, message: 'Cliente atualizado com sucesso' };
  }

  async deletar(id: string, userId: string) {
    const existing = await this.prisma.cliente.findFirst({ where: { id, deletedAt: null } });
    if (!existing) throw new NotFoundError('Cliente não encontrado');

    const osAtivas = await this.prisma.ordemServico.count({
      where: {
        deletedAt: null,
        clienteId: id,
        status: { in: [...OS_ATIVAS] },
      },
    });
    if (osAtivas > 0) {
      throw new BusinessRuleError('Não é possível excluir o cliente: existe OS ativa vinculada.');
    }

    await this.prisma.cliente.update({
      where: { id },
      data: { deletedAt: new Date(), updatedBy: userId },
    });

    return { data: { id }, message: 'Cliente removido com sucesso' };
  }

  async historico(id: string) {
    const cliente = await this.prisma.cliente.findFirst({ where: { id, deletedAt: null } });
    if (!cliente) throw new NotFoundError('Cliente não encontrado');

    const data = await this.prisma.ordemServico.findMany({
      where: { deletedAt: null, clienteId: id },
      orderBy: { createdAt: 'desc' },
      take: 10,
      select: {
        id: true,
        numero: true,
        status: true,
        createdAt: true,
        veiculo: { select: { id: true, placa: true, marca: true, modelo: true, ano: true } },
      },
    });

    return { data };
  }
}
