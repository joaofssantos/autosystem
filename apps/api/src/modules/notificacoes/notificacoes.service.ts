import { Prisma, type PrismaClient, type Role } from '@prisma/client';

import { NotFoundError } from '../../lib/errors.js';

export type NotificacaoTipo =
  | 'OS_PRONTA'
  | 'ESTOQUE_CRITICO'
  | 'ORCAMENTO_APROVADO'
  | 'OS_PARADA'
  | 'OS_ALOCADA';

export type CriarNotificacaoInput = {
  usuarioId: string;
  tipo: NotificacaoTipo;
  titulo: string;
  mensagem: string;
  link?: string | null;
};

export async function buscarUsuariosPorRoles(
  prisma: PrismaClient | Prisma.TransactionClient,
  roles: Role[],
): Promise<string[]> {
  const usuarios = await prisma.usuario.findMany({
    where: { deletedAt: null, ativo: true, role: { in: roles } },
    select: { id: true },
  });
  return usuarios.map((u) => u.id);
}

export class NotificacaoService {
  constructor(private prisma: PrismaClient | Prisma.TransactionClient) {}

  private async existeDuplicadaNosUltimos5Min(input: CriarNotificacaoInput) {
    const since = new Date(Date.now() - 5 * 60 * 1000);
    const existing = await this.prisma.notificacao.findFirst({
      where: {
        usuarioId: input.usuarioId,
        tipo: input.tipo,
        titulo: input.titulo,
        mensagem: input.mensagem,
        link: input.link ?? null,
        createdAt: { gte: since },
      },
      select: { id: true },
    });
    return Boolean(existing);
  }

  async criar(input: CriarNotificacaoInput) {
    const dup = await this.existeDuplicadaNosUltimos5Min(input);
    if (dup) {
      return { data: { ok: true }, message: 'Notificação já existente (dedupe)' };
    }

    await this.prisma.notificacao.create({
      data: {
        usuarioId: input.usuarioId,
        tipo: input.tipo,
        titulo: input.titulo,
        mensagem: input.mensagem,
        link: input.link ?? null,
      },
    });

    // manter no máximo 100 por usuário (remove as mais antigas)
    const excess = await this.prisma.notificacao.findMany({
      where: { usuarioId: input.usuarioId },
      orderBy: { createdAt: 'desc' },
      skip: 100,
      select: { id: true },
    });
    if (excess.length) {
      await this.prisma.notificacao.deleteMany({ where: { id: { in: excess.map((n) => n.id) } } });
    }

    return { data: { ok: true }, message: 'Notificação criada' };
  }

  async listar(usuarioId: string) {
    const [data, naoLidas] = await Promise.all([
      this.prisma.notificacao.findMany({
        where: { usuarioId },
        orderBy: { createdAt: 'desc' },
        take: 50,
      }),
      this.prisma.notificacao.count({ where: { usuarioId, lida: false } }),
    ]);

    return { data, naoLidas };
  }

  async marcarLida(id: string, usuarioId: string) {
    const existing = await this.prisma.notificacao.findFirst({
      where: { id, usuarioId },
      select: { id: true },
    });
    if (!existing) throw new NotFoundError('Notificação não encontrada');

    const updated = await this.prisma.notificacao.update({
      where: { id },
      data: { lida: true, lidaEm: new Date() },
    });
    return { data: updated, message: 'Notificação marcada como lida' };
  }

  async marcarTodasLidas(usuarioId: string) {
    await this.prisma.notificacao.updateMany({
      where: { usuarioId, lida: false },
      data: { lida: true, lidaEm: new Date() },
    });
    return { data: { ok: true }, message: 'Todas as notificações foram marcadas como lidas' };
  }
}
