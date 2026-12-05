import { verifyToken } from '@clerk/backend';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';

import { hasPermission, type Permission, type Role } from '@oficina/shared';
import { ForbiddenError } from '../lib/errors.js';
import { env } from '../lib/env.js';
import {
  adquirirClienteTenant,
  assertTenantExiste,
  schemaTenantValido,
  TenantInexistenteError,
  TenantInvalidoError,
  type LeaseTenant,
} from '../lib/prisma-tenant.js';
import { sincronizarUsuario } from '../modules/usuarios/usuarios.sync.js';

type JwtPayload = {
  sub: string;
  role?: string;
  tenantSchema?: string;
  tenantId?: string;
  email?: string;
  name?: string;
  first_name?: string;
  last_name?: string;
};

declare module 'fastify' {
  interface FastifyRequest {
    user?: {
      id: string;
      role: Role;
      tenantSchema: string;
      tenantId: string;
      email?: string;
      nome?: string;
      /** Identidade vinda de um token do Clerk verificado (nunca no dev-token nem no portal). */
      verificado?: boolean;
    };
    tenantSchema?: string;
    prisma?: LeaseTenant['prisma'];
    /** Libera o cliente do tenant reservado por `vincularTenant` (ver registrarLiberacaoTenant). */
    liberarTenant?: () => void;
    /** O cliente HTTP fechou a conexão antes de receber a resposta. */
    conexaoAbortada?: boolean;
    /** O handler já terminou (a resposta está sendo enviada). */
    handlerTerminou?: boolean;
  }
}

/**
 * Verifica o token de sessão do Clerk: com `CLERK_JWT_KEY` (chave pública PEM, sem rede) ou com
 * `CLERK_SECRET_KEY` (busca o JWKS no Clerk). Lança se o token não valer ou se não houver chave.
 */
async function verifyClerkToken(token: string): Promise<JwtPayload> {
  const { CLERK_JWT_KEY: jwtKey, CLERK_SECRET_KEY: secretKey } = env;
  if (!jwtKey && !secretKey) throw new Error('CLERK_JWT_KEY/CLERK_SECRET_KEY não configurados');
  const authorizedParties = env.CLERK_AUTHORIZED_PARTIES?.split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  return (await verifyToken(token, {
    jwtKey,
    secretKey,
    ...(authorizedParties?.length ? { authorizedParties } : {}),
  })) as unknown as JwtPayload;
}

export async function authMiddleware(req: FastifyRequest, reply: FastifyReply) {
  const token = req.headers.authorization?.replace('Bearer ', '');
  if (!token) {
    return reply.status(401).send({ error: { code: 'UNAUTHORIZED', message: 'Token ausente' } });
  }

  if (env.NODE_ENV === 'development' && token === 'dev-token') {
    const tenantSchema = process.env.DEV_TENANT_SCHEMA ?? 'oficina_dev';
    req.user = {
      id: 'dev-user',
      role: 'owner',
      tenantSchema,
      tenantId: 'dev-tenant',
      email: 'dev@local',
    };
    return;
  }

  let payload: JwtPayload;
  try {
    payload = await verifyClerkToken(token);
  } catch (err) {
    req.log.warn({ motivo: err instanceof Error ? err.message : String(err) }, 'token recusado');
    return reply.status(401).send({ error: { code: 'UNAUTHORIZED', message: 'Token inválido' } });
  }

  req.user = {
    id: payload.sub,
    role: (payload.role as Role | undefined) ?? 'mechanic',
    tenantSchema: payload.tenantSchema ?? '',
    tenantId: payload.tenantId ?? '',
    email: payload.email,
    nome: payload.name ?? ([payload.first_name, payload.last_name].filter(Boolean).join(' ') || undefined),
    verificado: true,
  };
}

export async function tenantMiddleware(req: FastifyRequest, reply: FastifyReply) {
  const tenantSchema = req.user?.tenantSchema ?? null;
  if (!tenantSchema) {
    return reply.status(401).send({ error: { code: 'UNAUTHORIZED', message: 'Tenant não identificado' } });
  }
  // Nome de schema fora do padrão (ou `public` fora do modo dev) nunca chega ao banco.
  if (!schemaTenantValido(tenantSchema)) {
    return reply.status(403).send({ error: { code: 'FORBIDDEN', message: 'Tenant inválido' } });
  }

  await vincularTenant(req, tenantSchema);

  if (req.user?.verificado) {
    // A sincronização não pode derrubar o request: falhou, registra e segue (tenta de novo no próximo).
    await sincronizarUsuario(req.prisma!, tenantSchema, req.user).catch((err: unknown) => {
      req.log.error({ err }, 'falha ao sincronizar o usuário');
    });
    await recusarGravacaoDeDesativado(req);
  }
}

const METODOS_DE_LEITURA = new Set(['GET', 'HEAD', 'OPTIONS']);

/** Usuário removido (`deletedAt`) ou inativo (`ativo=false`) não opera: toda gravação é 403. */
async function recusarGravacaoDeDesativado(req: FastifyRequest) {
  if (METODOS_DE_LEITURA.has(req.method)) return;
  const usuario = await req.prisma!.usuario.findUnique({
    where: { clerkId: req.user!.id },
    select: { deletedAt: true, ativo: true },
  });
  if (usuario?.deletedAt) throw new ForbiddenError('Usuário removido: sem permissão para gravar');
  if (usuario && !usuario.ativo) throw new ForbiddenError('Usuário inativo: sem permissão para gravar');
}

/**
 * Confere que o tenant existe e reserva o cliente dele para esta requisição (liberado pelos hooks
 * de `registrarLiberacaoTenant`). Tenant inexistente → 404, sem criar cliente/pool.
 */
export async function vincularTenant(req: FastifyRequest, tenantSchema: string) {
  await assertTenantExiste(tenantSchema);
  req.liberarTenant?.();
  const lease = adquirirClienteTenant(tenantSchema);
  req.tenantSchema = tenantSchema;
  req.prisma = lease.prisma;
  req.liberarTenant = lease.liberar;
}

/**
 * Rotas públicas (portal, DVI): o tenant vem do Host, que é arbitrário. Nome inválido ou tenant
 * inexistente viram o mesmo 404 — nunca 403/500 nem um cliente para um schema que não existe.
 */
export async function vincularTenantPublico(req: FastifyRequest, tenantSchema: string | null) {
  if (!tenantSchema || !schemaTenantValido(tenantSchema)) throw new TenantInexistenteError();
  try {
    await vincularTenant(req, tenantSchema);
  } catch (err) {
    if (err instanceof TenantInvalidoError) throw new TenantInexistenteError();
    throw err;
  }
  return req.prisma!;
}

function liberarTenantDaRequisicao(req: FastifyRequest) {
  req.liberarTenant?.();
  req.liberarTenant = undefined;
}

/**
 * Hooks globais que devolvem o cliente do tenant ao fim da requisição. Caminho normal: `onResponse`.
 * Se o cliente HTTP aborta, `onResponse` não vem: libera no 'close' da resposta — mas só depois que
 * o handler terminou (`onSend`), para não soltar um cliente ainda em uso. Liberar é idempotente.
 */
export function registrarLiberacaoTenant(app: FastifyInstance) {
  app.addHook('onRequest', async (req, reply) => {
    reply.raw.once('close', () => {
      if (reply.raw.writableFinished) return;
      req.conexaoAbortada = true;
      if (req.handlerTerminou) liberarTenantDaRequisicao(req);
    });
  });
  app.addHook('onSend', async (req, _reply, payload) => {
    req.handlerTerminou = true;
    if (req.conexaoAbortada) liberarTenantDaRequisicao(req);
    return payload;
  });
  app.addHook('onResponse', async (req) => liberarTenantDaRequisicao(req));
}

export function requirePermission(permission: Permission) {
  return async function requirePermissionHandler(req: FastifyRequest) {
    if (!req.user) {
      throw new ForbiddenError('Usuário não autenticado');
    }
    if (!hasPermission(req.user.role, permission)) {
      throw new ForbiddenError('Sem permissão para esta ação');
    }
  };
}
