-- W2-5 indicadores econômicos. Aditiva: colunas nulas, sem backfill.
ALTER TABLE "configuracoes" ADD COLUMN "inicio_apuracao" DATE,
ADD COLUMN "meta_lucro_equipe" DECIMAL(5,2);

ALTER TABLE "configuracoes"
  ADD CONSTRAINT "configuracoes_meta_lucro_check"
  CHECK ("meta_lucro_equipe" IS NULL OR ("meta_lucro_equipe" >= 0 AND "meta_lucro_equipe" < 100));
