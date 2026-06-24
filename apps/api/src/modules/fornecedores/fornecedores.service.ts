import type { PrismaClient } from '@prisma/client';
import { buildMeta } from '@oficina/shared';
import { BusinessRuleError, NotFoundError } from '../../lib/errors.js';
import type { AtualizarFornecedorBody, CriarFornecedorBody, ListarFornecedoresQuery } from './fornecedores.schema.js';

export class FornecedorService {
  constructor(private prisma: PrismaClient) {}

  async listar(params: ListarFornecedoresQuery) {
    const where = {
      deletedAt: null,
      ...(typeof params.ativo === 'boolean' ? { ativo: params.ativo } : {}),
      ...(params.search
        ? {
            OR: [
              { nome: { contains: params.search, mode: 'insensitive' as const } },
              { documento: { contains: params.search, mode: 'insensitive' as const } },
              { email: { contains: params.search, mode: 'insensitive' as const } },
              { telefone: { contains: params.search, mode: 'insensitive' as const } },
              { contato: { contains: params.search, mode: 'insensitive' as const } },
            ],
          }
        : {}),
    };

    const [total, data] = await Promise.all([
      this.prisma.fornecedor.count({ where }),
      this.prisma.fornecedor.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (params.page - 1) * params.pageSize,
        take: params.pageSize,
      }),
    ]);

    return { data, meta: buildMeta(total, params.page, params.pageSize) };
  }

  async buscarPorId(id: string) {
    const fornecedor = await this.prisma.fornecedor.findFirst({
      where: { id, deletedAt: null },
    });
    if (!fornecedor) throw new NotFoundError('Fornecedor não encontrado');
    return { data: fornecedor };
  }

  async criar(data: CriarFornecedorBody, userId: string) {
    const created = await this.prisma.fornecedor.create({
      data: { ...data, createdBy: userId },
    });
    return { data: created, message: 'Fornecedor criado com sucesso' };
  }

  async atualizar(id: string, data: AtualizarFornecedorBody, userId: string) {
    const existing = await this.prisma.fornecedor.findFirst({ where: { id, deletedAt: null } });
    if (!existing) throw new NotFoundError('Fornecedor não encontrado');

    const updated = await this.prisma.fornecedor.update({
      where: { id },
      data: { ...data, updatedBy: userId },
    });
    return { data: updated, message: 'Fornecedor atualizado com sucesso' };
  }

  async deletar(id: string, userId: string) {
    const existing = await this.prisma.fornecedor.findFirst({ where: { id, deletedAt: null } });
    if (!existing) throw new NotFoundError('Fornecedor não encontrado');

    const pedidosAbertos = await this.prisma.pedidoCompra.count({
      where: { fornecedorId: id, deletedAt: null, status: { in: ['RASCUNHO', 'ENVIADO'] } },
    });
    if (pedidosAbertos > 0) {
      throw new BusinessRuleError('Não é possível excluir o fornecedor: existe pedido de compra em aberto.');
    }

    await this.prisma.fornecedor.update({
      where: { id },
      data: { deletedAt: new Date(), updatedBy: userId },
    });
    return { data: { id }, message: 'Fornecedor removido com sucesso' };
  }
}

