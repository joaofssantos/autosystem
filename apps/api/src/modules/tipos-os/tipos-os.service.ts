import { Prisma, type PrismaClient } from '@prisma/client';
import type { AtualizarTipoOsBody, ListarTiposOsQuery, TipoOsBody } from '@oficina/shared';

import { BusinessRuleError, NotFoundError, ValidationError } from '../../lib/errors.js';

// W3-B / D-W3B-1 — cadastro de tipos de OS por tenant. Inativar não apaga (continua nas OS antigas e nos relatórios);
// excluir (soft delete) só sem nenhuma OS usando. Nome único entre os ativos (sem diferenciar maiúscula).

type Db = PrismaClient | Prisma.TransactionClient;

export class TipoOsService {
  constructor(private prisma: PrismaClient) {}

  async listar(q: ListarTiposOsQuery) {
    const data = await this.prisma.tipoOs.findMany({
      where: {
        deletedAt: null,
        ...(typeof q.ativo === 'boolean' ? { ativo: q.ativo } : {}),
        ...(q.search ? { nome: { contains: q.search, mode: 'insensitive' as const } } : {}),
      },
      orderBy: [{ nome: 'asc' }, { id: 'asc' }],
      include: { _count: { select: { ordens: true } } },
    });
    return { data: data.map(({ _count, ...t }) => ({ ...t, totalOs: _count.ordens })) };
  }

  /** Opções de escolha na OS: só os ativos, só id e nome (quem abre OS não precisa de `config:read`). */
  async opcoes() {
    const data = await this.prisma.tipoOs.findMany({
      where: { deletedAt: null, ativo: true },
      orderBy: [{ nome: 'asc' }, { id: 'asc' }],
      select: { id: true, nome: true },
    });
    return { data };
  }

  private async assegurarNomeLivre(tx: Db, nome: string, ignorarId?: string) {
    const outro = await tx.tipoOs.findFirst({
      where: { deletedAt: null, ativo: true, nome: { equals: nome, mode: 'insensitive' }, ...(ignorarId ? { id: { not: ignorarId } } : {}) },
      select: { id: true },
    });
    if (outro) throw new ValidationError('Já existe um tipo de OS ativo com esse nome');
  }

  /** Serializa criar/editar/reativar do tenant: a checagem de nome único e a gravação não correm em paralelo. */
  private async travarNomes(tx: Prisma.TransactionClient) {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(current_schema() || ':tipos_os_nome'))`;
  }

  async criar(body: TipoOsBody, userId: string) {
    const created = await this.prisma.$transaction(async (tx) => {
      await this.travarNomes(tx);
      const ativo = body.ativo ?? true;
      if (ativo) await this.assegurarNomeLivre(tx, body.nome);
      return tx.tipoOs.create({ data: { nome: body.nome, ativo, createdBy: userId } });
    });
    return { data: created, message: 'Tipo de OS criado' };
  }

  async atualizar(id: string, body: AtualizarTipoOsBody, userId: string) {
    const updated = await this.prisma.$transaction(async (tx) => {
      await this.travarNomes(tx);
      const atual = await tx.tipoOs.findFirst({ where: { id, deletedAt: null } });
      if (!atual) throw new NotFoundError('Tipo de OS não encontrado');
      const nome = body.nome ?? atual.nome;
      const ativo = body.ativo ?? atual.ativo;
      if (ativo) await this.assegurarNomeLivre(tx, nome, id);
      return tx.tipoOs.update({ where: { id }, data: { nome, ativo, updatedBy: userId } });
    });
    return { data: updated, message: 'Tipo de OS atualizado' };
  }

  async deletar(id: string, userId: string) {
    await this.prisma.$transaction(async (tx) => {
      await this.travarNomes(tx);
      const atual = await tx.tipoOs.findFirst({ where: { id, deletedAt: null } });
      if (!atual) throw new NotFoundError('Tipo de OS não encontrado');
      // Conta também as OS excluídas: restaurar uma delas não pode apontar para um tipo apagado.
      const emUso = await tx.ordemServico.count({ where: { tipoOsId: id } });
      if (emUso > 0) {
        throw new BusinessRuleError(
          `Este tipo é usado por ${emUso} OS e não pode ser excluído. Inative o tipo para tirá-lo das listas de escolha.`,
        );
      }
      await tx.tipoOs.update({ where: { id }, data: { deletedAt: new Date(), updatedBy: userId } });
    });
    return { data: { id }, message: 'Tipo de OS removido' };
  }
}
