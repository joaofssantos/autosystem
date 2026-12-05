-- CreateEnum
CREATE TYPE "TipoContaFinanceira" AS ENUM ('CAIXA', 'BANCO');

-- CreateEnum
CREATE TYPE "TipoFormaPagamento" AS ENUM ('DINHEIRO', 'PIX', 'DEBITO', 'CREDITO', 'BOLETO', 'TRANSFERENCIA', 'OUTRO');

-- CreateEnum
CREATE TYPE "StatusPagamento" AS ENUM ('ATIVO', 'ESTORNADO');

-- CreateEnum
CREATE TYPE "SituacaoTitulo" AS ENUM ('ABERTO', 'PAGO', 'CANCELADO');

-- AlterTable
ALTER TABLE "clientes" ADD COLUMN     "bloqueio_inadimplencia" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "limite_inadimplencia" DECIMAL(65,30) NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "contas_financeiras" (
    "id" TEXT NOT NULL,
    "nome" TEXT NOT NULL,
    "tipo" "TipoContaFinanceira" NOT NULL,
    "saldo_inicial" DECIMAL(65,30) NOT NULL DEFAULT 0,
    "ativo" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "created_by" TEXT,
    "updated_by" TEXT,
    "deleted_at" TIMESTAMP(3),

    CONSTRAINT "contas_financeiras_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "formas_pagamento" (
    "id" TEXT NOT NULL,
    "nome" TEXT NOT NULL,
    "tipo" "TipoFormaPagamento" NOT NULL,
    "conta_destino_id" TEXT,
    "tarifa" DECIMAL(65,30) NOT NULL DEFAULT 0,
    "max_parcelas" INTEGER NOT NULL DEFAULT 1,
    "dias_primeiro_vencimento" INTEGER NOT NULL DEFAULT 0,
    "intervalo_dias" INTEGER NOT NULL DEFAULT 30,
    "baixa_automatica" BOOLEAN NOT NULL DEFAULT false,
    "ativo" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "created_by" TEXT,
    "updated_by" TEXT,
    "deleted_at" TIMESTAMP(3),

    CONSTRAINT "formas_pagamento_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pagamentos_os" (
    "id" TEXT NOT NULL,
    "ordem_servico_id" TEXT NOT NULL,
    "forma_pagamento_id" TEXT NOT NULL,
    "conta_id" TEXT,
    "valor" DECIMAL(65,30) NOT NULL,
    "parcelas" INTEGER NOT NULL DEFAULT 1,
    "tarifa" DECIMAL(65,30) NOT NULL DEFAULT 0,
    "tarifa_valor" DECIMAL(65,30) NOT NULL DEFAULT 0,
    "efetuado_em" DATE NOT NULL,
    "observacoes" TEXT,
    "status" "StatusPagamento" NOT NULL DEFAULT 'ATIVO',
    "estornado_em" TIMESTAMP(3),
    "estornado_por" TEXT,
    "motivo_estorno" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "created_by" TEXT,

    CONSTRAINT "pagamentos_os_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "titulos_receber" (
    "id" TEXT NOT NULL,
    "pagamento_id" TEXT NOT NULL,
    "ordem_servico_id" TEXT NOT NULL,
    "cliente_id" TEXT NOT NULL,
    "forma_pagamento_id" TEXT NOT NULL,
    "conta_id" TEXT,
    "numero_parcela" INTEGER NOT NULL,
    "total_parcelas" INTEGER NOT NULL,
    "valor" DECIMAL(65,30) NOT NULL,
    "valor_pago" DECIMAL(65,30) NOT NULL DEFAULT 0,
    "vencimento" DATE NOT NULL,
    "pago_em" DATE,
    "situacao" "SituacaoTitulo" NOT NULL DEFAULT 'ABERTO',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "titulos_receber_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "baixas_titulo" (
    "id" TEXT NOT NULL,
    "titulo_id" TEXT NOT NULL,
    "conta_id" TEXT,
    "valor" DECIMAL(65,30) NOT NULL,
    "data_pagamento" DATE NOT NULL,
    "observacoes" TEXT,
    "estornada_em" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by" TEXT,

    CONSTRAINT "baixas_titulo_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "pagamentos_os_ordem_servico_id_idx" ON "pagamentos_os"("ordem_servico_id");

-- CreateIndex
CREATE INDEX "titulos_receber_cliente_id_situacao_vencimento_idx" ON "titulos_receber"("cliente_id", "situacao", "vencimento");

-- CreateIndex
CREATE INDEX "titulos_receber_situacao_vencimento_idx" ON "titulos_receber"("situacao", "vencimento");

-- CreateIndex
CREATE INDEX "titulos_receber_ordem_servico_id_idx" ON "titulos_receber"("ordem_servico_id");

-- CreateIndex
CREATE INDEX "baixas_titulo_data_pagamento_idx" ON "baixas_titulo"("data_pagamento");

-- AddForeignKey
ALTER TABLE "formas_pagamento" ADD CONSTRAINT "formas_pagamento_conta_destino_id_fkey" FOREIGN KEY ("conta_destino_id") REFERENCES "contas_financeiras"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pagamentos_os" ADD CONSTRAINT "pagamentos_os_ordem_servico_id_fkey" FOREIGN KEY ("ordem_servico_id") REFERENCES "ordens_servico"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pagamentos_os" ADD CONSTRAINT "pagamentos_os_forma_pagamento_id_fkey" FOREIGN KEY ("forma_pagamento_id") REFERENCES "formas_pagamento"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pagamentos_os" ADD CONSTRAINT "pagamentos_os_conta_id_fkey" FOREIGN KEY ("conta_id") REFERENCES "contas_financeiras"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "titulos_receber" ADD CONSTRAINT "titulos_receber_pagamento_id_fkey" FOREIGN KEY ("pagamento_id") REFERENCES "pagamentos_os"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "titulos_receber" ADD CONSTRAINT "titulos_receber_ordem_servico_id_fkey" FOREIGN KEY ("ordem_servico_id") REFERENCES "ordens_servico"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "titulos_receber" ADD CONSTRAINT "titulos_receber_cliente_id_fkey" FOREIGN KEY ("cliente_id") REFERENCES "clientes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "titulos_receber" ADD CONSTRAINT "titulos_receber_forma_pagamento_id_fkey" FOREIGN KEY ("forma_pagamento_id") REFERENCES "formas_pagamento"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "titulos_receber" ADD CONSTRAINT "titulos_receber_conta_id_fkey" FOREIGN KEY ("conta_id") REFERENCES "contas_financeiras"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "baixas_titulo" ADD CONSTRAINT "baixas_titulo_titulo_id_fkey" FOREIGN KEY ("titulo_id") REFERENCES "titulos_receber"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "baixas_titulo" ADD CONSTRAINT "baixas_titulo_conta_id_fkey" FOREIGN KEY ("conta_id") REFERENCES "contas_financeiras"("id") ON DELETE SET NULL ON UPDATE CASCADE;

