import { hasPermission, type Permission, type Role } from '@oficina/shared';
import { env } from './env.js';

const ROLES: Role[] = ['owner', 'manager', 'receptionist', 'mechanic', 'customer'];

type ClerkSessionLike = { lastActiveToken?: { getRawString?: () => string | null } | null };

function roleFromClerkToken(): Role | null {
  try {
    const clerk = (window as unknown as { Clerk?: { session?: ClerkSessionLike } }).Clerk;
    const raw = clerk?.session?.lastActiveToken?.getRawString?.();
    const payload = raw?.split('.')[1];
    if (!payload) return null;
    const json = JSON.parse(atob(payload.replace(/-/g, '+').replace(/_/g, '/'))) as { role?: string };
    return ROLES.includes(json.role as Role) ? (json.role as Role) : null;
  } catch {
    return null;
  }
}

/**
 * Papel do usuário no navegador. O servidor continua sendo a autoridade (403); aqui só escondemos
 * ações sem permissão. Em desenvolvimento com dev-token o backend assume owner; `localStorage.dev-role`
 * (só em DEV) permite simular outro papel para testar a UI.
 */
export function resolveRole(): Role {
  if (import.meta.env.DEV) {
    const forced = localStorage.getItem('dev-role') as Role | null;
    if (forced && ROLES.includes(forced)) return forced;
  }
  if (env.API_TOKEN === 'dev-token' || (import.meta.env.DEV && !env.API_TOKEN)) return 'owner';
  return roleFromClerkToken() ?? 'mechanic';
}

export function useCan(permission: Permission): boolean {
  return hasPermission(resolveRole(), permission);
}
