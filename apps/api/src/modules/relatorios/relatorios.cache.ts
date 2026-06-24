import crypto from 'node:crypto';
import { redis } from '../../lib/redis.js';

export function hashFiltros(value: unknown): string {
  const json = stableStringify(value);
  return crypto.createHash('sha256').update(json).digest('hex').slice(0, 32);
}

function stableStringify(value: unknown): string {
  if (value === null || value === undefined) return String(value);
  if (typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${stableStringify(obj[k])}`).join(',')}}`;
}

export function relatorioCacheKey(params: { tipo: string; tenantSchema: string; filtrosHash: string }) {
  return `relatorio:${params.tipo}:${params.tenantSchema}:${params.filtrosHash}`;
}

export async function invalidateRelatorioCache(tenantSchema: string): Promise<void> {
  const pattern = `relatorio:*:${tenantSchema}:*`;
  let cursor = '0';
  do {
    const [next, keys] = await redis.scan(cursor, 'MATCH', pattern, 'COUNT', 200);
    cursor = next;
    if (keys.length) await redis.del(...keys);
  } while (cursor !== '0');
}

