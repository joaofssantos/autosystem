import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { LimitesDescontoSchema } from '@oficina/shared';

import { NotFoundError } from '../../lib/errors.js';
import { authMiddleware, requirePermission, tenantMiddleware } from '../../middleware/tenant.middleware.js';

// Só o que o limite de desconto precisa: listar usuários e gravar os limites. Apenas o dono (config:write).

const IdParamsSchema = z.object({ id: z.string().uuid() });
const SELECT = {
  id: true,
  nome: true,
  email: true,
  role: true,
  ativo: true,
  limiteDescontoPecas: true,
  limiteDescontoServicos: true,
} as const;

export async function usuariosRoutes(app: FastifyInstance) {
  const preHandler = [authMiddleware, tenantMiddleware, requirePermission('config:write')];

  app.get('/usuarios', { preHandler }, async (req) => ({
    data: await req.prisma!.usuario.findMany({ where: { deletedAt: null }, orderBy: { nome: 'asc' }, select: SELECT }),
  }));

  app.put('/usuarios/:id/limites-desconto', { preHandler }, async (req) => {
    const { id } = IdParamsSchema.parse(req.params);
    const body = LimitesDescontoSchema.parse(req.body);
    const existe = await req.prisma!.usuario.findFirst({ where: { id, deletedAt: null }, select: { id: true } });
    if (!existe) throw new NotFoundError('Usuário não encontrado');
    const data = await req.prisma!.usuario.update({ where: { id }, data: body, select: SELECT });
    return { data, message: 'Limites de desconto atualizados' };
  });
}
