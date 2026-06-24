-- AlterTable
ALTER TABLE "ordens_servico" ADD COLUMN     "contrato_assinado" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "contrato_assinado_em" TIMESTAMP(3),
ADD COLUMN     "contrato_texto" TEXT,
ADD COLUMN     "contrato_url" TEXT;
