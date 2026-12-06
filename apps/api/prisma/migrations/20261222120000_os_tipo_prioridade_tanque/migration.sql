-- W3-B — tipo de OS (cadastro), prioridade, nível do tanque e controle interno.
-- Aditiva: uma tabela nova + quatro colunas na OS (nulas/default false). Sem backfill, sem seed de tipos.

CREATE TYPE "NivelTanque" AS ENUM ('VAZIO', 'QUARTO', 'MEIO', 'TRES_QUARTOS', 'CHEIO');

CREATE TABLE "tipos_os" (
    "id" TEXT NOT NULL,
    "nome" TEXT NOT NULL,
    "ativo" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "created_by" TEXT,
    "updated_by" TEXT,
    "deleted_at" TIMESTAMP(3),

    CONSTRAINT "tipos_os_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "tipos_os_nome_ck" CHECK (char_length("nome") BETWEEN 1 AND 60)
);

ALTER TABLE "ordens_servico" ADD COLUMN "tipo_os_id" TEXT;
ALTER TABLE "ordens_servico" ADD COLUMN "prioridade" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "ordens_servico" ADD COLUMN "nivel_tanque" "NivelTanque";
ALTER TABLE "ordens_servico" ADD COLUMN "controle_interno" TEXT;
ALTER TABLE "ordens_servico" ADD CONSTRAINT "ordens_servico_controle_interno_ck" CHECK ("controle_interno" IS NULL OR char_length("controle_interno") BETWEEN 1 AND 40);

CREATE INDEX "ordens_servico_tipo_os_id_idx" ON "ordens_servico"("tipo_os_id");

ALTER TABLE "ordens_servico" ADD CONSTRAINT "ordens_servico_tipo_os_id_fkey" FOREIGN KEY ("tipo_os_id") REFERENCES "tipos_os"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
