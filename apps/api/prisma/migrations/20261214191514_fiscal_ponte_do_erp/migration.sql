-- ============================================================================
-- Ponte das rotas antigas do ERP — fiscal FIS-13 §5.1.
-- Cria SÓ, no schema "fiscal": "idempotencia_do_erp" (a resposta já dada a cada X-Idempotency-Key,
-- chave primária por licença) e "assinatura_da_nota" (hash do conteúdo das notas aceitas, com um
-- índice para a busca de duplicidade na última hora). Tabelas novas e vazias: sem migração de dados.
-- Nada no "public".
-- ============================================================================

-- CreateTable
CREATE TABLE "fiscal"."idempotencia_do_erp" (
    "licenca_id" TEXT NOT NULL,
    "chave" VARCHAR(200) NOT NULL,
    "operacao" VARCHAR(20) NOT NULL,
    "ref" VARCHAR(120) NOT NULL,
    "resultado" JSONB NOT NULL,
    "criada_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "idempotencia_do_erp_pk" PRIMARY KEY ("licenca_id","chave")
);

-- CreateTable
CREATE TABLE "fiscal"."assinatura_da_nota" (
    "id" UUID NOT NULL,
    "licenca_id" TEXT NOT NULL,
    "assinatura" VARCHAR(64) NOT NULL,
    "ref" VARCHAR(60) NOT NULL,
    "ambiente" INTEGER NOT NULL,
    "criada_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "assinatura_da_nota_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "assinatura_da_nota_busca_idx" ON "fiscal"."assinatura_da_nota"("licenca_id", "assinatura", "criada_em");
