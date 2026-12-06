import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import {
  AtualizarCategoriaFinanceiraSchema,
  BaixarTituloPagarSchema,
  CancelarTituloPagarSchema,
  CategoriaFinanceiraSchema,
  EditarTituloPagarSchema,
  LancarDespesaSchema,
  ListarTitulosPagarQuerySchema,
  MarcaCategoriaSchema,
  VisaoFinanceiraQuerySchema,
} from '@oficina/shared';

import { authMiddleware, requirePermission, tenantMiddleware } from '../../middleware/tenant.middleware.js';
import { CategoriasService } from './categorias.service.js';
import { IdParamsSchema } from './financeiro.schema.js';
import { gerarRecorrencias, PagarService } from './pagar.service.js';
import { visaoDoMes } from './visao.service.js';

// Contas a pagar manual (j-20261205-y3). Mesmas permissões do a receber; cancelar é como estornar.
export async function pagarRoutes(app: FastifyInstance) {
  const pre = (permission: Parameters<typeof requirePermission>[0]) => ({
    preHandler: [authMiddleware, tenantMiddleware, requirePermission(permission)],
  });
  const idDe = (params: unknown) => IdParamsSchema.parse(params).id;

  // ---------- Visão do mês (a receber × a pagar) ----------
  app.get('/financeiro/visao', pre('financeiro:read'), async (req) => ({
    data: await visaoDoMes(req.prisma!, VisaoFinanceiraQuerySchema.parse(req.query).mes),
  }));

  // ---------- Categorias ----------
  app.get('/financeiro/categorias', pre('financeiro:read'), async (req) => new CategoriasService(req.prisma!).listar());

  app.post('/financeiro/categorias', pre('financeiro:config'), async (req) =>
    new CategoriasService(req.prisma!).criar(CategoriaFinanceiraSchema.parse(req.body), req.user!.id),
  );

  app.put('/financeiro/categorias/:id', pre('financeiro:config'), async (req) =>
    new CategoriasService(req.prisma!).atualizar(
      idDe(req.params),
      AtualizarCategoriaFinanceiraSchema.parse(req.body),
      req.user!.id,
    ),
  );

  // Só o dono (config:write) escolhe a categoria "de comissões".
  app.put('/financeiro/categorias/:id/comissao', pre('config:write'), async (req) =>
    new CategoriasService(req.prisma!).definirComissao(
      idDe(req.params),
      z.object({ comissao: z.boolean() }).parse(req.body).comissao,
      req.user!.id,
    ),
  );

  // K1 (W2-6): marcações de sistema (fornecedor de peças, impostos e comissões). Só o dono.
  app.put('/financeiro/categorias/:id/marca', pre('config:write'), async (req) => {
    const body = MarcaCategoriaSchema.parse(req.body);
    return new CategoriasService(req.prisma!).definirMarca(idDe(req.params), body.chave, body.marcada, req.user!.id);
  });

  app.delete('/financeiro/categorias/:id', pre('financeiro:config'), async (req) =>
    new CategoriasService(req.prisma!).remover(idDe(req.params), req.user!.id),
  );

  // ---------- Despesas e títulos a pagar ----------
  app.post('/financeiro/despesas', pre('financeiro:write'), async (req) =>
    new PagarService(req.prisma!).lancar(LancarDespesaSchema.parse(req.body ?? {}), req.user!.id),
  );

  app.post('/financeiro/despesas/gerar-recorrencias', pre('financeiro:write'), async (req) => {
    z.object({}).parse(req.body ?? {});
    return { data: { geradas: await gerarRecorrencias(req.prisma!) } };
  });

  app.get('/financeiro/titulos-pagar', pre('financeiro:read'), async (req) =>
    new PagarService(req.prisma!).listar(ListarTitulosPagarQuerySchema.parse(req.query)),
  );

  app.get('/financeiro/titulos-pagar/:id', pre('financeiro:read'), async (req) =>
    new PagarService(req.prisma!).detalhar(idDe(req.params)),
  );

  app.put('/financeiro/titulos-pagar/:id', pre('financeiro:write'), async (req) =>
    new PagarService(req.prisma!).editar(idDe(req.params), EditarTituloPagarSchema.parse(req.body ?? {}), req.user!.id),
  );

  app.post('/financeiro/titulos-pagar/:id/cancelar', pre('financeiro:estornar'), async (req) =>
    new PagarService(req.prisma!).cancelar(idDe(req.params), CancelarTituloPagarSchema.parse(req.body ?? {}), req.user!.id),
  );

  app.post('/financeiro/titulos-pagar/:id/baixas', pre('financeiro:write'), async (req) =>
    new PagarService(req.prisma!).baixar(idDe(req.params), BaixarTituloPagarSchema.parse(req.body ?? {}), req.user!.id),
  );

  app.post('/financeiro/baixas-pagar/:id/estornar', pre('financeiro:estornar'), async (req) =>
    new PagarService(req.prisma!).estornarBaixa(idDe(req.params), req.user!.id),
  );
}
