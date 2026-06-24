-- Add missing audit columns expected by Prisma model `Vaga`
-- The initial migration created `vagas` without `created_by` / `updated_by`,
-- causing runtime errors (500) on SELECT/INSERT.

ALTER TABLE "vagas" ADD COLUMN IF NOT EXISTS "created_by" TEXT;
ALTER TABLE "vagas" ADD COLUMN IF NOT EXISTS "updated_by" TEXT;

