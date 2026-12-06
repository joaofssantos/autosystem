import Fastify from 'fastify';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import { Prisma } from '@prisma/client';
import { ZodError } from 'zod';

import { BusinessRuleError, ConflictError, ForbiddenError, TooManyRequestsError, NotFoundError, ValidationError } from './lib/errors.js';
import { env } from './lib/env.js';
import { TenantInvalidoError } from './lib/prisma-tenant.js';
import { registrarRemocaoDeCusto } from './lib/custo.js';
import { registrarLiberacaoTenant } from './middleware/tenant.middleware.js';
import { clientesRoutes } from './modules/clientes/clientes.routes.js';
import { veiculosRoutes } from './modules/veiculos/veiculos.routes.js';
import { funcionariosRoutes } from './modules/funcionarios/funcionarios.routes.js';
import { fornecedoresRoutes } from './modules/fornecedores/fornecedores.routes.js';
import { patioRoutes } from './modules/patio/patio.routes.js';
import { estoqueRoutes } from './modules/estoque/estoque.routes.js';
import { importacaoNfeRoutes } from './modules/estoque/nfe/importacao-nfe.routes.js';
import { servicosRoutes } from './modules/servicos/servicos.routes.js';
import { osRoutes } from './modules/os/os.routes.js';
import { contratoRoutes } from './modules/contrato/contrato.routes.js';
import { checklistRoutes, dviPublicRoutes } from './modules/checklist/checklist.routes.js';
import { dashboardRoutes } from './modules/dashboard/dashboard.routes.js';
import { tiposOsRoutes } from './modules/tipos-os/tipos-os.routes.js';
import { relatoriosRoutes } from './modules/relatorios/relatorios.routes.js';
import { pesquisaRoutes } from './modules/pesquisa/pesquisa.routes.js';
import { diagnosticoRoutes } from './modules/diagnostico/diagnostico.routes.js';
import { crmRoutes } from './modules/crm/crm.routes.js';
import { portalRoutes } from './modules/portal/portal.routes.js';
import { configuracoesRoutes } from './modules/configuracoes/configuracoes.routes.js';
import { usuariosRoutes } from './modules/usuarios/usuarios.routes.js';
import { notificacoesRoutes } from './modules/notificacoes/notificacoes.routes.js';
import { financeiroRoutes } from './modules/financeiro/financeiro.routes.js';
import { agendaRoutes } from './modules/agenda/agenda.routes.js';
import { preventivaRoutes } from './modules/preventiva/preventiva.routes.js';
import { restaurarRoutes } from './modules/restaurar/restaurar.routes.js';
import { balcaoRoutes } from './modules/balcao/balcao.routes.js';
import { pagarRoutes } from './modules/financeiro/pagar.routes.js';
import { registerEstoqueAlertaJob } from './jobs/estoque-alerta.job.js';
import { registerExportarRelatorioJob } from './jobs/exportar-relatorio.job.js';
import { registerPesquisaVeiculoJob } from './jobs/pesquisa-veiculo.job.js';
import { registerWhatsappJob } from './jobs/whatsapp.job.js';
import { registerCrmLembretesJob } from './jobs/crm-lembretes.job.js';
import { registerRecorrenciaDespesasJob } from './jobs/recorrencia-despesas.job.js';

export const app = Fastify({
  logger: {
    level: env.LOG_LEVEL,
    transport:
      env.NODE_ENV === 'development'
        ? { target: 'pino-pretty', options: { colorize: true } }
        : undefined,
  },
});

await app.register(helmet);
await app.register(cors, {
  origin: env.CORS_ORIGIN.split(',').map((s) => s.trim()),
  credentials: true,
});
await app.register(rateLimit, { max: env.RATE_LIMIT_MAX, timeWindow: '1 minute' });

// Devolve ao cache o cliente do tenant reservado pela requisição (ver vincularTenant).
registrarLiberacaoTenant(app);
// W2-9: quem não tem `custo:ver` nunca recebe custo/margem (remoção na API, não só na tela).
registrarRemocaoDeCusto(app);

app.setErrorHandler((err, req, reply) => {
  // H2: corpo JSON malformado/vazio (erro de parse do Fastify) é erro do cliente, não 500.
  const codigoFastify = (err as { code?: string }).code ?? '';
  const erroDeParse =
    (err as { statusCode?: number }).statusCode === 400 &&
    (err instanceof SyntaxError || codigoFastify.startsWith('FST_ERR_CTP_'));
  if (erroDeParse) {
    return reply.status(400).send({
      error: { code: 'INVALID_JSON', message: 'Corpo da requisição não é um JSON válido' },
    });
  }

  // M1 (W3-A): rate limit estourado é 429 com Retry-After (o @fastify/rate-limit lança erro com statusCode 429).
  if ((err as { statusCode?: number }).statusCode === 429) {
    const ttlMs = Number((err as { ttl?: number }).ttl);
    if (!reply.hasHeader('retry-after')) {
      reply.header('retry-after', Number.isFinite(ttlMs) && ttlMs > 0 ? Math.ceil(ttlMs / 1000) : 60);
    }
    return reply.status(429).send({
      error: { code: 'TOO_MANY_REQUESTS', message: 'Muitas requisições em pouco tempo. Aguarde alguns segundos e tente novamente.' },
    });
  }

  // I1 (W2-9): outros erros 4xx do Fastify (413 corpo grande, 415 media type...) respondem com o próprio status.
  const statusFastify = (err as { statusCode?: number }).statusCode;
  if (codigoFastify.startsWith('FST_ERR_') && statusFastify && statusFastify >= 400 && statusFastify < 500) {
    const codigo =
      statusFastify === 413 ? 'PAYLOAD_TOO_LARGE' : statusFastify === 415 ? 'UNSUPPORTED_MEDIA_TYPE' : 'BAD_REQUEST';
    const mensagem =
      statusFastify === 413
        ? 'Corpo da requisição maior que o limite permitido'
        : statusFastify === 415
          ? 'Tipo de conteúdo não suportado'
          : 'Requisição inválida';
    return reply.status(statusFastify).send({ error: { code: codigo, message: mensagem } });
  }

  if (err instanceof ZodError) {
    return reply.status(400).send({
      error: { code: 'VALIDATION_ERROR', message: 'Erro de validação', details: err.flatten() },
    });
  }

  if (err instanceof ValidationError) {
    return reply.status(400).send({ error: { code: err.code, message: err.message } });
  }

  if (err instanceof NotFoundError) {
    return reply.status(404).send({ error: { code: err.code, message: err.message } });
  }

  if (err instanceof BusinessRuleError) {
    return reply.status(422).send({ error: { code: 'BUSINESS_RULE', message: err.message } });
  }

  if (err instanceof TooManyRequestsError) {
    return reply.status(429).send({ error: { code: err.code, message: err.message } });
  }

  if (err instanceof ForbiddenError) {
    return reply.status(403).send({ error: { code: err.code, message: err.message } });
  }

  if (err instanceof TenantInvalidoError) {
    return reply.status(403).send({ error: { code: 'FORBIDDEN', message: 'Tenant inválido' } });
  }

  if (err instanceof ConflictError) {
    return reply.status(409).send({ error: { code: err.code, message: err.message } });
  }

  // BUG-001: violação de unicidade do Prisma (@unique / @@unique) em qualquer entidade —
  // captura genérica no error handler global para não vazar 500 + stack trace do Prisma.
  if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
    const campo = (err.meta?.target as string[] | undefined)?.join(', ') ?? 'campo único';
    return reply.status(409).send({
      error: { code: 'CONFLICT', message: `Já existe um registro com o mesmo valor para: ${campo}` },
    });
  }

  // Erro não mapeado: loga internamente (server-side) mas nunca expõe stack/mensagem interna ao cliente.
  req.log.error(err);
  return reply.status(500).send({ error: { code: 'INTERNAL_ERROR', message: 'Erro interno' } });
});

app.get('/health', async () => {
  return { status: 'ok', timestamp: new Date().toISOString() };
});

// Conveniência local: evita confusão ao abrir `http://localhost:3333/` no browser.
app.get('/', async () => {
  return { status: 'ok', service: 'oficina-api', health: '/health', api: '/api/v1' };
});

// Módulos (routes/plugins), por diretório em `src/modules/*`:
await app.register(clientesRoutes, { prefix: '/api/v1' });
await app.register(veiculosRoutes, { prefix: '/api/v1' });
await app.register(funcionariosRoutes, { prefix: '/api/v1' });
await app.register(fornecedoresRoutes, { prefix: '/api/v1' });
await app.register(patioRoutes, { prefix: '/api/v1' });
await app.register(estoqueRoutes, { prefix: '/api/v1' });
await app.register(importacaoNfeRoutes, { prefix: '/api/v1' });
await app.register(servicosRoutes, { prefix: '/api/v1' });
await app.register(osRoutes, { prefix: '/api/v1' });
await app.register(contratoRoutes, { prefix: '/api/v1' });
await app.register(checklistRoutes, { prefix: '/api/v1' });
await app.register(dashboardRoutes, { prefix: '/api/v1' });
await app.register(tiposOsRoutes, { prefix: '/api/v1' });
await app.register(relatoriosRoutes, { prefix: '/api/v1' });
await app.register(pesquisaRoutes, { prefix: '/api/v1' });
await app.register(diagnosticoRoutes, { prefix: '/api/v1' });
await app.register(crmRoutes, { prefix: '/api/v1' });
await app.register(portalRoutes, { prefix: '/api/v1' });
await app.register(configuracoesRoutes, { prefix: '/api/v1' });
await app.register(usuariosRoutes, { prefix: '/api/v1' });
await app.register(notificacoesRoutes, { prefix: '/api/v1' });
await app.register(financeiroRoutes, { prefix: '/api/v1' });
await app.register(pagarRoutes, { prefix: '/api/v1' });
await app.register(agendaRoutes, { prefix: '/api/v1' });
await app.register(preventivaRoutes, { prefix: '/api/v1' });
await app.register(balcaoRoutes, { prefix: '/api/v1' });
await app.register(restaurarRoutes, { prefix: '/api/v1' });

// Rota pública (sem auth/tenant middleware)
await app.register(dviPublicRoutes);

await registerEstoqueAlertaJob();
await registerExportarRelatorioJob();
await registerPesquisaVeiculoJob();
await registerWhatsappJob();
await registerCrmLembretesJob();
await registerRecorrenciaDespesasJob();

if (process.env.NO_LISTEN !== '1') {
  await app.listen({ port: env.PORT, host: env.HOST });
}
