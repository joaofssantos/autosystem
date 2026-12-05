-- Aditiva: precificação por margem/markup (W1-12). Sem backfill.
-- CreateEnum
CREATE TYPE "MetodoPreco" AS ENUM ('MARGEM', 'MARKUP');

-- AlterTable
ALTER TABLE "configuracoes" ADD COLUMN "metodo_preco" "MetodoPreco" NOT NULL DEFAULT 'MARGEM';

-- AlterTable (numeric(6,2): MARKUP aceita até 1000)
ALTER TABLE "produtos" ADD COLUMN "lucro_padrao" DECIMAL(6,2);
