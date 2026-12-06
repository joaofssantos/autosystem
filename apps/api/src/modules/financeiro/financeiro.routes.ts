import type { FastifyInstance } from 'fastify';

import { authMiddleware, requirePermission, tenantMiddleware } from '../../middleware/tenant.middleware.js';
import { invalidateRelatorioCache } from '../relatorios/relatorios.cache.js';
import { EnviarCobrancaSchema } from '@oficina/shared';
import { z } from 'zod';

import { CobrancaService } from './cobranca.service.js';
import { FinanceiroService } from './financeiro.service.js';
import {
  AtualizarContaBodySchema,
  AtualizarFormaBodySchema,
  BaixarTituloBodySchema,
  CriarContaBodySchema,
  CriarFormaBodySchema,
  EstornarPagamentoBodySchema,
  IdParamsSchema,
  LancarPagamentoBodySchema,
  ListarTitulosQuerySchemaApi,
  PagamentoParamsSchema,
} from './financeiro.schema.js';

const ClienteParamsSchema = z.object({ clienteId: z.string().uuid() });

// Financeiro mínimo — specs/financeiro-minimo/spec.md.
// Pagamento, baixa e estorno mudam o "recebido no período" do relatório financeiro → invalidam o cache.

export async function financeiroRoutes(app: FastifyInstance) {
  const pre = (permission: Parameters<typeof requirePermission>[0]) => ({
    preHandler: [authMiddleware, tenantMiddleware, requirePermission(permission)],
  });

  // ---------- Contas ----------
  app.get('/financeiro/contas', pre('financeiro:read'), async (req) => {
    return new FinanceiroService(req.prisma!).listarContas();
  });

  app.post('/financeiro/contas', pre('financeiro:config'), async (req) => {
    const body = CriarContaBodySchema.parse(req.body);
    return new FinanceiroService(req.prisma!).criarConta(body, req.user!.id);
  });

  app.put('/financeiro/contas/:id', pre('financeiro:config'), async (req) => {
    const { id } = IdParamsSchema.parse(req.params);
    const body = AtualizarContaBodySchema.parse(req.body);
    return new FinanceiroService(req.prisma!).atualizarConta(id, body, req.user!.id);
  });

  app.delete('/financeiro/contas/:id', pre('financeiro:config'), async (req) => {
    const { id } = IdParamsSchema.parse(req.params);
    return new FinanceiroService(req.prisma!).removerConta(id, req.user!.id);
  });

  // ---------- Formas de pagamento ----------
  app.get('/financeiro/formas-pagamento', pre('financeiro:read'), async (req) => {
    return new FinanceiroService(req.prisma!).listarFormas();
  });

  app.post('/financeiro/formas-pagamento', pre('financeiro:config'), async (req) => {
    const body = CriarFormaBodySchema.parse(req.body);
    return new FinanceiroService(req.prisma!).criarForma(body, req.user!.id);
  });

  app.put('/financeiro/formas-pagamento/:id', pre('financeiro:config'), async (req) => {
    const { id } = IdParamsSchema.parse(req.params);
    const body = AtualizarFormaBodySchema.parse(req.body);
    return new FinanceiroService(req.prisma!).atualizarForma(id, body, req.user!.id);
  });

  app.delete('/financeiro/formas-pagamento/:id', pre('financeiro:config'), async (req) => {
    const { id } = IdParamsSchema.parse(req.params);
    return new FinanceiroService(req.prisma!).removerForma(id, req.user!.id);
  });

  // ---------- Pagamentos da OS ----------
  app.get('/os/:id/pagamentos', pre('financeiro:read'), async (req) => {
    const { id } = IdParamsSchema.parse(req.params);
    return new FinanceiroService(req.prisma!).pagamentosDaOs(id);
  });

  app.post('/os/:id/pagamentos', pre('financeiro:write'), async (req) => {
    const { id } = IdParamsSchema.parse(req.params);
    const body = LancarPagamentoBodySchema.parse(req.body ?? {});
    const res = await new FinanceiroService(req.prisma!).lancarPagamento(id, body, req.user!.id);
    await invalidateRelatorioCache(req.tenantSchema!);
    return res;
  });

  app.post('/os/:id/pagamentos/:pagamentoId/estornar', pre('financeiro:estornar'), async (req) => {
    const { id, pagamentoId } = PagamentoParamsSchema.parse(req.params);
    const body = EstornarPagamentoBodySchema.parse(req.body ?? {});
    const res = await new FinanceiroService(req.prisma!).estornarPagamento(id, pagamentoId, body, req.user!.id);
    await invalidateRelatorioCache(req.tenantSchema!);
    return res;
  });

  // ---------- Títulos a receber ----------
  app.get('/financeiro/titulos', pre('financeiro:read'), async (req) => {
    const query = ListarTitulosQuerySchemaApi.parse(req.query);
    return new FinanceiroService(req.prisma!).listarTitulos(query);
  });

  app.post('/financeiro/titulos/:id/baixas', pre('financeiro:write'), async (req) => {
    const { id } = IdParamsSchema.parse(req.params);
    const body = BaixarTituloBodySchema.parse(req.body ?? {});
    const res = await new FinanceiroService(req.prisma!).baixarTitulo(id, body, req.user!.id);
    await invalidateRelatorioCache(req.tenantSchema!);
    return res;
  });

  // ---------- Inadimplência ----------
  app.get('/financeiro/inadimplentes', pre('financeiro:read'), async (req) => {
    return new FinanceiroService(req.prisma!).inadimplentes();
  });
  // Cobrança por mensagem (W1-6): financeiro:write (mecânico 403); `forcar` só o dono.
  app.post('/financeiro/inadimplentes/:clienteId/cobrar', pre('financeiro:write'), async (req) => {
    const { clienteId } = ClienteParamsSchema.parse(req.params);
    const body = EnviarCobrancaSchema.parse(req.body ?? {});
    return new CobrancaService(req.prisma!).cobrar(clienteId, body, req.user!, req.tenantSchema!);
  });
}
