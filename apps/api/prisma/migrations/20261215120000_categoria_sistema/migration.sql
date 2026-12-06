-- W2-9 / I5: marcação estável de categoria de sistema. Aditiva: coluna nula + índice único (nulos não colidem).
ALTER TABLE "categorias_financeiras" ADD COLUMN "chave_sistema" TEXT;
CREATE UNIQUE INDEX "categorias_financeiras_chave_sistema_key" ON "categorias_financeiras"("chave_sistema");

-- Backfill (independente de collation/extensão: translate() explícito tira acentos, lower() só vê ASCII): a "Comissão funcionário" ativa criada pelo seed (a mais antiga, se houver mais de uma).
UPDATE "categorias_financeiras" SET "chave_sistema" = 'COMISSAO_FUNCIONARIO'
 WHERE "id" = (
   SELECT "id" FROM "categorias_financeiras"
    WHERE lower(translate(btrim("titulo"), 'ÀÁÂÃÄÈÉÊËÌÍÎÏÒÓÔÕÖÙÚÛÜÇàáâãäèéêëìíîïòóôõöùúûüç', 'AAAAAEEEEIIIIOOOOOUUUUCaaaaaeeeeiiiiooooouuuuc')) = 'comissao funcionario' AND "tipo" = 'DESPESA' AND "deleted_at" IS NULL
    ORDER BY "created_at", "id" LIMIT 1
 );
