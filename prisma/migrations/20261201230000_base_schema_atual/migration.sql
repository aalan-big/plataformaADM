-- ============================================================================
-- Migração de BASE do banco legado (PLAT-10, ADR-006).
--
-- Cria o schema "public" inteiro como ele está no prisma/schema.prisma em
-- 2026-12-01 (29 tabelas). Em PRODUÇÃO ela NÃO roda: o banco já está assim
-- (era atualizado por "prisma db push"), então ela é só MARCADA como aplicada
-- (prisma migrate resolve --applied), seguindo docs/migracao-de-base-legado.md.
-- Num banco novo (CI, homologação, outra VPS) ela roda e cria tudo.
-- Gerada por: prisma migrate diff --from-empty --to-schema prisma/schema.prisma
-- ============================================================================

-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "StatusLicenca" AS ENUM ('AGUARDANDO', 'ATIVA', 'SUSPENSA', 'REVOGADA', 'BLOQUEADA', 'VENCIDA');

-- CreateEnum
CREATE TYPE "TipoTransacao" AS ENUM ('RECEITA', 'CREDITO', 'REEMBOLSO', 'AJUSTE', 'PAGAMENTO_RECEBIDO');

-- CreateEnum
CREATE TYPE "TipoBackup" AS ENUM ('FULL', 'FRAGMENTO');

-- CreateEnum
CREATE TYPE "StatusBackup" AS ENUM ('EMITIDO', 'CONFIRMADO', 'FALHOU', 'REMOVIDO');

-- CreateTable
CREATE TABLE "planos" (
    "id" TEXT NOT NULL,
    "nome" TEXT NOT NULL,
    "descricaoCheckout" TEXT,
    "limiteUsuario" INTEGER NOT NULL DEFAULT 1,
    "precoMensal" DECIMAL(10,2) NOT NULL,
    "precoTrimestral" DECIMAL(10,2),
    "precoAnual" DECIMAL(10,2),
    "valorLicencaAdicional" DECIMAL(10,2),
    "descontoTrimestral" DECIMAL(5,2),
    "descontoAnual" DECIMAL(5,2),
    "stripePriceIdMensal" TEXT,
    "stripePriceIdTrimestral" TEXT,
    "stripePriceIdAnual" TEXT,
    "status" TEXT NOT NULL DEFAULT 'ATIVO',
    "publico" BOOLEAN NOT NULL DEFAULT false,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "planos_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "parceiros" (
    "id" TEXT NOT NULL,
    "codigo" TEXT NOT NULL,
    "nomeParceiro" TEXT NOT NULL,
    "documento" TEXT,
    "email" TEXT,
    "contatoCelular" TEXT,
    "cidadeBase" TEXT,
    "status" TEXT NOT NULL DEFAULT 'ATIVO',
    "tipoComissao" TEXT NOT NULL DEFAULT 'FIXO_MENSAL',
    "valorComissaoFixa" DECIMAL(10,2),
    "comissaoPercentual" DECIMAL(5,2),
    "observacoes" TEXT,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "parceiros_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "comissoes_parceiro" (
    "id" TEXT NOT NULL,
    "parceiroId" TEXT NOT NULL,
    "clienteId" TEXT NOT NULL,
    "licencaId" TEXT,
    "pagamentoId" TEXT NOT NULL,
    "competencia" TEXT NOT NULL,
    "valorBase" DECIMAL(10,2) NOT NULL,
    "meses" INTEGER NOT NULL,
    "tipoComissao" TEXT NOT NULL,
    "parametro" DECIMAL(10,2) NOT NULL,
    "valor" DECIMAL(10,2) NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDENTE',
    "pagoEm" TIMESTAMP(3),
    "referenciaPagamento" TEXT,
    "observacao" TEXT,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "comissoes_parceiro_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "usuarios" (
    "id" TEXT NOT NULL,
    "nome" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "senha" TEXT NOT NULL,
    "tipoUsuario" TEXT NOT NULL DEFAULT 'ADMIN',
    "ativo" BOOLEAN NOT NULL DEFAULT true,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "usuarios_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "clientes" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "usuarioId" TEXT NOT NULL,
    "parceiroId" TEXT,
    "ativo" BOOLEAN NOT NULL DEFAULT true,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "dataAtualizacao" TIMESTAMP(3) NOT NULL,
    "senhaHash" TEXT,
    "emailPendente" TEXT,
    "tokenEmail" TEXT,
    "tokenEmailExpiraEm" TIMESTAMP(3),
    "emailConfirmadoEm" TIMESTAMP(3),
    "falhasLogin" INTEGER NOT NULL DEFAULT 0,
    "bloqueadoAte" TIMESTAMP(3),
    "tokenConfirmacaoEmail" TEXT,
    "tokenConfirmacaoExpiraEm" TIMESTAMP(3),
    "tokenSenha" TEXT,
    "tokenSenhaExpiraEm" TIMESTAMP(3),
    "ultimoEnvioLinkEm" TIMESTAMP(3),
    "asaasCustomerId" TEXT,

    CONSTRAINT "clientes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "clientes_pf" (
    "id" TEXT NOT NULL,
    "clienteId" TEXT NOT NULL,
    "nomeCompleto" TEXT NOT NULL,
    "cpf" TEXT NOT NULL,
    "rg" TEXT,
    "dataNascimento" TIMESTAMP(3),
    "telefone" TEXT,
    "celular" TEXT,

    CONSTRAINT "clientes_pf_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "clientes_pj" (
    "id" TEXT NOT NULL,
    "clienteId" TEXT NOT NULL,
    "razaoSocial" TEXT NOT NULL,
    "cnpj" TEXT NOT NULL,
    "nomeFantasia" TEXT,
    "inscricaoEstadual" TEXT,
    "inscricaoMunicipal" TEXT,
    "regimeTributario" TEXT,
    "responsavel" TEXT,
    "telefone" TEXT,
    "celular" TEXT,
    "setorAtividade" TEXT,
    "logo" TEXT,

    CONSTRAINT "clientes_pj_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "enderecos" (
    "id" TEXT NOT NULL,
    "clienteId" TEXT NOT NULL,
    "cep" TEXT NOT NULL,
    "logradouro" TEXT NOT NULL,
    "numero" TEXT NOT NULL,
    "complemento" TEXT,
    "bairro" TEXT NOT NULL,
    "cidade" TEXT NOT NULL,
    "estado" TEXT NOT NULL,
    "tipo" TEXT NOT NULL DEFAULT 'PRINCIPAL',
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "enderecos_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "licencas" (
    "id" TEXT NOT NULL,
    "clienteId" TEXT NOT NULL,
    "planoId" TEXT NOT NULL,
    "chaveAtivacao" TEXT NOT NULL,
    "nomeDispositivo" TEXT,
    "status" "StatusLicenca" NOT NULL DEFAULT 'AGUARDANDO',
    "totalUsuarios" INTEGER NOT NULL DEFAULT 0,
    "usuariosExtras" INTEGER NOT NULL DEFAULT 0,
    "isTrial" BOOLEAN NOT NULL DEFAULT false,
    "diasCortesia" INTEGER NOT NULL DEFAULT 0,
    "ultimoPagamento" TIMESTAMP(3),
    "dataVencimento" TIMESTAMP(3),
    "ultimoHeartbeat" TIMESTAMP(3),
    "ultimaSincronizacao" TIMESTAMP(3),
    "stripeSubscriptionId" TEXT,
    "carenciaAte" TIMESTAMP(3),
    "planoPendenteId" TEXT,
    "hwidServidor" TEXT,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "dataAtivacao" TIMESTAMP(3),
    "chaveOrigem" TEXT NOT NULL DEFAULT 'MANUAL',
    "atualizadoEm" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "licencas_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "licencas_historico" (
    "id" TEXT NOT NULL,
    "licencaId" TEXT NOT NULL,
    "tipo" TEXT NOT NULL,
    "chaveAtivacao" TEXT NOT NULL,
    "meses" INTEGER,
    "dataVencimento" TIMESTAMP(3),
    "observacao" TEXT,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "licencas_historico_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pagamentos" (
    "id" TEXT NOT NULL,
    "licencaId" TEXT NOT NULL,
    "clienteId" TEXT NOT NULL,
    "valor" DECIMAL(10,2) NOT NULL,
    "meses" INTEGER NOT NULL DEFAULT 1,
    "status" TEXT NOT NULL DEFAULT 'PAGO',
    "gateway" TEXT NOT NULL DEFAULT 'MANUAL',
    "transacaoId" TEXT,
    "observacao" TEXT,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "pagamentos_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "transacoes_historico" (
    "id" TEXT NOT NULL,
    "clienteId" TEXT NOT NULL,
    "licencaId" TEXT,
    "pagamentoId" TEXT,
    "tipo" "TipoTransacao" NOT NULL,
    "valor" DECIMAL(10,2) NOT NULL,
    "origem" TEXT NOT NULL DEFAULT 'MANUAL',
    "descricao" TEXT,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "transacoes_historico_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "logs" (
    "id" TEXT NOT NULL,
    "dataHora" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "usuarioId" TEXT,
    "acao" TEXT NOT NULL,
    "entidadeNome" TEXT NOT NULL,
    "entidadeId" TEXT,
    "descricao" TEXT,
    "ipAddress" TEXT,

    CONSTRAINT "logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "licencas_sessoes" (
    "id" TEXT NOT NULL,
    "licencaId" TEXT NOT NULL,
    "hwid" TEXT NOT NULL,
    "nomeComputador" TEXT,
    "ultimoHeartbeat" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "licencas_sessoes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "licencas_hwids_revogados" (
    "id" TEXT NOT NULL,
    "licencaId" TEXT NOT NULL,
    "hwid" TEXT NOT NULL,
    "revogadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "licencas_hwids_revogados_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "backups" (
    "id" TEXT NOT NULL,
    "clienteId" TEXT NOT NULL,
    "licencaId" TEXT NOT NULL,
    "hwid" TEXT,
    "tipo" "TipoBackup" NOT NULL,
    "ciclo" TEXT NOT NULL,
    "sequencia" INTEGER NOT NULL DEFAULT 0,
    "chaveS3" TEXT NOT NULL,
    "status" "StatusBackup" NOT NULL DEFAULT 'EMITIDO',
    "origem" TEXT NOT NULL DEFAULT 'AUTOMATICO',
    "tamanhoBytes" INTEGER NOT NULL,
    "tamanhoRealBytes" INTEGER,
    "codigoConteudo" TEXT,
    "erroMensagem" TEXT,
    "emitidoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "confirmadoEm" TIMESTAMP(3),

    CONSTRAINT "backups_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "cobrancas_renovacao" (
    "id" TEXT NOT NULL,
    "licencaId" TEXT NOT NULL,
    "clienteId" TEXT NOT NULL,
    "planoId" TEXT NOT NULL,
    "meses" INTEGER NOT NULL,
    "valor" DECIMAL(10,2) NOT NULL,
    "valorPlano" DECIMAL(10,2),
    "gateway" TEXT NOT NULL,
    "metodo" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDENTE',
    "gatewayCobrancaId" TEXT,
    "copiaECola" TEXT,
    "qrCodeBase64" TEXT,
    "urlCheckout" TEXT,
    "expiraEm" TIMESTAMP(3),
    "pagoEm" TIMESTAMP(3),
    "pagamentoId" TEXT,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizadoEm" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "cobrancas_renovacao_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "inscricoes_push" (
    "id" TEXT NOT NULL,
    "endpoint" TEXT NOT NULL,
    "p256dh" TEXT NOT NULL,
    "auth" TEXT NOT NULL,
    "usuarioId" TEXT,
    "descricao" TEXT,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "ultimoEnvioEm" TIMESTAMP(3),
    "falhasSeguidas" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "inscricoes_push_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "empresas_fiscal_config" (
    "id" TEXT NOT NULL,
    "clienteId" TEXT NOT NULL,
    "cnpj" TEXT NOT NULL,
    "razaoSocial" TEXT NOT NULL,
    "inscricaoEstadual" TEXT,
    "ambiente" INTEGER NOT NULL DEFAULT 1,
    "certificadoNome" TEXT,
    "certificadoVencimento" TIMESTAMP(3),
    "certificadoStatus" TEXT NOT NULL DEFAULT 'ATIVO',
    "focusEmpresaId" TEXT,
    "focusEmpresaToken" TEXT,
    "focusTokenProducao" TEXT,
    "focusTokenHomologacao" TEXT,
    "cscConfigurado" BOOLEAN NOT NULL DEFAULT false,
    "nfseRota" TEXT,
    "nfseCodigoMunicipio" TEXT,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizadoEm" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "empresas_fiscal_config_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "municipios_nfse" (
    "codigoIbge" TEXT NOT NULL,
    "nome" TEXT NOT NULL,
    "uf" TEXT NOT NULL,
    "rotaNaoMei" TEXT NOT NULL DEFAULT 'DESCONHECIDA',
    "exigeLoginPrefeitura" BOOLEAN NOT NULL DEFAULT false,
    "observacao" TEXT,
    "nfseHabilitada" BOOLEAN,
    "statusNfse" TEXT,
    "provedorNfse" TEXT,
    "requerCertificado" BOOLEAN,
    "possuiHomologacao" BOOLEAN,
    "possuiCancelamento" BOOLEAN,
    "obrigatorios" JSONB,
    "consultadoFocusEm" TIMESTAMP(3),
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizadoEm" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "municipios_nfse_pkey" PRIMARY KEY ("codigoIbge")
);

-- CreateTable
CREATE TABLE "consumo_fiscal" (
    "id" TEXT NOT NULL,
    "licencaId" TEXT NOT NULL,
    "competencia" TEXT NOT NULL,
    "ambiente" INTEGER NOT NULL,
    "tipoDocumento" TEXT NOT NULL DEFAULT 'NFE',
    "emitidas" INTEGER NOT NULL DEFAULT 0,
    "canceladas" INTEGER NOT NULL DEFAULT 0,
    "cotaExtra" INTEGER NOT NULL DEFAULT 0,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizadoEm" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "consumo_fiscal_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "emissao_log" (
    "id" TEXT NOT NULL,
    "licencaId" TEXT NOT NULL,
    "ref" TEXT NOT NULL,
    "ambiente" INTEGER NOT NULL,
    "tipoDocumento" TEXT NOT NULL DEFAULT 'NFE',
    "acao" TEXT NOT NULL,
    "resultado" TEXT NOT NULL,
    "httpStatus" INTEGER,
    "mensagem" TEXT,
    "codigoSefaz" INTEGER,
    "assinatura" TEXT,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "emissao_log_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "faturas_excedente_fiscal" (
    "id" TEXT NOT NULL,
    "licencaId" TEXT NOT NULL,
    "competencia" TEXT NOT NULL,
    "emitidas" INTEGER NOT NULL,
    "franquia" INTEGER NOT NULL,
    "excedentes" INTEGER NOT NULL,
    "valor" DECIMAL(10,2) NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDENTE',
    "stripeInvoiceId" TEXT,
    "erro" TEXT,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizadoEm" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "faturas_excedente_fiscal_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "avisos_fiscais" (
    "licencaId" TEXT NOT NULL,
    "competencia" TEXT NOT NULL,
    "tipo" TEXT NOT NULL,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "avisos_fiscais_pkey" PRIMARY KEY ("licencaId","competencia","tipo")
);

-- CreateTable
CREATE TABLE "idempotencia_fiscal" (
    "id" TEXT NOT NULL,
    "licencaId" TEXT NOT NULL,
    "chave" TEXT NOT NULL,
    "operacao" TEXT NOT NULL,
    "ref" TEXT,
    "resultado" JSONB NOT NULL,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "idempotencia_fiscal_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "modulos" (
    "id" TEXT NOT NULL,
    "identificador" TEXT NOT NULL,
    "nome" TEXT NOT NULL,
    "descricao" TEXT,
    "icone" TEXT,
    "ativo" BOOLEAN NOT NULL DEFAULT true,
    "ordem" INTEGER NOT NULL DEFAULT 0,
    "incluidoPorPadrao" BOOLEAN NOT NULL DEFAULT false,
    "precoMensal" DECIMAL(10,2),
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "modulos_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "plano_modulos" (
    "planoId" TEXT NOT NULL,
    "moduloId" TEXT NOT NULL,
    "cotaMensal" INTEGER,

    CONSTRAINT "plano_modulos_pkey" PRIMARY KEY ("planoId","moduloId")
);

-- CreateTable
CREATE TABLE "licencas_modulos_extras" (
    "licencaId" TEXT NOT NULL,
    "moduloId" TEXT NOT NULL,
    "dataContratacao" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "dataVencimento" TIMESTAMP(3),
    "valorCobrado" DECIMAL(10,2),
    "cortesia" BOOLEAN NOT NULL DEFAULT false,
    "observacao" TEXT,
    "cotaMensal" INTEGER,
    "stripeSubscriptionItemId" TEXT,

    CONSTRAINT "licencas_modulos_extras_pkey" PRIMARY KEY ("licencaId","moduloId")
);

-- CreateTable
CREATE TABLE "emails_log" (
    "id" TEXT NOT NULL,
    "tipo" TEXT NOT NULL,
    "destinatario" TEXT NOT NULL,
    "assunto" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "erro" TEXT,
    "resendId" TEXT,
    "html" TEXT NOT NULL,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "emails_log_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "planos_nome_key" ON "planos"("nome");

-- CreateIndex
CREATE UNIQUE INDEX "parceiros_codigo_key" ON "parceiros"("codigo");

-- CreateIndex
CREATE INDEX "parceiros_status_idx" ON "parceiros"("status");

-- CreateIndex
CREATE UNIQUE INDEX "comissoes_parceiro_pagamentoId_key" ON "comissoes_parceiro"("pagamentoId");

-- CreateIndex
CREATE INDEX "comissoes_parceiro_parceiroId_status_idx" ON "comissoes_parceiro"("parceiroId", "status");

-- CreateIndex
CREATE INDEX "comissoes_parceiro_competencia_idx" ON "comissoes_parceiro"("competencia");

-- CreateIndex
CREATE UNIQUE INDEX "usuarios_email_key" ON "usuarios"("email");

-- CreateIndex
CREATE UNIQUE INDEX "clientes_asaasCustomerId_key" ON "clientes"("asaasCustomerId");

-- CreateIndex
CREATE INDEX "clientes_email_idx" ON "clientes"("email");

-- CreateIndex
CREATE INDEX "clientes_usuarioId_idx" ON "clientes"("usuarioId");

-- CreateIndex
CREATE INDEX "clientes_parceiroId_idx" ON "clientes"("parceiroId");

-- CreateIndex
CREATE UNIQUE INDEX "clientes_pf_clienteId_key" ON "clientes_pf"("clienteId");

-- CreateIndex
CREATE UNIQUE INDEX "clientes_pj_clienteId_key" ON "clientes_pj"("clienteId");

-- CreateIndex
CREATE UNIQUE INDEX "licencas_chaveAtivacao_key" ON "licencas"("chaveAtivacao");

-- CreateIndex
CREATE INDEX "licencas_clienteId_idx" ON "licencas"("clienteId");

-- CreateIndex
CREATE INDEX "licencas_status_idx" ON "licencas"("status");

-- CreateIndex
CREATE INDEX "licencas_historico_licencaId_idx" ON "licencas_historico"("licencaId");

-- CreateIndex
CREATE INDEX "licencas_historico_criadoEm_idx" ON "licencas_historico"("criadoEm");

-- CreateIndex
CREATE UNIQUE INDEX "pagamentos_transacaoId_key" ON "pagamentos"("transacaoId");

-- CreateIndex
CREATE INDEX "pagamentos_licencaId_idx" ON "pagamentos"("licencaId");

-- CreateIndex
CREATE INDEX "pagamentos_clienteId_idx" ON "pagamentos"("clienteId");

-- CreateIndex
CREATE INDEX "pagamentos_criadoEm_idx" ON "pagamentos"("criadoEm");

-- CreateIndex
CREATE INDEX "transacoes_historico_clienteId_idx" ON "transacoes_historico"("clienteId");

-- CreateIndex
CREATE INDEX "transacoes_historico_licencaId_idx" ON "transacoes_historico"("licencaId");

-- CreateIndex
CREATE INDEX "transacoes_historico_pagamentoId_idx" ON "transacoes_historico"("pagamentoId");

-- CreateIndex
CREATE INDEX "transacoes_historico_criadoEm_idx" ON "transacoes_historico"("criadoEm");

-- CreateIndex
CREATE INDEX "logs_usuarioId_idx" ON "logs"("usuarioId");

-- CreateIndex
CREATE INDEX "logs_entidadeNome_entidadeId_idx" ON "logs"("entidadeNome", "entidadeId");

-- CreateIndex
CREATE INDEX "logs_dataHora_idx" ON "logs"("dataHora");

-- CreateIndex
CREATE INDEX "licencas_sessoes_ultimoHeartbeat_idx" ON "licencas_sessoes"("ultimoHeartbeat");

-- CreateIndex
CREATE UNIQUE INDEX "licencas_sessoes_licencaId_hwid_key" ON "licencas_sessoes"("licencaId", "hwid");

-- CreateIndex
CREATE UNIQUE INDEX "licencas_hwids_revogados_licencaId_hwid_key" ON "licencas_hwids_revogados"("licencaId", "hwid");

-- CreateIndex
CREATE INDEX "backups_licencaId_tipo_emitidoEm_idx" ON "backups"("licencaId", "tipo", "emitidoEm");

-- CreateIndex
CREATE INDEX "backups_licencaId_ciclo_status_sequencia_idx" ON "backups"("licencaId", "ciclo", "status", "sequencia");

-- CreateIndex
CREATE INDEX "backups_clienteId_idx" ON "backups"("clienteId");

-- CreateIndex
CREATE INDEX "backups_status_emitidoEm_idx" ON "backups"("status", "emitidoEm");

-- CreateIndex
CREATE UNIQUE INDEX "cobrancas_renovacao_gatewayCobrancaId_key" ON "cobrancas_renovacao"("gatewayCobrancaId");

-- CreateIndex
CREATE UNIQUE INDEX "cobrancas_renovacao_pagamentoId_key" ON "cobrancas_renovacao"("pagamentoId");

-- CreateIndex
CREATE INDEX "cobrancas_renovacao_licencaId_status_idx" ON "cobrancas_renovacao"("licencaId", "status");

-- CreateIndex
CREATE INDEX "cobrancas_renovacao_status_expiraEm_idx" ON "cobrancas_renovacao"("status", "expiraEm");

-- CreateIndex
CREATE UNIQUE INDEX "inscricoes_push_endpoint_key" ON "inscricoes_push"("endpoint");

-- CreateIndex
CREATE INDEX "inscricoes_push_usuarioId_idx" ON "inscricoes_push"("usuarioId");

-- CreateIndex
CREATE UNIQUE INDEX "empresas_fiscal_config_clienteId_key" ON "empresas_fiscal_config"("clienteId");

-- CreateIndex
CREATE UNIQUE INDEX "empresas_fiscal_config_cnpj_key" ON "empresas_fiscal_config"("cnpj");

-- CreateIndex
CREATE INDEX "municipios_nfse_uf_idx" ON "municipios_nfse"("uf");

-- CreateIndex
CREATE INDEX "consumo_fiscal_competencia_idx" ON "consumo_fiscal"("competencia");

-- CreateIndex
CREATE UNIQUE INDEX "consumo_fiscal_licencaId_competencia_ambiente_tipoDocumento_key" ON "consumo_fiscal"("licencaId", "competencia", "ambiente", "tipoDocumento");

-- CreateIndex
CREATE INDEX "emissao_log_licencaId_criadoEm_idx" ON "emissao_log"("licencaId", "criadoEm");

-- CreateIndex
CREATE INDEX "emissao_log_licencaId_assinatura_idx" ON "emissao_log"("licencaId", "assinatura");

-- CreateIndex
CREATE INDEX "emissao_log_ref_idx" ON "emissao_log"("ref");

-- CreateIndex
CREATE UNIQUE INDEX "faturas_excedente_fiscal_stripeInvoiceId_key" ON "faturas_excedente_fiscal"("stripeInvoiceId");

-- CreateIndex
CREATE INDEX "faturas_excedente_fiscal_status_idx" ON "faturas_excedente_fiscal"("status");

-- CreateIndex
CREATE UNIQUE INDEX "faturas_excedente_fiscal_licencaId_competencia_key" ON "faturas_excedente_fiscal"("licencaId", "competencia");

-- CreateIndex
CREATE INDEX "idempotencia_fiscal_criadoEm_idx" ON "idempotencia_fiscal"("criadoEm");

-- CreateIndex
CREATE UNIQUE INDEX "idempotencia_fiscal_licencaId_chave_key" ON "idempotencia_fiscal"("licencaId", "chave");

-- CreateIndex
CREATE UNIQUE INDEX "modulos_identificador_key" ON "modulos"("identificador");

-- CreateIndex
CREATE INDEX "licencas_modulos_extras_dataVencimento_idx" ON "licencas_modulos_extras"("dataVencimento");

-- CreateIndex
CREATE INDEX "emails_log_criadoEm_idx" ON "emails_log"("criadoEm");

-- CreateIndex
CREATE INDEX "emails_log_destinatario_idx" ON "emails_log"("destinatario");

-- CreateIndex
CREATE INDEX "emails_log_status_idx" ON "emails_log"("status");

-- AddForeignKey
ALTER TABLE "comissoes_parceiro" ADD CONSTRAINT "comissoes_parceiro_parceiroId_fkey" FOREIGN KEY ("parceiroId") REFERENCES "parceiros"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "comissoes_parceiro" ADD CONSTRAINT "comissoes_parceiro_clienteId_fkey" FOREIGN KEY ("clienteId") REFERENCES "clientes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "comissoes_parceiro" ADD CONSTRAINT "comissoes_parceiro_licencaId_fkey" FOREIGN KEY ("licencaId") REFERENCES "licencas"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "comissoes_parceiro" ADD CONSTRAINT "comissoes_parceiro_pagamentoId_fkey" FOREIGN KEY ("pagamentoId") REFERENCES "pagamentos"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "clientes" ADD CONSTRAINT "clientes_usuarioId_fkey" FOREIGN KEY ("usuarioId") REFERENCES "usuarios"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "clientes" ADD CONSTRAINT "clientes_parceiroId_fkey" FOREIGN KEY ("parceiroId") REFERENCES "parceiros"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "clientes_pf" ADD CONSTRAINT "clientes_pf_clienteId_fkey" FOREIGN KEY ("clienteId") REFERENCES "clientes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "clientes_pj" ADD CONSTRAINT "clientes_pj_clienteId_fkey" FOREIGN KEY ("clienteId") REFERENCES "clientes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "enderecos" ADD CONSTRAINT "enderecos_clienteId_fkey" FOREIGN KEY ("clienteId") REFERENCES "clientes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "licencas" ADD CONSTRAINT "licencas_clienteId_fkey" FOREIGN KEY ("clienteId") REFERENCES "clientes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "licencas" ADD CONSTRAINT "licencas_planoId_fkey" FOREIGN KEY ("planoId") REFERENCES "planos"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "licencas_historico" ADD CONSTRAINT "licencas_historico_licencaId_fkey" FOREIGN KEY ("licencaId") REFERENCES "licencas"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pagamentos" ADD CONSTRAINT "pagamentos_licencaId_fkey" FOREIGN KEY ("licencaId") REFERENCES "licencas"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pagamentos" ADD CONSTRAINT "pagamentos_clienteId_fkey" FOREIGN KEY ("clienteId") REFERENCES "clientes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "transacoes_historico" ADD CONSTRAINT "transacoes_historico_clienteId_fkey" FOREIGN KEY ("clienteId") REFERENCES "clientes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "transacoes_historico" ADD CONSTRAINT "transacoes_historico_licencaId_fkey" FOREIGN KEY ("licencaId") REFERENCES "licencas"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "transacoes_historico" ADD CONSTRAINT "transacoes_historico_pagamentoId_fkey" FOREIGN KEY ("pagamentoId") REFERENCES "pagamentos"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "logs" ADD CONSTRAINT "logs_usuarioId_fkey" FOREIGN KEY ("usuarioId") REFERENCES "usuarios"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "licencas_sessoes" ADD CONSTRAINT "licencas_sessoes_licencaId_fkey" FOREIGN KEY ("licencaId") REFERENCES "licencas"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "licencas_hwids_revogados" ADD CONSTRAINT "licencas_hwids_revogados_licencaId_fkey" FOREIGN KEY ("licencaId") REFERENCES "licencas"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "backups" ADD CONSTRAINT "backups_clienteId_fkey" FOREIGN KEY ("clienteId") REFERENCES "clientes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "backups" ADD CONSTRAINT "backups_licencaId_fkey" FOREIGN KEY ("licencaId") REFERENCES "licencas"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cobrancas_renovacao" ADD CONSTRAINT "cobrancas_renovacao_licencaId_fkey" FOREIGN KEY ("licencaId") REFERENCES "licencas"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cobrancas_renovacao" ADD CONSTRAINT "cobrancas_renovacao_clienteId_fkey" FOREIGN KEY ("clienteId") REFERENCES "clientes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cobrancas_renovacao" ADD CONSTRAINT "cobrancas_renovacao_planoId_fkey" FOREIGN KEY ("planoId") REFERENCES "planos"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cobrancas_renovacao" ADD CONSTRAINT "cobrancas_renovacao_pagamentoId_fkey" FOREIGN KEY ("pagamentoId") REFERENCES "pagamentos"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inscricoes_push" ADD CONSTRAINT "inscricoes_push_usuarioId_fkey" FOREIGN KEY ("usuarioId") REFERENCES "usuarios"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "empresas_fiscal_config" ADD CONSTRAINT "empresas_fiscal_config_clienteId_fkey" FOREIGN KEY ("clienteId") REFERENCES "clientes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "consumo_fiscal" ADD CONSTRAINT "consumo_fiscal_licencaId_fkey" FOREIGN KEY ("licencaId") REFERENCES "licencas"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "emissao_log" ADD CONSTRAINT "emissao_log_licencaId_fkey" FOREIGN KEY ("licencaId") REFERENCES "licencas"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "faturas_excedente_fiscal" ADD CONSTRAINT "faturas_excedente_fiscal_licencaId_fkey" FOREIGN KEY ("licencaId") REFERENCES "licencas"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "avisos_fiscais" ADD CONSTRAINT "avisos_fiscais_licencaId_fkey" FOREIGN KEY ("licencaId") REFERENCES "licencas"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "idempotencia_fiscal" ADD CONSTRAINT "idempotencia_fiscal_licencaId_fkey" FOREIGN KEY ("licencaId") REFERENCES "licencas"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "plano_modulos" ADD CONSTRAINT "plano_modulos_planoId_fkey" FOREIGN KEY ("planoId") REFERENCES "planos"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "plano_modulos" ADD CONSTRAINT "plano_modulos_moduloId_fkey" FOREIGN KEY ("moduloId") REFERENCES "modulos"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "licencas_modulos_extras" ADD CONSTRAINT "licencas_modulos_extras_licencaId_fkey" FOREIGN KEY ("licencaId") REFERENCES "licencas"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "licencas_modulos_extras" ADD CONSTRAINT "licencas_modulos_extras_moduloId_fkey" FOREIGN KEY ("moduloId") REFERENCES "modulos"("id") ON DELETE CASCADE ON UPDATE CASCADE;

