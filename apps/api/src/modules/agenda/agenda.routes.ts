import type { FastifyInstance } from 'fastify';
import { z } from 'zod';

import {
  AbrirOsAgendamentoSchema,
  AtualizarAgendamentoSchema,
  CriarAgendamentoSchema,
  ListarAgendaQuerySchema,
  SituacaoAgendamentoBodySchema,
} from '@oficina/shared';

import { authMiddleware, requirePermission, tenantMiddleware } from '../../middleware/tenant.middleware.js';
import { AgendaService } from './agenda.service.js';

const IdParamsSchema = z.object({ id: z.string().uuid() });

export async function agendaRoutes(app: FastifyInstance) {
  const ler = { preHandler: [authMiddleware, tenantMiddleware, requirePermission('agenda:read')] };
  const gravar = { preHandler: [authMiddleware, tenantMiddleware, requirePermission('agenda:write')] };
  const id = (params: unknown) => IdParamsSchema.parse(params).id;

  app.get('/agenda', ler, async (req) =>
    new AgendaService(req.prisma!).listar(ListarAgendaQuerySchema.parse(req.query)),
  );
  app.get('/agenda/atrasados', ler, async (req) => new AgendaService(req.prisma!).atrasados());
  app.get('/agenda/:id', ler, async (req) => new AgendaService(req.prisma!).buscar(id(req.params)));

  app.post('/agenda', gravar, async (req) =>
    new AgendaService(req.prisma!).criar(CriarAgendamentoSchema.parse(req.body), req.user!),
  );
  app.put('/agenda/:id', gravar, async (req) =>
    new AgendaService(req.prisma!).atualizar(id(req.params), AtualizarAgendamentoSchema.parse(req.body), req.user!),
  );
  app.post('/agenda/:id/situacao', gravar, async (req) => {
    const { situacao } = SituacaoAgendamentoBodySchema.parse(req.body);
    return new AgendaService(req.prisma!).mudarSituacao(id(req.params), situacao, req.user!);
  });
  app.delete('/agenda/:id', gravar, async (req) => new AgendaService(req.prisma!).remover(id(req.params), req.user!));

  app.post(
    '/agenda/:id/abrir-os',
    { preHandler: [...gravar.preHandler, requirePermission('os:write')] },
    async (req) =>
      new AgendaService(req.prisma!).abrirOs(id(req.params), AbrirOsAgendamentoSchema.parse(req.body), req.user!),
  );
}
