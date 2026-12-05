-- Aditiva: faturamento separado da entrega (j-20261205-ht).
ALTER TABLE "ordens_servico" ADD COLUMN     "faturada_em" TIMESTAMP(3),
ADD COLUMN     "faturada_por" TEXT;

ALTER TABLE "configuracoes" ADD COLUMN     "faturar_somente_com_pagamento" BOOLEAN NOT NULL DEFAULT false;
