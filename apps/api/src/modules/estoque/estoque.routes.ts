import type { FastifyInstance } from 'fastify';
import { z } from 'zod';

import { authMiddleware, requirePermission, tenantMiddleware } from '../../middleware/tenant.middleware.js';
import { assegurarGravarCusto } from '../../lib/custo.js';
import { EstoqueService } from './estoque.service.js';
import {
  AtualizarPedidoBodySchema,
  AtualizarProdutoBodySchema,
  CriarPedidoBodySchema,
  CriarProdutoBodySchema,
  ListarMovimentacoesQuerySchema,
  ListarPedidosQuerySchema,
  ListarProdutosQuerySchema,
  RegistrarMovimentacaoBodySchema,
} from './estoque.schema.js';

const IdParamsSchema = z.object({ id: z.string().uuid() });

export async function estoqueRoutes(app: FastifyInstance) {
  app.get(
    '/estoque/produtos',
    { preHandler: [authMiddleware, tenantMiddleware, requirePermission('estoque:read')] },
    async (req) => {
      const query = ListarProdutosQuerySchema.parse(req.query);
      const service = new EstoqueService(req.prisma!);
      return service.listarProdutos(query);
    },
  );

  app.get(
    '/estoque/produtos/alertas',
    { preHandler: [authMiddleware, tenantMiddleware, requirePermission('estoque:read')] },
    async (req) => {
      const service = new EstoqueService(req.prisma!);
      return service.listarAlertas();
    },
  );

  app.post(
    '/estoque/produtos',
    { preHandler: [authMiddleware, tenantMiddleware, requirePermission('estoque:write')] },
    async (req) => {
      // BUG-005: `estoque` nunca é aceito na criação — estoque só muda via MovimentacaoEstoque
      // (ver specs/modules/03-estoque/spec-completo.md). O schema já não declara o campo, então
      // o Zod o descarta silenciosamente; aqui apenas avisamos no log quando o client o envia.
      if (req.body && typeof req.body === 'object' && 'estoque' in (req.body as Record<string, unknown>)) {
        req.log.warn(
          { body: req.body },
          'POST /estoque/produtos: campo "estoque" enviado no payload foi ignorado — produto é sempre criado com estoque=0; use POST /estoque/movimentacoes (tipo ENTRADA) para dar entrada inicial.',
        );
      }
      assegurarGravarCusto(req.user!.role, req.body);
      const body = CriarProdutoBodySchema.parse(req.body);
      const service = new EstoqueService(req.prisma!);
      return service.criarProduto(body, req.user!.id);
    },
  );

  app.get(
    '/estoque/produtos/:id',
    { preHandler: [authMiddleware, tenantMiddleware, requirePermission('estoque:read')] },
    async (req) => {
      const params = IdParamsSchema.parse(req.params);
      const service = new EstoqueService(req.prisma!);
      return service.buscarProduto(params.id);
    },
  );

  app.put(
    '/estoque/produtos/:id',
    { preHandler: [authMiddleware, tenantMiddleware, requirePermission('estoque:write')] },
    async (req) => {
      const params = IdParamsSchema.parse(req.params);
      assegurarGravarCusto(req.user!.role, req.body);
      const body = AtualizarProdutoBodySchema.parse(req.body);
      const service = new EstoqueService(req.prisma!);
      return service.atualizarProduto(params.id, body, req.user!.id);
    },
  );

  app.delete(
    '/estoque/produtos/:id',
    { preHandler: [authMiddleware, tenantMiddleware, requirePermission('estoque:delete')] },
    async (req) => {
      const params = IdParamsSchema.parse(req.params);
      const service = new EstoqueService(req.prisma!);
      return service.inativarProduto(params.id, req.user!.id);
    },
  );

  app.get(
    '/estoque/movimentacoes',
    { preHandler: [authMiddleware, tenantMiddleware, requirePermission('estoque:read')] },
    async (req) => {
      const query = ListarMovimentacoesQuerySchema.parse(req.query);
      const service = new EstoqueService(req.prisma!);
      return service.listarMovimentacoes(query);
    },
  );

  app.post(
    '/estoque/movimentacoes',
    { preHandler: [authMiddleware, tenantMiddleware, requirePermission('estoque:write')] },
    async (req) => {
      assegurarGravarCusto(req.user!.role, req.body);
      const body = RegistrarMovimentacaoBodySchema.parse(req.body);
      const service = new EstoqueService(req.prisma!);
      return service.registrarMovimentacao(body, req.user!.id);
    },
  );

  app.get(
    '/estoque/pedidos',
    { preHandler: [authMiddleware, tenantMiddleware, requirePermission('estoque:read')] },
    async (req) => {
      const query = ListarPedidosQuerySchema.parse(req.query);
      const service = new EstoqueService(req.prisma!);
      return service.listarPedidos(query);
    },
  );

  app.post(
    '/estoque/pedidos',
    { preHandler: [authMiddleware, tenantMiddleware, requirePermission('estoque:write')] },
    async (req) => {
      const body = CriarPedidoBodySchema.parse(req.body);
      const service = new EstoqueService(req.prisma!);
      return service.criarPedido(body, req.user!.id);
    },
  );

  app.get(
    '/estoque/pedidos/:id',
    { preHandler: [authMiddleware, tenantMiddleware, requirePermission('estoque:read')] },
    async (req) => {
      const params = IdParamsSchema.parse(req.params);
      const service = new EstoqueService(req.prisma!);
      return service.buscarPedido(params.id);
    },
  );

  app.put(
    '/estoque/pedidos/:id',
    { preHandler: [authMiddleware, tenantMiddleware, requirePermission('estoque:write')] },
    async (req) => {
      const params = IdParamsSchema.parse(req.params);
      const body = AtualizarPedidoBodySchema.parse(req.body);
      const service = new EstoqueService(req.prisma!);
      return service.atualizarPedido(params.id, body);
    },
  );

  app.post(
    '/estoque/pedidos/:id/enviar',
    { preHandler: [authMiddleware, tenantMiddleware, requirePermission('estoque:write')] },
    async (req) => {
      const params = IdParamsSchema.parse(req.params);
      const service = new EstoqueService(req.prisma!);
      return service.enviarPedido(params.id, req.user!.id);
    },
  );

  app.post(
    '/estoque/pedidos/:id/receber',
    { preHandler: [authMiddleware, tenantMiddleware, requirePermission('estoque:write')] },
    async (req) => {
      const params = IdParamsSchema.parse(req.params);
      const service = new EstoqueService(req.prisma!);
      return service.receberPedido(params.id, req.user!.id);
    },
  );

  app.post(
    '/estoque/pedidos/:id/cancelar',
    { preHandler: [authMiddleware, tenantMiddleware, requirePermission('estoque:write')] },
    async (req) => {
      const params = IdParamsSchema.parse(req.params);
      const service = new EstoqueService(req.prisma!);
      return service.cancelarPedido(params.id, req.user!.id);
    },
  );
}

