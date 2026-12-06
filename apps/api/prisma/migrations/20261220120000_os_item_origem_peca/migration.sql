-- W3-A: origem da peça no item de OS (estoque × comprada para a OS × do cliente) + fornecedor e custo da compra.
-- Aditiva: tipo e colunas novas, todas anuláveis; o resto da tabela não é reescrito.
CREATE TYPE "OrigemPeca" AS ENUM ('ESTOQUE', 'COMPRA_OS', 'CLIENTE');

ALTER TABLE "os_itens" ADD COLUMN "origem" "OrigemPeca";
ALTER TABLE "os_itens" ADD COLUMN "fornecedor_id" TEXT;
ALTER TABLE "os_itens" ADD COLUMN "custo_unitario" DECIMAL(14,4);

CREATE INDEX "os_itens_fornecedor_id_idx" ON "os_itens"("fornecedor_id");
ALTER TABLE "os_itens" ADD CONSTRAINT "os_itens_fornecedor_id_fkey" FOREIGN KEY ("fornecedor_id") REFERENCES "fornecedores"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Backfill idempotente (só toca peça ainda sem origem): do cliente → CLIENTE, demais peças → ESTOQUE.
-- Mão de obra fica nula (mesmo com o flag legado `fornecido_pelo_cliente`, que só vale para peça).
UPDATE "os_itens"
   SET "origem" = (CASE WHEN "fornecido_pelo_cliente" THEN 'CLIENTE' ELSE 'ESTOQUE' END)::"OrigemPeca"
 WHERE "tipo" = 'PECA' AND "origem" IS NULL;

-- Peça sempre tem origem; mão de obra nunca. Fornecedor e custo da compra só existem em COMPRA_OS.
ALTER TABLE "os_itens" ADD CONSTRAINT "os_itens_origem_so_peca" CHECK (("tipo" = 'PECA') = ("origem" IS NOT NULL));
ALTER TABLE "os_itens" ADD CONSTRAINT "os_itens_compra_os_campos" CHECK ("origem" = 'COMPRA_OS' OR ("fornecedor_id" IS NULL AND "custo_unitario" IS NULL));
ALTER TABLE "os_itens" ADD CONSTRAINT "os_itens_custo_unitario_nao_negativo" CHECK ("custo_unitario" IS NULL OR "custo_unitario" >= 0);
