-- ============================================================================
-- Corrige a migração de base (20261201230000_base_schema_atual) para que ela e o
-- banco de produção terminem IGUAIS ao schema.prisma.
--
-- Por que existe: a base foi gerada num fork, em 2026-12-01, e não bate com a
-- produção em dois pontos:
--   1. Faltam na base as colunas da emissão pela NotaBig (emissorNfe, emissorNfce,
--      uf), que a produção JÁ TEM desde o db push de 2026-12-05 (commit 2ab9ac0).
--   2. Estão na base as colunas da LIC-06 (Cliente e ClientePF), que a produção
--      NUNCA recebeu (o código delas não tinha ido para a VPS).
--
-- Como a base não pode ser editada (skill migration §4.1), esta migração acrescenta
-- as duas coisas com "IF NOT EXISTS". Assim ela serve aos dois bancos:
--   - banco novo (Render, testes), criado pela base: cria as 3 colunas da NotaBig;
--     as da LIC-06 já existem e são puladas;
--   - produção, com a base só MARCADA como aplicada: cria as da LIC-06; as da
--     NotaBig já existem e são puladas.
--
-- Só ADD COLUMN, todas opcionais ou com DEFAULT: nenhum dado é alterado ou apagado,
-- e as tabelas não ficam travadas além de um instante.
-- ============================================================================

-- 1. Emissão pela NotaBig (já em produção; faltava na base)
ALTER TABLE "empresas_fiscal_config"
    ADD COLUMN IF NOT EXISTS "emissorNfe" TEXT NOT NULL DEFAULT 'FOCUS',
    ADD COLUMN IF NOT EXISTS "emissorNfce" TEXT NOT NULL DEFAULT 'FOCUS',
    ADD COLUMN IF NOT EXISTS "uf" TEXT;

-- 2. LIC-06: conta, confirmação do cadastro e login protegido (na base; faltava em produção)
ALTER TABLE "clientes"
    ADD COLUMN IF NOT EXISTS "emailConfirmadoEm" TIMESTAMP(3),
    ADD COLUMN IF NOT EXISTS "falhasLogin" INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS "bloqueadoAte" TIMESTAMP(3),
    ADD COLUMN IF NOT EXISTS "tokenConfirmacaoEmail" TEXT,
    ADD COLUMN IF NOT EXISTS "tokenConfirmacaoExpiraEm" TIMESTAMP(3),
    ADD COLUMN IF NOT EXISTS "tokenSenha" TEXT,
    ADD COLUMN IF NOT EXISTS "tokenSenhaExpiraEm" TIMESTAMP(3),
    ADD COLUMN IF NOT EXISTS "ultimoEnvioLinkEm" TIMESTAMP(3);

-- 3. Contato do titular PF (na base; faltava em produção)
ALTER TABLE "clientes_pf"
    ADD COLUMN IF NOT EXISTS "telefone" TEXT,
    ADD COLUMN IF NOT EXISTS "celular" TEXT;
