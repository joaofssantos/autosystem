import type { FastifyInstance } from 'fastify';

import { authMiddleware, requirePermission, tenantMiddleware } from '../../middleware/tenant.middleware.js';
import { DashboardService } from './dashboard.service.js';
import { GerencialQuerySchema } from './dashboard.schema.js';

export async function dashboardRoutes(app: FastifyInstance) {
  app.get(
    '/dashboard/operacional',
    { preHandler: [authMiddleware, tenantMiddleware, requirePermission('dashboard:operacional')] },
    async (req) => {
      const service = new DashboardService(req.prisma!);
      return { data: await service.operacional({ tenantSchema: req.tenantSchema!, role: req.user!.role, userId: req.user!.id }) };
    },
  );

  app.get(
    '/dashboard/gerencial',
    { preHandler: [authMiddleware, tenantMiddleware, requirePermission('dashboard:gerencial')] },
    async (req) => {
      const query = GerencialQuerySchema.parse(req.query);
      const service = new DashboardService(req.prisma!);
      return { data: await service.gerencial({ tenantSchema: req.tenantSchema!, query }) };
    },
  );

  app.get(
    '/dashboard/alertas',
    { preHandler: [authMiddleware, tenantMiddleware, requirePermission('dashboard:operacional')] },
    async (req) => {
      const service = new DashboardService(req.prisma!);
      return service.alertas({ role: req.user!.role, userId: req.user!.id });
    },
  );
}

