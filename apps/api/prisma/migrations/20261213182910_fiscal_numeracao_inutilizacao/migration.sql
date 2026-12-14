-- ============================================================================
-- Numeração, inutilização e reconciliação — fiscal FIS-07 §5.2 (a migração da
-- spec nasce inteira aqui, na parte c, como pede o roteiro §7.3 passo 10).
-- Cria SÓ, no schema "fiscal": a tabela "numeracao" (o contador de cada série,
-- chave composta), o tipo "SituacaoDaInutilizacao", a tabela "inutilizacao" com
-- o índice único da faixa e o índice da série, e DOIS índices (não únicos) em
-- "fiscal"."nota": (situacao, atualizada_em) para a tarefa de reconciliação e
-- (cnpj_emitente, ambiente, modelo, serie, numero) para "este número já tem nota?".
-- Nada no "public" e nenhuma coluna mudada em fiscal.nota. Tabelas novas e vazias:
-- sem migração de dados. O CREATE INDEX em fiscal.nota trava a escrita só enquanto
-- roda; com as poucas linhas de homologação é instantâneo (FIS-07 §5.2).
-- ============================================================================

-- CreateEnum
CREATE TYPE "fiscal"."SituacaoDaInutilizacao" AS ENUM ('ENVIANDO', 'INUTILIZADA', 'RECUSADA');

-- CreateTable
CREATE TABLE "fiscal"."numeracao" (
    "cnpj_emitente" VARCHAR(14) NOT NULL,
    "ambiente" INTEGER NOT NULL,
    "modelo" INTEGER NOT NULL,
    "serie" INTEGER NOT NULL,
    "numero_inicial" INTEGER NOT NULL,
    "proximo_numero" INTEGER NOT NULL,
    "criada_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizada_em" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "numeracao_pk" PRIMARY KEY ("cnpj_emitente","ambiente","modelo","serie")
);

-- CreateTable
CREATE TABLE "fiscal"."inutilizacao" (
    "id" UUID NOT NULL,
    "cnpj_emitente" VARCHAR(14) NOT NULL,
    "uf" CHAR(2) NOT NULL,
    "ambiente" INTEGER NOT NULL,
    "modelo" INTEGER NOT NULL,
    "serie" INTEGER NOT NULL,
    "ano" INTEGER NOT NULL,
    "numero_inicial" INTEGER NOT NULL,
    "numero_final" INTEGER NOT NULL,
    "justificativa" VARCHAR(255) NOT NULL,
    "situacao" "fiscal"."SituacaoDaInutilizacao" NOT NULL,
    "codigo_sefaz" VARCHAR(10),
    "motivo" VARCHAR(500),
    "protocolo" VARCHAR(60),
    "id_da_requisicao" UUID,
    "criada_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizada_em" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "inutilizacao_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "inutilizacao_serie_idx" ON "fiscal"."inutilizacao"("cnpj_emitente", "ambiente", "modelo", "serie");

-- CreateIndex
CREATE UNIQUE INDEX "inutilizacao_faixa_unica" ON "fiscal"."inutilizacao"("cnpj_emitente", "ambiente", "modelo", "serie", "ano", "numero_inicial", "numero_final");

-- CreateIndex
CREATE INDEX "nota_situacao_atualizada_idx" ON "fiscal"."nota"("situacao", "atualizada_em");

-- CreateIndex
CREATE INDEX "nota_serie_numero_idx" ON "fiscal"."nota"("cnpj_emitente", "ambiente", "modelo", "serie", "numero");
