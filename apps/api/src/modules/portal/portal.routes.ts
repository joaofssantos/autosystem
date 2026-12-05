import type { FastifyInstance } from 'fastify';
import { AprovarOrcamentoSchema } from '@oficina/shared';

import { resolveSchemaFromHost } from '../../lib/tenant-host.js';
import { vincularTenantPublico } from '../../middleware/tenant.middleware.js';
import { portalAuthMiddleware } from './portal.middleware.js';
import { PortalService } from './portal.service.js';
import { OsParamsSchema, SolicitarOtpBodySchema, VerificarOtpBodySchema } from './portal.schema.js';

function resolveTenantSchema(req: { headers: Record<string, unknown> }): string {
  const host = String((req.headers as Record<string, unknown>).host ?? '');
  const fromHost = resolveSchemaFromHost(host);
  if (fromHost) return fromHost;
  return process.env.DEV_TENANT_SCHEMA ?? 'oficina_dev';
}

export async function portalRoutes(app: FastifyInstance) {
  // Auth (sem tenantMiddleware; tenant via host)
  app.post('/portal/auth/solicitar-otp', async (req) => {
    const body = SolicitarOtpBodySchema.parse(req.body);
    const tenantSchema = resolveTenantSchema(req);
    const prisma = await vincularTenantPublico(req, tenantSchema);
    const service = new PortalService(prisma);
    return service.solicitarOtp(body.telefone, tenantSchema);
  });

  app.post('/portal/auth/verificar-otp', async (req) => {
    const body = VerificarOtpBodySchema.parse(req.body);
    const tenantSchema = resolveTenantSchema(req);
    const prisma = await vincularTenantPublico(req, tenantSchema);
    const service = new PortalService(prisma);
    return service.verificarOtp(body.telefone, body.otp, tenantSchema);
  });

  // Portal protegido por JWT próprio
  app.get('/portal/os', { preHandler: [portalAuthMiddleware] }, async (req) => {
    const service = new PortalService(req.prisma!);
    return service.listarOs(req.user!.id);
  });

  app.get('/portal/os/:id', { preHandler: [portalAuthMiddleware] }, async (req) => {
    const params = OsParamsSchema.parse(req.params);
    const service = new PortalService(req.prisma!);
    return service.buscarOs(params.id, req.user!.id);
  });

  app.post('/portal/os/:id/aprovar', { preHandler: [portalAuthMiddleware] }, async (req) => {
    const params = OsParamsSchema.parse(req.params);
    const body = AprovarOrcamentoSchema.parse(req.body ?? {});
    const service = new PortalService(req.prisma!);
    return service.aprovarOrcamento(params.id, req.user!.id, body.itensAprovados, body.itensExibidos, body.versaoExibida);
  });
}

