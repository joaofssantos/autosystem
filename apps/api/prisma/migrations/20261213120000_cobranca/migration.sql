-- Aditiva: cobrança de inadimplentes por mensagem (W1-6). Sem backfill.
ALTER TYPE "TipoInteracao" ADD VALUE 'COBRANCA';

ALTER TABLE "configuracoes_crm"
  ADD COLUMN "mensagem_cobranca" TEXT NOT NULL DEFAULT 'Olá {nome}! Identificamos {parcelas} parcela(s) em atraso, totalizando {valor}, com vencimento mais antigo em {vencimento} ({origem}). Podemos ajudar a regularizar?',
  ADD COLUMN "dias_entre_cobrancas" INTEGER NOT NULL DEFAULT 7,
  ADD COLUMN "cobranca_automatica" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "dias_atraso_minimo" INTEGER NOT NULL DEFAULT 3;
ALTER TABLE "configuracoes_crm" ADD CONSTRAINT "configuracoes_crm_dias_entre_cobrancas_chk" CHECK ("dias_entre_cobrancas" BETWEEN 1 AND 90);
ALTER TABLE "configuracoes_crm" ADD CONSTRAINT "configuracoes_crm_dias_atraso_minimo_chk" CHECK ("dias_atraso_minimo" BETWEEN 0 AND 365);

-- Índice para "última cobrança" por cliente
CREATE INDEX "interacoes_crm_cliente_tipo_created_idx" ON "interacoes_crm" ("cliente_id", "tipo", "created_at");
