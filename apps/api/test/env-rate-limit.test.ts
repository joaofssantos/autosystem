import { describe, expect, it } from 'vitest';

process.env.DATABASE_URL ??= 'postgresql://x@127.0.0.1:1/x';
process.env.REDIS_URL ??= 'redis://127.0.0.1:1';

const { EnvSchema } = await import('../src/lib/env.js');
const base = { DATABASE_URL: 'x', REDIS_URL: 'x' };
const max = (v?: string) => EnvSchema.parse({ ...base, ...(v === undefined ? {} : { RATE_LIMIT_MAX: v }) }).RATE_LIMIT_MAX;

describe('RATE_LIMIT_MAX', () => {
  it('ausente ou vazio usa o padrão 300 (nunca 0)', () => {
    expect(max()).toBe(300);
    expect(max('')).toBe(300);
    expect(max('   ')).toBe(300);
  });
  it('aceita inteiro positivo e rejeita 0, negativo e lixo', () => {
    expect(max('1000')).toBe(1000);
    for (const v of ['0', '-1', 'abc', '1.5']) expect(() => max(v), v).toThrow();
  });
});
