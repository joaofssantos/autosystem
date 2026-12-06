-- Aditiva: venda de balcão (W1-11, j-20261205-w3). Sem backfill.
-- Pagamentos, títulos, comissões e movimentações passam a aceitar "OS ou venda": as linhas existentes
-- (todas de OS ou manuais) já satisfazem os CHECKs abaixo.

-- CreateEnum
CREATE TYPE "SituacaoVenda" AS ENUM ('RASCUNHO', 'FINALIZADA', 'CANCELADA');

-- CreateTable
CREATE TABLE "vendas" (
    "id" TEXT NOT NULL,
    "numero" TEXT NOT NULL,
    "data_venda" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "cliente_id" TEXT,
    "responsavel_id" TEXT,
    "funcionario_id" TEXT,
    "observacoes" TEXT,
    "desconto" DECIMAL(65,30) NOT NULL DEFAULT 0,
    "total_bruto" DECIMAL(65,30) NOT NULL DEFAULT 0,
    "total" DECIMAL(65,30) NOT NULL DEFAULT 0,
    "situacao" "SituacaoVenda" NOT NULL DEFAULT 'RASCUNHO',
    "finalizada_em" TIMESTAMP(3),
    "finalizada_por" TEXT,
    "cancelada_em" TIMESTAMP(3),
    "cancelada_por" TEXT,
    "motivo_cancelamento" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "created_by" TEXT,
    "updated_by" TEXT,
    "deleted_at" TIMESTAMP(3),

    CONSTRAINT "vendas_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "venda_itens" (
    "id" TEXT NOT NULL,
    "venda_id" TEXT NOT NULL,
    "produto_id" TEXT NOT NULL,
    "descricao" TEXT NOT NULL,
    "quantidade" DECIMAL(65,30) NOT NULL,
    "preco_unitario" DECIMAL(65,30) NOT NULL,
    "desconto" DECIMAL(65,30) NOT NULL DEFAULT 0,
    "total" DECIMAL(65,30) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "venda_itens_pkey" PRIMARY KEY ("id")
);

-- AlterTable: OS ou venda
ALTER TABLE "comissoes" ALTER COLUMN "ordem_servico_id" DROP NOT NULL,
ADD COLUMN "venda_id" TEXT;

ALTER TABLE "movimentacoes_estoque" ADD COLUMN "venda_id" TEXT;

ALTER TABLE "pagamentos_os" ALTER COLUMN "ordem_servico_id" DROP NOT NULL,
ADD COLUMN "venda_id" TEXT;

ALTER TABLE "titulos_receber" ALTER COLUMN "ordem_servico_id" DROP NOT NULL,
ALTER COLUMN "cliente_id" DROP NOT NULL,
ADD COLUMN "venda_id" TEXT;

-- CHECKs: exatamente um dono; movimentação nunca de OS e venda ao mesmo tempo (manual = nenhum dos dois);
-- título sem cliente só de venda e nunca em aberto (não há título em aberto sem devedor).
ALTER TABLE "comissoes" ADD CONSTRAINT "comissoes_dono_check"
  CHECK (num_nonnulls("ordem_servico_id", "venda_id") = 1);
ALTER TABLE "pagamentos_os" ADD CONSTRAINT "pagamentos_os_dono_check"
  CHECK (num_nonnulls("ordem_servico_id", "venda_id") = 1);
ALTER TABLE "titulos_receber" ADD CONSTRAINT "titulos_receber_dono_check"
  CHECK (num_nonnulls("ordem_servico_id", "venda_id") = 1);
ALTER TABLE "titulos_receber" ADD CONSTRAINT "titulos_receber_cliente_check"
  CHECK ("cliente_id" IS NOT NULL OR ("venda_id" IS NOT NULL AND "situacao" <> 'ABERTO'));
ALTER TABLE "movimentacoes_estoque" ADD CONSTRAINT "movimentacoes_estoque_dono_check"
  CHECK (num_nonnulls("os_id", "venda_id") <= 1);
ALTER TABLE "vendas" ADD CONSTRAINT "vendas_desconto_check" CHECK ("desconto" >= 0 AND "desconto" <= 1);

-- CreateIndex
CREATE UNIQUE INDEX "vendas_numero_key" ON "vendas"("numero");
CREATE INDEX "vendas_situacao_finalizada_em_idx" ON "vendas"("situacao", "finalizada_em");
CREATE INDEX "vendas_data_venda_idx" ON "vendas"("data_venda");
CREATE INDEX "venda_itens_venda_id_idx" ON "venda_itens"("venda_id");
CREATE INDEX "comissoes_venda_id_idx" ON "comissoes"("venda_id");
CREATE INDEX "movimentacoes_estoque_venda_id_idx" ON "movimentacoes_estoque"("venda_id");
CREATE INDEX "pagamentos_os_venda_id_idx" ON "pagamentos_os"("venda_id");
CREATE INDEX "titulos_receber_venda_id_idx" ON "titulos_receber"("venda_id");

-- AddForeignKey
ALTER TABLE "vendas" ADD CONSTRAINT "vendas_cliente_id_fkey" FOREIGN KEY ("cliente_id") REFERENCES "clientes"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "vendas" ADD CONSTRAINT "vendas_responsavel_id_fkey" FOREIGN KEY ("responsavel_id") REFERENCES "usuarios"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "vendas" ADD CONSTRAINT "vendas_funcionario_id_fkey" FOREIGN KEY ("funcionario_id") REFERENCES "funcionarios"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "venda_itens" ADD CONSTRAINT "venda_itens_venda_id_fkey" FOREIGN KEY ("venda_id") REFERENCES "vendas"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "venda_itens" ADD CONSTRAINT "venda_itens_produto_id_fkey" FOREIGN KEY ("produto_id") REFERENCES "produtos"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "comissoes" ADD CONSTRAINT "comissoes_venda_id_fkey" FOREIGN KEY ("venda_id") REFERENCES "vendas"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "movimentacoes_estoque" ADD CONSTRAINT "movimentacoes_estoque_venda_id_fkey" FOREIGN KEY ("venda_id") REFERENCES "vendas"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "pagamentos_os" ADD CONSTRAINT "pagamentos_os_venda_id_fkey" FOREIGN KEY ("venda_id") REFERENCES "vendas"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "titulos_receber" ADD CONSTRAINT "titulos_receber_venda_id_fkey" FOREIGN KEY ("venda_id") REFERENCES "vendas"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
