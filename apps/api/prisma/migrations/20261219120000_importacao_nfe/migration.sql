-- W2-4: importação do XML da NF-e de compra. Aditiva: tabela nova, colunas anuláveis e índices (nada é reescrito).
ALTER TABLE "produtos" ADD COLUMN "ncm" TEXT;

CREATE TABLE "importacoes_nfe" (
    "id" TEXT NOT NULL,
    "chave" VARCHAR(44) NOT NULL,
    "numero" TEXT NOT NULL,
    "serie" TEXT NOT NULL,
    "emissao" DATE NOT NULL,
    "fornecedor_id" TEXT NOT NULL,
    "fornecedor_nome" TEXT NOT NULL,
    "valor_nf" DECIMAL(65,30) NOT NULL,
    "parametros" JSONB NOT NULL,
    "xml" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "importacoes_nfe_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "importacoes_nfe_chave_key" ON "importacoes_nfe"("chave");
CREATE INDEX "importacoes_nfe_created_at_idx" ON "importacoes_nfe"("created_at");
ALTER TABLE "importacoes_nfe" ADD CONSTRAINT "importacoes_nfe_fornecedor_id_fkey" FOREIGN KEY ("fornecedor_id") REFERENCES "fornecedores"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
-- A chave de acesso tem sempre 44 dígitos.
ALTER TABLE "importacoes_nfe" ADD CONSTRAINT "importacoes_nfe_chave_44_digitos" CHECK ("chave" ~ '^[0-9]{44}$');

ALTER TABLE "movimentacoes_estoque" ADD COLUMN "importacao_nfe_id" TEXT;
CREATE INDEX "movimentacoes_estoque_importacao_nfe_id_idx" ON "movimentacoes_estoque"("importacao_nfe_id");
ALTER TABLE "movimentacoes_estoque" ADD CONSTRAINT "movimentacoes_estoque_importacao_nfe_id_fkey" FOREIGN KEY ("importacao_nfe_id") REFERENCES "importacoes_nfe"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "titulos_pagar" ADD COLUMN "importacao_nfe_id" TEXT;
CREATE INDEX "titulos_pagar_importacao_nfe_id_idx" ON "titulos_pagar"("importacao_nfe_id");
ALTER TABLE "titulos_pagar" ADD CONSTRAINT "titulos_pagar_importacao_nfe_id_fkey" FOREIGN KEY ("importacao_nfe_id") REFERENCES "importacoes_nfe"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
