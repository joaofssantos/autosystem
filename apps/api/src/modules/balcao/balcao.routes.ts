import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import {
  AtualizarVendaItemSchema,
  AtualizarVendaSchema,
  CancelarVendaSchema,
  CriarVendaSchema,
  FinalizarVendaSchema,
  ListarVendasQuerySchema,
  VendaItemSchema,
} from '@oficina/shared';

import { authMiddleware, requirePermission, tenantMiddleware } from '../../middleware/tenant.middleware.js';
import { invalidateDashboardCache } from '../dashboard/dashboard.cache.js';
import { invalidateRelatorioCache } from '../relatorios/relatorios.cache.js';
import { BalcaoService } from './balcao.service.js';

// Venda de balcão (W1-11). Ler: todos os papéis da equipe; criar/finalizar: dono, gerente e recepção;
// cancelar venda finalizada: dono e gerente (D-W111-9).

const IdParams = z.object({ id: z.string().uuid() });
const ItemParams = z.object({ id: z.string().uuid(), itemId: z.string().uuid() });
const LimitesQuery = z.object({ clienteId: z.string().uuid().optional() });

export async function balcaoRoutes(app: FastifyInstance) {
  const pre = (permission: Parameters<typeof requirePermission>[0]) => ({
    preHandler: [authMiddleware, tenantMiddleware, requirePermission(permission)],
  });
  const svc = (req: { prisma?: unknown }) => new BalcaoService(req.prisma as never);
  /** Finalizar/cancelar mexem em DRE, CMV, recebido e estoque: invalida os caches de relatório. */
  const invalidar = async (schema: string) => {
    await invalidateRelatorioCache(schema);
    await invalidateDashboardCache(schema);
  };

  app.get('/balcao/vendas', pre('balcao:read'), async (req) =>
    svc(req).listar(ListarVendasQuerySchema.parse(req.query)),
  );

  app.get('/balcao/limites-desconto', pre('balcao:read'), async (req) =>
    svc(req).limitesDesconto(req.user!, LimitesQuery.parse(req.query).clienteId ?? null),
  );

  app.post('/balcao/vendas', pre('balcao:write'), async (req) => svc(req).criar(CriarVendaSchema.parse(req.body ?? {}), req.user!));

  app.get('/balcao/vendas/:id', pre('balcao:read'), async (req) => svc(req).buscar(IdParams.parse(req.params).id));

  app.put('/balcao/vendas/:id', pre('balcao:write'), async (req) =>
    svc(req).atualizar(IdParams.parse(req.params).id, AtualizarVendaSchema.parse(req.body ?? {}), req.user!),
  );

  app.delete('/balcao/vendas/:id', pre('balcao:write'), async (req) =>
    svc(req).remover(IdParams.parse(req.params).id, req.user!),
  );

  app.post('/balcao/vendas/:id/itens', pre('balcao:write'), async (req) =>
    svc(req).adicionarItem(IdParams.parse(req.params).id, VendaItemSchema.parse(req.body), req.user!),
  );

  app.put('/balcao/vendas/:id/itens/:itemId', pre('balcao:write'), async (req) => {
    const p = ItemParams.parse(req.params);
    return svc(req).atualizarItem(p.id, p.itemId, AtualizarVendaItemSchema.parse(req.body), req.user!);
  });

  app.delete('/balcao/vendas/:id/itens/:itemId', pre('balcao:write'), async (req) => {
    const p = ItemParams.parse(req.params);
    return svc(req).removerItem(p.id, p.itemId);
  });

  app.post('/balcao/vendas/:id/finalizar', pre('balcao:write'), async (req) => {
    const r = await svc(req).finalizar(IdParams.parse(req.params).id, FinalizarVendaSchema.parse(req.body), req.user!);
    await invalidar(req.tenantSchema!);
    return r;
  });

  app.post('/balcao/vendas/:id/cancelar', pre('balcao:cancelar'), async (req) => {
    const r = await svc(req).cancelar(IdParams.parse(req.params).id, CancelarVendaSchema.parse(req.body ?? {}), req.user!);
    await invalidar(req.tenantSchema!);
    return r;
  });
}
