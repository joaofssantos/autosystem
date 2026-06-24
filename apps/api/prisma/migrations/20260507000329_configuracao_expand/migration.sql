/*
  Warnings:

  - You are about to drop the column `whatsapp_token` on the `configuracoes` table. All the data in the column will be lost.

*/
-- CreateEnum
CREATE TYPE "TipoInteracao" AS ENUM ('LEMBRETE', 'ORCAMENTO', 'OS_ENTREGUE', 'ANIVERSARIO', 'MANUAL');

-- CreateEnum
CREATE TYPE "StatusInteracao" AS ENUM ('ENVIADO', 'ENTREGUE', 'LIDO', 'ERRO');

-- AlterTable
ALTER TABLE "clientes" ADD COLUMN     "data_nascimento" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "configuracoes" DROP COLUMN "whatsapp_token",
ADD COLUMN     "dias_garantia" INTEGER NOT NULL DEFAULT 90,
ADD COLUMN     "ie" TEXT,
ADD COLUMN     "im" TEXT,
ADD COLUMN     "msg_lembrete_revisao" TEXT,
ADD COLUMN     "msg_orcamento" TEXT,
ADD COLUMN     "msg_os_entregue" TEXT,
ADD COLUMN     "os_numero_inicial" INTEGER NOT NULL DEFAULT 1,
ADD COLUMN     "placa_api_key" TEXT,
ADD COLUMN     "placa_api_url" TEXT,
ADD COLUMN     "site" TEXT,
ADD COLUMN     "texto_garantia" TEXT DEFAULT 'Garantia de 90 dias para peças e serviços',
ADD COLUMN     "whatsapp_api_key" TEXT,
ADD COLUMN     "whatsapp_api_url" TEXT,
ADD COLUMN     "whatsapp_numero" TEXT,
ADD COLUMN     "whatsapp_provider" TEXT;

-- CreateTable
CREATE TABLE "interacoes_crm" (
    "id" TEXT NOT NULL,
    "cliente_id" TEXT NOT NULL,
    "tipo" "TipoInteracao" NOT NULL,
    "canal" TEXT NOT NULL,
    "mensagem" TEXT NOT NULL,
    "status" "StatusInteracao" NOT NULL DEFAULT 'ENVIADO',
    "erro" TEXT,
    "os_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by" TEXT,

    CONSTRAINT "interacoes_crm_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "configuracoes_crm" (
    "id" TEXT NOT NULL,
    "lembrete_inatividade" BOOLEAN NOT NULL DEFAULT true,
    "dias_inatividade" INTEGER NOT NULL DEFAULT 90,
    "lembrete_aniversario" BOOLEAN NOT NULL DEFAULT true,
    "mensagem_aniversario" TEXT NOT NULL DEFAULT 'Feliz aniversário, {nome}!',
    "lembrete_revisao" BOOLEAN NOT NULL DEFAULT true,
    "km_antecedencia" INTEGER NOT NULL DEFAULT 500,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "configuracoes_crm_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "portal_otps" (
    "id" TEXT NOT NULL,
    "telefone" TEXT NOT NULL,
    "otp" TEXT NOT NULL,
    "expires_at" TIMESTAMP(3) NOT NULL,
    "usado" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "portal_otps_pkey" PRIMARY KEY ("id")
);

-- AddForeignKey
ALTER TABLE "interacoes_crm" ADD CONSTRAINT "interacoes_crm_cliente_id_fkey" FOREIGN KEY ("cliente_id") REFERENCES "clientes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
