-- ============================================================================
-- Eventos da nota (cancelamento e carta de correção) — fiscal FIS-05 §5.2.
-- Cria SÓ, no schema "fiscal": os tipos "TipoDeEvento" e "SituacaoDoEvento", a
-- tabela "evento_da_nota", o índice único (cnpj_emitente, ref, tipo, ordem), o
-- índice de nota_id e a chave estrangeira para fiscal.nota(id) com ON DELETE
-- RESTRICT (a nota não pode ser apagada enquanto tiver eventos). Nada no "public"
-- e nenhuma coluna nova em fiscal.nota. Guarda só o HASH do texto da justificativa
-- ou da correção, nunca o texto (decisão D-3). Tabela nova e vazia: sem migração de dados.
-- ============================================================================

-- CreateEnum
CREATE TYPE "fiscal"."TipoDeEvento" AS ENUM ('CANCELAMENTO', 'CARTA_DE_CORRECAO');

-- CreateEnum
CREATE TYPE "fiscal"."SituacaoDoEvento" AS ENUM ('ENVIANDO', 'REGISTRADO', 'RECUSADO');

-- CreateTable
CREATE TABLE "fiscal"."evento_da_nota" (
    "id" UUID NOT NULL,
    "nota_id" UUID,
    "cnpj_emitente" VARCHAR(14) NOT NULL,
    "ref" VARCHAR(60) NOT NULL,
    "tipo" "fiscal"."TipoDeEvento" NOT NULL,
    "ordem" INTEGER NOT NULL,
    "sequencia" INTEGER,
    "situacao" "fiscal"."SituacaoDoEvento" NOT NULL,
    "hash_do_texto" CHAR(64) NOT NULL,
    "codigo_sefaz" VARCHAR(10),
    "motivo" VARCHAR(500),
    "protocolo" VARCHAR(60),
    "id_da_requisicao" UUID,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizado_em" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "evento_da_nota_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "evento_nota_idx" ON "fiscal"."evento_da_nota"("nota_id");

-- CreateIndex
CREATE UNIQUE INDEX "evento_cnpj_ref_tipo_ordem_unico" ON "fiscal"."evento_da_nota"("cnpj_emitente", "ref", "tipo", "ordem");

-- AddForeignKey
ALTER TABLE "fiscal"."evento_da_nota" ADD CONSTRAINT "evento_da_nota_nota_id_fkey" FOREIGN KEY ("nota_id") REFERENCES "fiscal"."nota"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
