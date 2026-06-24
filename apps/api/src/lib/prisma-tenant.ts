import { PrismaClient } from '@prisma/client';

const clientCache = new Map<string, PrismaClient>();

export function getPrismaClient(schema: string): PrismaClient {
  const cached = clientCache.get(schema);
  if (cached) return cached;

  const client = new PrismaClient({
    datasourceUrl: process.env.DATABASE_URL,
  });

  const proxied = client.$extends({
    query: {
      async $allOperations({ args, query }: { args: unknown; query: (args: unknown) => unknown }) {
        // Prefer o schema do tenant, mas mantém `public` como fallback (útil em ambientes locais
        // onde as migrations/seed ainda podem ter sido aplicadas apenas em `public`).
        await client.$executeRawUnsafe(`SET search_path TO "${schema}", public`);
        return query(args);
      },
    },
  }) as unknown as PrismaClient;

  clientCache.set(schema, proxied);
  return proxied;
}
