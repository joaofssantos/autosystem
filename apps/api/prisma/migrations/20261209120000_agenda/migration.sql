-- Aditiva: agenda simples (W1-9).
-- CreateEnum
CREATE TYPE "SituacaoAgendamento" AS ENUM ('ABERTO', 'REALIZADO', 'CANCELADO');

-- CreateTable
CREATE TABLE "agendamentos" (
    "id" TEXT NOT NULL,
    "inicio" TIMESTAMP(3) NOT NULL,
    "duracao_min" INTEGER NOT NULL DEFAULT 60,
    "cliente_id" TEXT NOT NULL,
    "veiculo_id" TEXT,
    "descricao" TEXT,
    "situacao" "SituacaoAgendamento" NOT NULL DEFAULT 'ABERTO',
    "ordem_servico_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "created_by" TEXT,
    "updated_by" TEXT,
    "deleted_at" TIMESTAMP(3),

    CONSTRAINT "agendamentos_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "agendamentos_inicio_idx" ON "agendamentos"("inicio");

-- CreateIndex
CREATE INDEX "agendamentos_situacao_inicio_idx" ON "agendamentos"("situacao", "inicio");

-- AddForeignKey
ALTER TABLE "agendamentos" ADD CONSTRAINT "agendamentos_cliente_id_fkey" FOREIGN KEY ("cliente_id") REFERENCES "clientes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "agendamentos" ADD CONSTRAINT "agendamentos_veiculo_id_fkey" FOREIGN KEY ("veiculo_id") REFERENCES "veiculos"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "agendamentos" ADD CONSTRAINT "agendamentos_ordem_servico_id_fkey" FOREIGN KEY ("ordem_servico_id") REFERENCES "ordens_servico"("id") ON DELETE SET NULL ON UPDATE CASCADE;

