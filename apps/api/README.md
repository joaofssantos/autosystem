# @oficina/api

API Fastify + Prisma (PostgreSQL) do autosystem.

## Multi-tenant: um schema por oficina

Cada oficina (tenant) tem o próprio schema no PostgreSQL, com as mesmas tabelas (`prisma/schema.prisma`).
O schema vem do token (`tenantSchema`) e `getPrismaClient(schema)` (`src/lib/prisma-tenant.ts`) devolve
um `PrismaClient` exclusivo daquele schema: a `DATABASE_URL` é reescrita com `?schema=<tenant>`, então
as queries do Prisma, as transações e o SQL cru (`$queryRaw`, `FOR UPDATE`, relatórios) rodam todos no
schema do tenant. Não existe fallback para `public`.

- Nome de schema aceito: `^[a-z_][a-z0-9_]{0,62}$`, sem `pg_*` nem `information_schema`. Qualquer outro
  é recusado (403) antes de tocar no banco.
- `public` só vale como tenant no modo dev explícito: `DEV_TENANT_SCHEMA=public` com `NODE_ENV` diferente
  de `production` (dev local e CI).
- `TENANT_DB_CONNECTION_LIMIT` (padrão 5): tamanho do pool de cada tenant.
- Não use `pgbouncer=true` (modo transação) na `DATABASE_URL`: nele o Prisma não define o `search_path`
  da conexão e o SQL cru deixaria de enxergar o schema do tenant.

### Migrações por tenant

```bash
# todos os schemas que já têm a tabela _prisma_migrations
npm run db:migrate:tenants -w apps/api

# schemas específicos (cria o schema se ainda não existir — provisiona uma oficina nova)
npm run db:migrate:tenants -w apps/api -- oficina_acme oficina_beta
```

`npm run db:migrate:prod -w apps/api` continua migrando só o schema da `DATABASE_URL` (o `public` no
dev/CI). O script só roda `prisma migrate deploy` (migrações aditivas); nunca reseta nem apaga dados.

### Jobs

Os jobs agendados (recorrência de despesas, lembretes de CRM, alerta de estoque) rodam para todos os
tenants: a lista vem dos schemas que têm `_prisma_migrations`. Cada tenant usa o próprio cliente e a
falha de um é registrada sem impedir os outros (o job termina marcado como falho, citando os schemas).
Jobs disparados por uma requisição (exportar relatório, pesquisa de veículo, WhatsApp) carregam o
`tenantSchema` de quem pediu.

## Dev local

```bash
cp .env.example .env   # DEV_TENANT_SCHEMA=public
npm run db:migrate:prod -w apps/api
npm run db:seed:dev -w apps/api
npm run dev -w apps/api
```

## Testes

`npm run test -w apps/api` usa o Postgres da `DATABASE_URL` (o CI só roda `migrate deploy`, sem seed).
`test/tenant-isolamento.integration.test.ts` migra dois schemas próprios (`tenant_iso_a`,
`tenant_iso_b`) e confere o isolamento entre eles.
