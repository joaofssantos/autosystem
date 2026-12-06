-- W2-6 dias úteis do mês. Aditiva: tabela nova (sem registro = mês "não informado").
CREATE TABLE "calendarios_uteis" (
    "id" TEXT NOT NULL,
    "mes" TEXT NOT NULL,
    "dias" INTEGER[],
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "updated_by" TEXT,

    CONSTRAINT "calendarios_uteis_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "calendarios_uteis_mes_key" ON "calendarios_uteis"("mes");
