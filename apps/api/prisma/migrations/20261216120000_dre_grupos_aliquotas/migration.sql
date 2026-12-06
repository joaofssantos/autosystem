-- W2-7 DRE por categoria. Aditiva: enum + colunas nulas. Backfill só onde não há ambiguidade.
CREATE TYPE "GrupoDre" AS ENUM ('OPERACIONAL', 'ADMINISTRATIVA', 'FINANCEIRA', 'NAO_OPERACIONAL');

ALTER TABLE "categorias_financeiras" ADD COLUMN "grupo_dre" "GrupoDre";

-- Despesa variável ou de custo é, sem ambiguidade, operacional. O resto fica nulo ("Sem classificação" no DRE).
-- Idempotente: nunca sobrescreve um grupo já escolhido.
UPDATE "categorias_financeiras" SET "grupo_dre" = 'OPERACIONAL'
 WHERE "tipo" = 'DESPESA' AND "grupo_dre" IS NULL AND ("natureza" = 'VARIAVEL' OR "tipo_gasto" = 'CUSTO');

ALTER TABLE "configuracoes" ADD COLUMN "aliquota_servicos" DECIMAL(5,2),
ADD COLUMN "aliquota_pecas" DECIMAL(5,2);

ALTER TABLE "configuracoes"
  ADD CONSTRAINT "configuracoes_aliquota_servicos_check"
  CHECK ("aliquota_servicos" IS NULL OR ("aliquota_servicos" >= 0 AND "aliquota_servicos" < 100)),
  ADD CONSTRAINT "configuracoes_aliquota_pecas_check"
  CHECK ("aliquota_pecas" IS NULL OR ("aliquota_pecas" >= 0 AND "aliquota_pecas" < 100));
