import type { PrismaClient } from '@prisma/client';
import { buildMeta } from '@oficina/shared';
import { BusinessRuleError, NotFoundError } from '../../lib/errors.js';
import type {
  AtualizarFuncionarioBody,
  CriarFuncionarioBody,
  ListarFuncionariosQuery,
} from './funcionarios.schema.js';

const OS_ATIVAS = [
  'ABERTA',
  'AGUARDANDO_APROVACAO',
  'APROVADA',
  'EM_EXECUCAO',
  'AGUARDANDO_PECA',
  'PRONTA',
] as const;

function currentUtcMonthRange(now = new Date()) {
  const year = now.getUTCFullYear();
  const month = now.getUTCMonth(); // 0-based
  const start = new Date(Date.UTC(year, month, 1, 0, 0, 0, 0));
  const end = new Date(Date.UTC(year, month + 1, 1, 0, 0, 0, 0));
  return { start, end };
}

function monthRange(yyyyMm: string) {
  const [yearStr, monthStr] = yyyyMm.split('-');
  const year = Number(yearStr);
  const month = Number(monthStr);
  const start = new Date(Date.UTC(year, month - 1, 1, 0, 0, 0, 0));
  const end = new Date(Date.UTC(year, month, 1, 0, 0, 0, 0));
  return { start, end };
}

export class FuncionarioService {
  constructor(private prisma: PrismaClient) {}

  async listar(params: ListarFuncionariosQuery) {
    const where = {
      deletedAt: null,
      ...(typeof params.ativo === 'boolean' ? { ativo: params.ativo } : {}),
      ...(params.especialidade ? { especialidades: { has: params.especialidade } } : {}),
      ...(params.search
        ? {
            OR: [
              { nome: { contains: params.search, mode: 'insensitive' as const } },
              { email: { contains: params.search, mode: 'insensitive' as const } },
              { telefone: { contains: params.search, mode: 'insensitive' as const } },
              { documento: { contains: params.search, mode: 'insensitive' as const } },
            ],
          }
        : {}),
    };

    const [total, data] = await Promise.all([
      this.prisma.funcionario.count({ where }),
      this.prisma.funcionario.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (params.page - 1) * params.pageSize,
        take: params.pageSize,
      }),
    ]);

    return { data, meta: buildMeta(total, params.page, params.pageSize) };
  }

  async buscarPorId(id: string) {
    const funcionario = await this.prisma.funcionario.findFirst({
      where: { id, deletedAt: null },
      include: { usuario: true },
    });
    if (!funcionario) throw new NotFoundError('Funcionário não encontrado');

    const { start, end } = currentUtcMonthRange();

    const [osAtivas, osConcluidasNoMes] = await Promise.all([
      this.prisma.ordemServico.count({
        where: {
          deletedAt: null,
          status: { in: [...OS_ATIVAS] },
          itens: { some: { funcionarioId: id, aprovado: true } },
        },
      }),
      this.prisma.ordemServico.count({
        where: {
          deletedAt: null,
          status: 'ENTREGUE',
          entregueEm: {
            gte: start,
            lt: end,
          },
          itens: { some: { funcionarioId: id, aprovado: true } },
        },
      }),
    ]);

    return { data: { ...funcionario, produtividade: { osAtivas, osConcluidasNoMes } } };
  }

  async criar(data: CriarFuncionarioBody, userId: string) {
    const created = await this.prisma.funcionario.create({
      data: { ...data, createdBy: userId },
    });
    return { data: created, message: 'Funcionário criado com sucesso' };
  }

  async atualizar(id: string, data: AtualizarFuncionarioBody, userId: string) {
    const existing = await this.prisma.funcionario.findFirst({ where: { id, deletedAt: null } });
    if (!existing) throw new NotFoundError('Funcionário não encontrado');

    const updated = await this.prisma.funcionario.update({
      where: { id },
      data: { ...data, updatedBy: userId },
    });
    return { data: updated, message: 'Funcionário atualizado com sucesso' };
  }

  async deletar(id: string, userId: string) {
    const existing = await this.prisma.funcionario.findFirst({ where: { id, deletedAt: null } });
    if (!existing) throw new NotFoundError('Funcionário não encontrado');

    const osAtivas = await this.prisma.ordemServico.count({
      where: {
        deletedAt: null,
        status: { in: [...OS_ATIVAS] },
        itens: { some: { funcionarioId: id } },
      },
    });
    if (osAtivas > 0) {
      throw new BusinessRuleError('Não é possível excluir o funcionário: existe OS ativa vinculada.');
    }

    await this.prisma.funcionario.update({
      where: { id },
      data: { deletedAt: new Date(), updatedBy: userId },
    });
    return { data: { id }, message: 'Funcionário removido com sucesso' };
  }

  async comissoes(id: string, mes: string) {
    const funcionario = await this.prisma.funcionario.findFirst({ where: { id, deletedAt: null } });
    if (!funcionario) throw new NotFoundError('Funcionário não encontrado');

    const { start, end } = monthRange(mes);

    const data = await this.prisma.comissao.findMany({
      where: { funcionarioId: id, createdAt: { gte: start, lt: end } },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        tipo: true,
        percentual: true,
        valorFixo: true,
        base: true,
        valorCalculado: true,
        createdAt: true,
        ordemServico: { select: { id: true, numero: true, status: true } },
        venda: { select: { id: true, numero: true, situacao: true } },
        osItem: { select: { id: true, descricao: true } },
      },
    });

    return { data };
  }
}
