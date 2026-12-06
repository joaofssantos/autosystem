-- Aditiva: preventiva por validade (W1-10). Sem backfill.

-- Validade no cadastro (nulo = sem preventiva)
ALTER TABLE "produtos" ADD COLUMN "validade_meses" INTEGER, ADD COLUMN "validade_km" INTEGER;
ALTER TABLE "produtos" ADD CONSTRAINT "produtos_validade_meses_chk" CHECK ("validade_meses" IS NULL OR ("validade_meses" > 0 AND "validade_meses" <= 120));
ALTER TABLE "produtos" ADD CONSTRAINT "produtos_validade_km_chk" CHECK ("validade_km" IS NULL OR ("validade_km" > 0 AND "validade_km" <= 1000000));

ALTER TABLE "tipos_servico" ADD COLUMN "validade_meses" INTEGER, ADD COLUMN "validade_km" INTEGER;
ALTER TABLE "tipos_servico" ADD CONSTRAINT "tipos_servico_validade_meses_chk" CHECK ("validade_meses" IS NULL OR ("validade_meses" > 0 AND "validade_meses" <= 120));
ALTER TABLE "tipos_servico" ADD CONSTRAINT "tipos_servico_validade_km_chk" CHECK ("validade_km" IS NULL OR ("validade_km" > 0 AND "validade_km" <= 1000000));

-- Tipo de interação do lembrete
ALTER TYPE "TipoInteracao" ADD VALUE 'PREVENTIVA';

-- Configuração do lembrete
ALTER TABLE "configuracoes_crm"
  ADD COLUMN "dias_antecedencia_preventiva" INTEGER NOT NULL DEFAULT 7,
  ADD COLUMN "mensagem_preventiva" TEXT NOT NULL DEFAULT 'Olá {nome}! A manutenção preventiva ({servico}) do seu {veiculo} está prevista para {data}. Quer agendar?';

-- CreateEnum
CREATE TYPE "SituacaoPreventiva" AS ENUM ('PENDENTE', 'LEMBRADA', 'AGENDADA', 'REALIZADA', 'CANCELADA');

-- CreateTable
CREATE TABLE "preventivas" (
    "id" TEXT NOT NULL,
    "cliente_id" TEXT NOT NULL,
    "veiculo_id" TEXT NOT NULL,
    "ordem_servico_id" TEXT NOT NULL,
    "os_item_id" TEXT NOT NULL,
    "produto_id" TEXT,
    "tipo_servico_id" TEXT,
    "descricao" TEXT NOT NULL,
    "data_prevista" DATE,
    "km_previsto" INTEGER,
    "situacao" "SituacaoPreventiva" NOT NULL DEFAULT 'PENDENTE',
    "lembrete_enviado_em" TIMESTAMP(3),
    "agendamento_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "created_by" TEXT,
    "updated_by" TEXT,
    "deleted_at" TIMESTAMP(3),

    CONSTRAINT "preventivas_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "preventivas_data_ou_km_chk" CHECK ("data_prevista" IS NOT NULL OR "km_previsto" IS NOT NULL)
);

CREATE UNIQUE INDEX "preventivas_os_item_id_key" ON "preventivas"("os_item_id");
CREATE INDEX "preventivas_situacao_data_prevista_idx" ON "preventivas"("situacao", "data_prevista");
CREATE INDEX "preventivas_veiculo_id_situacao_idx" ON "preventivas"("veiculo_id", "situacao");
CREATE INDEX "preventivas_ordem_servico_id_idx" ON "preventivas"("ordem_servico_id");

ALTER TABLE "preventivas" ADD CONSTRAINT "preventivas_cliente_id_fkey" FOREIGN KEY ("cliente_id") REFERENCES "clientes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "preventivas" ADD CONSTRAINT "preventivas_veiculo_id_fkey" FOREIGN KEY ("veiculo_id") REFERENCES "veiculos"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "preventivas" ADD CONSTRAINT "preventivas_ordem_servico_id_fkey" FOREIGN KEY ("ordem_servico_id") REFERENCES "ordens_servico"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "preventivas" ADD CONSTRAINT "preventivas_os_item_id_fkey" FOREIGN KEY ("os_item_id") REFERENCES "os_itens"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "preventivas" ADD CONSTRAINT "preventivas_produto_id_fkey" FOREIGN KEY ("produto_id") REFERENCES "produtos"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "preventivas" ADD CONSTRAINT "preventivas_tipo_servico_id_fkey" FOREIGN KEY ("tipo_servico_id") REFERENCES "tipos_servico"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "preventivas" ADD CONSTRAINT "preventivas_agendamento_id_fkey" FOREIGN KEY ("agendamento_id") REFERENCES "agendamentos"("id") ON DELETE SET NULL ON UPDATE CASCADE;
