-- ============================================================================
-- Primeira migração do sistema novo (apps/api) — fiscal FIS-04 §5.2.
-- Cria SÓ o schema "fiscal", o tipo das situações da nota, a tabela "nota" e o
-- índice único (cnpj_emitente, ref). Nada no "public" (que é do legado). A tabela
-- de controle das migrações do apps/api fica no schema "api_migracoes" (FIS-01 D-7).
-- Tabela nova e vazia: sem migração de dados.
-- ============================================================================

-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "fiscal";

-- CreateEnum
CREATE TYPE "fiscal"."SituacaoDaNota" AS ENUM ('ENVIANDO', 'PROCESSANDO', 'AUTORIZADA', 'REJEITADA', 'DENEGADA', 'CANCELADA', 'RECUSADA');

-- CreateTable
CREATE TABLE "fiscal"."nota" (
    "id" UUID NOT NULL,
    "cnpj_emitente" VARCHAR(14) NOT NULL,
    "modelo" INTEGER NOT NULL,
    "ambiente" INTEGER NOT NULL,
    "ref" VARCHAR(60) NOT NULL,
    "serie" INTEGER NOT NULL,
    "numero" INTEGER NOT NULL,
    "situacao" "fiscal"."SituacaoDaNota" NOT NULL,
    "chave" VARCHAR(44),
    "protocolo" VARCHAR(60),
    "codigo_sefaz" VARCHAR(10),
    "motivo" VARCHAR(500),
    "id_da_requisicao" UUID,
    "criada_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizada_em" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "nota_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "nota_cnpj_ref_unica" ON "fiscal"."nota"("cnpj_emitente", "ref");
