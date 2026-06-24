import { Prisma, type PrismaClient } from '@prisma/client';
import { BusinessRuleError, ConflictError, NotFoundError } from '../../lib/errors.js';
import { buildMeta } from '@oficina/shared';
import type { AtualizarVeiculoBody, CriarVeiculoBody, ListarVeiculosQuery } from './veiculos.schema.js';

const OS_ATIVAS = [
  'ABERTA',
  'AGUARDANDO_APROVACAO',
  'APROVADA',
  'EM_EXECUCAO',
  'AGUARDANDO_PECA',
  'PRONTA',
] as const;

export class VeiculoService {
  constructor(private prisma: PrismaClient) {}

  private normalizeJson(value: unknown): Prisma.InputJsonValue {
    return JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;
  }

  async listar(params: ListarVeiculosQuery) {
    const where = {
      deletedAt: null,
      ...(params.clienteId ? { clienteId: params.clienteId } : {}),
      ...(params.placa
        ? {
            OR: [
              { placa: { contains: params.placa, mode: 'insensitive' as const } },
            ],
          }
        : {}),
    };

    const [total, data] = await Promise.all([
      this.prisma.veiculo.count({ where }),
      this.prisma.veiculo.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (params.page - 1) * params.pageSize,
        take: params.pageSize,
        include: { cliente: { select: { id: true, nome: true, tipo: true } } },
      }),
    ]);

    return { data, meta: buildMeta(total, params.page, params.pageSize) };
  }

  async buscarPorId(id: string) {
    const veiculo = await this.prisma.veiculo.findFirst({
      where: { id, deletedAt: null },
      include: {
        cliente: { select: { id: true, nome: true, tipo: true } },
        ordensServico: {
          where: { deletedAt: null },
          orderBy: { createdAt: 'desc' },
          take: 5,
          select: { id: true, numero: true, status: true, createdAt: true },
        },
      },
    });
    if (!veiculo) throw new NotFoundError('Veículo não encontrado');
    return { data: veiculo };
  }

  async criar(data: CriarVeiculoBody, userId: string) {
    const dadosTecnicos =
      typeof data.dadosTecnicos === 'undefined'
        ? undefined
        : this.normalizeJson(data.dadosTecnicos);

    const createData: Prisma.VeiculoUncheckedCreateInput = {
      ...data,
      dadosTecnicos,
      createdBy: userId,
    };

    let created: Awaited<ReturnType<typeof this.prisma.veiculo.create>>;
    try {
      created = await this.prisma.veiculo.create({ data: createData });
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        throw new ConflictError('Já existe um veículo com esta placa');
      }
      throw err;
    }
    return { data: created, message: 'Veículo criado com sucesso' };
  }

  async atualizar(id: string, data: AtualizarVeiculoBody, userId: string) {
    const existing = await this.prisma.veiculo.findFirst({ where: { id, deletedAt: null } });
    if (!existing) throw new NotFoundError('Veículo não encontrado');

    const dadosTecnicos =
      typeof data.dadosTecnicos === 'undefined'
        ? undefined
        : this.normalizeJson(data.dadosTecnicos);

    const updateData: Prisma.VeiculoUncheckedUpdateInput = {
      ...data,
      dadosTecnicos,
      updatedBy: userId,
    };

    let updated: Awaited<ReturnType<typeof this.prisma.veiculo.update>>;
    try {
      updated = await this.prisma.veiculo.update({ where: { id }, data: updateData });
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        throw new ConflictError('Já existe um veículo com esta placa');
      }
      throw err;
    }
    return { data: updated, message: 'Veículo atualizado com sucesso' };
  }

  async deletar(id: string, userId: string) {
    const existing = await this.prisma.veiculo.findFirst({ where: { id, deletedAt: null } });
    if (!existing) throw new NotFoundError('Veículo não encontrado');

    const osAtivas = await this.prisma.ordemServico.count({
      where: { deletedAt: null, veiculoId: id, status: { in: [...OS_ATIVAS] } },
    });
    if (osAtivas > 0) {
      throw new BusinessRuleError('Não é possível excluir o veículo: existe OS ativa vinculada.');
    }

    await this.prisma.veiculo.update({
      where: { id },
      data: { deletedAt: new Date(), updatedBy: userId },
    });
    return { data: { id }, message: 'Veículo removido com sucesso' };
  }
}
