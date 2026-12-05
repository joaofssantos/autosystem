import { TenantInexistenteError } from './prisma-tenant.js';

/**
 * Subdomínio do Host → schema da oficina (`-` vira `_`). `null` = Host sem oficina (localhost, www,
 * app). `_` não é válido em hostname e é recusado (404): senão `a-b` e `a_b` cairiam no mesmo schema.
 */
export function resolveSchemaFromHost(host: string): string | null {
  const hostname = (host.split(':')[0] ?? host).toLowerCase();
  const subdomain = hostname.split('.')[0] ?? '';
  if (!subdomain || subdomain === 'www' || subdomain === 'app' || subdomain === 'localhost') return null;
  if (subdomain.includes('_')) throw new TenantInexistenteError();
  return `oficina_${subdomain.replace(/-/g, '_')}`;
}

