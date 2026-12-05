-- CreateEnum
CREATE TYPE "TipoCategoriaFinanceira" AS ENUM ('RECEITA', 'DESPESA');

-- CreateEnum
CREATE TYPE "NaturezaGasto" AS ENUM ('FIXA', 'VARIAVEL');

-- CreateEnum
CREATE TYPE "TipoGasto" AS ENUM ('CUSTO', 'DESPESA');

-- CreateEnum
CREATE TYPE "ModoLancamento" AS ENUM ('AVISTA', 'PARCELADO', 'RECORRENTE');

-- CreateEnum
CREATE TYPE "IntervaloRecorrencia" AS ENUM ('SEMANAL', 'QUINZENAL', 'MENSAL', 'ANUAL');

-- CreateTable
CREATE TABLE "categorias_financeiras" (
    "id" TEXT NOT NULL,
    "titulo" TEXT NOT NULL,
    "cor" TEXT NOT NULL DEFAULT '#607d8b',
    "grupo_pai_id" TEXT,
    "tipo" "TipoCategoriaFinanceira" NOT NULL,
    "natureza" "NaturezaGasto",
    "tipo_gasto" "TipoGasto",
    "ativa" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "created_by" TEXT,
    "updated_by" TEXT,
    "deleted_at" TIMESTAMP(3),

    CONSTRAINT "categorias_financeiras_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "despesas_lancamentos" (
    "id" TEXT NOT NULL,
    "descricao" TEXT NOT NULL,
    "fornecedor_id" TEXT,
    "categoria_id" TEXT NOT NULL,
    "conta_id" TEXT,
    "forma_pagamento_id" TEXT,
    "valor" DECIMAL(65,30) NOT NULL,
    "data_competencia" DATE NOT NULL,
    "primeiro_vencimento" DATE NOT NULL,
    "observacoes" TEXT,
    "modo" "ModoLancamento" NOT NULL,
    "total_parcelas" INTEGER,
    "intervalo" "IntervaloRecorrencia",
    "encerrado_em" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "created_by" TEXT,
    "updated_by" TEXT,

    CONSTRAINT "despesas_lancamentos_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "titulos_pagar" (
    "id" TEXT NOT NULL,
    "lancamento_id" TEXT NOT NULL,
    "numero_parcela" INTEGER NOT NULL,
    "descricao" TEXT NOT NULL,
    "categoria_id" TEXT NOT NULL,
    "conta_id" TEXT,
    "forma_pagamento_id" TEXT,
    "valor" DECIMAL(65,30) NOT NULL,
    "valor_pago" DECIMAL(65,30) NOT NULL DEFAULT 0,
    "vencimento" DATE NOT NULL,
    "data_competencia" DATE NOT NULL,
    "pago_em" DATE,
    "situacao" "SituacaoTitulo" NOT NULL DEFAULT 'ABERTO',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "updated_by" TEXT,

    CONSTRAINT "titulos_pagar_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "baixas_pagar" (
    "id" TEXT NOT NULL,
    "titulo_id" TEXT NOT NULL,
    "conta_id" TEXT,
    "valor" DECIMAL(65,30) NOT NULL,
    "ajuste" DECIMAL(65,30) NOT NULL DEFAULT 0,
    "data_pagamento" DATE NOT NULL,
    "observacoes" TEXT,
    "estornada_em" TIMESTAMP(3),
    "estornada_por" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by" TEXT,

    CONSTRAINT "baixas_pagar_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "despesas_lancamentos_categoria_id_idx" ON "despesas_lancamentos"("categoria_id");

-- CreateIndex
CREATE INDEX "titulos_pagar_situacao_vencimento_idx" ON "titulos_pagar"("situacao", "vencimento");

-- CreateIndex
CREATE INDEX "titulos_pagar_categoria_id_idx" ON "titulos_pagar"("categoria_id");

-- CreateIndex
CREATE UNIQUE INDEX "titulos_pagar_lancamento_id_numero_parcela_key" ON "titulos_pagar"("lancamento_id", "numero_parcela");

-- CreateIndex
CREATE INDEX "baixas_pagar_data_pagamento_idx" ON "baixas_pagar"("data_pagamento");

-- CreateIndex
CREATE INDEX "baixas_pagar_titulo_id_idx" ON "baixas_pagar"("titulo_id");

-- AddForeignKey
ALTER TABLE "categorias_financeiras" ADD CONSTRAINT "categorias_financeiras_grupo_pai_id_fkey" FOREIGN KEY ("grupo_pai_id") REFERENCES "categorias_financeiras"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "despesas_lancamentos" ADD CONSTRAINT "despesas_lancamentos_fornecedor_id_fkey" FOREIGN KEY ("fornecedor_id") REFERENCES "fornecedores"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "despesas_lancamentos" ADD CONSTRAINT "despesas_lancamentos_categoria_id_fkey" FOREIGN KEY ("categoria_id") REFERENCES "categorias_financeiras"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "despesas_lancamentos" ADD CONSTRAINT "despesas_lancamentos_conta_id_fkey" FOREIGN KEY ("conta_id") REFERENCES "contas_financeiras"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "despesas_lancamentos" ADD CONSTRAINT "despesas_lancamentos_forma_pagamento_id_fkey" FOREIGN KEY ("forma_pagamento_id") REFERENCES "formas_pagamento"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "titulos_pagar" ADD CONSTRAINT "titulos_pagar_lancamento_id_fkey" FOREIGN KEY ("lancamento_id") REFERENCES "despesas_lancamentos"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "titulos_pagar" ADD CONSTRAINT "titulos_pagar_categoria_id_fkey" FOREIGN KEY ("categoria_id") REFERENCES "categorias_financeiras"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "titulos_pagar" ADD CONSTRAINT "titulos_pagar_conta_id_fkey" FOREIGN KEY ("conta_id") REFERENCES "contas_financeiras"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "titulos_pagar" ADD CONSTRAINT "titulos_pagar_forma_pagamento_id_fkey" FOREIGN KEY ("forma_pagamento_id") REFERENCES "formas_pagamento"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "baixas_pagar" ADD CONSTRAINT "baixas_pagar_titulo_id_fkey" FOREIGN KEY ("titulo_id") REFERENCES "titulos_pagar"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "baixas_pagar" ADD CONSTRAINT "baixas_pagar_conta_id_fkey" FOREIGN KEY ("conta_id") REFERENCES "contas_financeiras"("id") ON DELETE SET NULL ON UPDATE CASCADE;

