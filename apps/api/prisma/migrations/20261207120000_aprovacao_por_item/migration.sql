-- Aditiva: itens existentes ficam aprovados (default), sem backfill.
ALTER TABLE "os_itens" ADD COLUMN "aprovado" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN "aprovado_alterado_em" TIMESTAMP(3),
ADD COLUMN "aprovado_por" TEXT;

ALTER TABLE "configuracoes" ADD COLUMN "itens_nascem_aprovados" BOOLEAN NOT NULL DEFAULT true;
