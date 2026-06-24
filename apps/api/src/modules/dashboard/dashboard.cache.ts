import { redis } from '../../lib/redis.js';

export function dashboardCacheKey(params: { tenantSchema: string; periodo: string; de: string; ate: string }) {
  return `dashboard:${params.tenantSchema}:${params.periodo}:${params.de}:${params.ate}`;
}

export async function invalidateDashboardCache(tenantSchema: string): Promise<void> {
  // Remove todas as chaves do dashboard para o tenant (cache curto, operação aceitável).
  const pattern = `dashboard:${tenantSchema}:*`;
  let cursor = '0';
  do {
    const [next, keys] = await redis.scan(cursor, 'MATCH', pattern, 'COUNT', 200);
    cursor = next;
    if (keys.length) await redis.del(...keys);
  } while (cursor !== '0');
}

