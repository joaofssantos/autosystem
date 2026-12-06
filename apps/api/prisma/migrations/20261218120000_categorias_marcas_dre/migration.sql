-- W2-6 / K1: marcação estável das categorias padrão "Fornecedor" (compra de peças) e "Impostos" no DRE.
-- Aditiva (só preenche chave_sistema, coluna que já existe). Backfill só onde NÃO há ambiguidade, e idempotente:
--   · exatamente UMA categoria de despesa ativa (ativa = true e não excluída) com o título normalizado (sem collation/extensão: translate() + lower());
--   · ela ainda não tem outra marca e a chave ainda não está em uso (a marcação já feita pelo dono é preservada).

UPDATE "categorias_financeiras" SET "chave_sistema" = 'FORNECEDOR_PECAS'
 WHERE lower(translate(btrim("titulo"), 'ÀÁÂÃÄÈÉÊËÌÍÎÏÒÓÔÕÖÙÚÛÜÇàáâãäèéêëìíîïòóôõöùúûüç', 'AAAAAEEEEIIIIOOOOOUUUUCaaaaaeeeeiiiiooooouuuuc')) = 'fornecedor' AND "tipo" = 'DESPESA' AND "deleted_at" IS NULL AND "ativa" AND "chave_sistema" IS NULL
   AND (SELECT count(*) FROM "categorias_financeiras" WHERE lower(translate(btrim("titulo"), 'ÀÁÂÃÄÈÉÊËÌÍÎÏÒÓÔÕÖÙÚÛÜÇàáâãäèéêëìíîïòóôõöùúûüç', 'AAAAAEEEEIIIIOOOOOUUUUCaaaaaeeeeiiiiooooouuuuc')) = 'fornecedor' AND "tipo" = 'DESPESA' AND "deleted_at" IS NULL AND "ativa") = 1
   AND NOT EXISTS (SELECT 1 FROM "categorias_financeiras" WHERE "chave_sistema" = 'FORNECEDOR_PECAS');

UPDATE "categorias_financeiras" SET "chave_sistema" = 'IMPOSTOS'
 WHERE lower(translate(btrim("titulo"), 'ÀÁÂÃÄÈÉÊËÌÍÎÏÒÓÔÕÖÙÚÛÜÇàáâãäèéêëìíîïòóôõöùúûüç', 'AAAAAEEEEIIIIOOOOOUUUUCaaaaaeeeeiiiiooooouuuuc')) = 'impostos' AND "tipo" = 'DESPESA' AND "deleted_at" IS NULL AND "ativa" AND "chave_sistema" IS NULL
   AND (SELECT count(*) FROM "categorias_financeiras" WHERE lower(translate(btrim("titulo"), 'ÀÁÂÃÄÈÉÊËÌÍÎÏÒÓÔÕÖÙÚÛÜÇàáâãäèéêëìíîïòóôõöùúûüç', 'AAAAAEEEEIIIIOOOOOUUUUCaaaaaeeeeiiiiooooouuuuc')) = 'impostos' AND "tipo" = 'DESPESA' AND "deleted_at" IS NULL AND "ativa") = 1
   AND NOT EXISTS (SELECT 1 FROM "categorias_financeiras" WHERE "chave_sistema" = 'IMPOSTOS');
