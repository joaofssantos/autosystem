-- W3-A (M-1): auditoria de quem/quando informou o custo da peça comprada (PATCH /os/:id/itens/:itemId/custo).
-- Aditiva: duas colunas anuláveis; nada é reescrito.
ALTER TABLE "os_itens" ADD COLUMN "custo_informado_por" TEXT;
ALTER TABLE "os_itens" ADD COLUMN "custo_informado_em" TIMESTAMP(3);
