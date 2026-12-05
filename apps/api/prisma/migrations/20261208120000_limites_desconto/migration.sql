-- Aditiva: colunas nulas = sem limite naquela fonte, sem backfill.
ALTER TABLE "configuracoes" ADD COLUMN "limite_desconto_pecas" DECIMAL(5,2),
ADD COLUMN "limite_desconto_servicos" DECIMAL(5,2);

ALTER TABLE "usuarios" ADD COLUMN "limite_desconto_pecas" DECIMAL(5,2),
ADD COLUMN "limite_desconto_servicos" DECIMAL(5,2);

ALTER TABLE "clientes" ADD COLUMN "limite_desconto_pecas" DECIMAL(5,2),
ADD COLUMN "limite_desconto_servicos" DECIMAL(5,2);
