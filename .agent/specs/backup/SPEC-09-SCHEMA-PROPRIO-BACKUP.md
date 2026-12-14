# Backup 09 — Tabela no schema `backup` (Prisma no `apps/api`)

| Campo        | Valor |
|--------------|-------|
| Status       | Backlog |
| Lugar        | Sistema novo (`apps/api/prisma/`, `modulos/backup/infra/`) + legado (`prisma/schema.prisma`) |
| Fase         | 1 · Backup (fecha a definição de pronto) |
| Dependências | SPEC-08; **fase 2** com o aviso de retenção migrado para `comunicacao`; os 3 scripts que leem `backups` revistos |
| Bloqueia     | — |
| Referência   | [acordo](../../docs/backup/ACORDO.md) D-03, D-04, D-22; skill `migration` §2 e §5 ("mover dados do public"); regra `strangler-migration` §4 |

> **Revisão (2026-12-12) — a base Prisma veio da fiscal FIS-01 (nota prevista na FIS-01 §8):** a base Prisma do `apps/api` foi criada pela [fiscal FIS-01](../fiscal/completed/SPEC-01-BASE-FISCAL.md) (dependências `prisma`, `@prisma/client` e `@prisma/adapter-pg` 7.8.0, `apps/api/prisma.config.ts`, `src/plataforma/banco/prisma.ts` com o `ClienteDoPrisma`, scripts `prisma:gerar` e `prisma:migrar`, CI, `deploy.sh`, banco descartável e a regra `prisma-so-na-infra`). Esta spec só acrescenta `"backup"` em `schemas`, o model `Backup`, as migrações dela e o repositório Prisma. A tabela de controle das migrações fica no schema `api_migracoes`. O gerador usa `importFileExtension = "js"`. A nota da PLAT-02 (§8) passa a ser: "o Prisma entra pela fiscal FIS-01 ou pela backup SPEC-09, a que for implementada primeiro" (foi a FIS-01).

## 1. Objetivo

Levar a tabela do backup para o schema dele (`backup.backups`), com o Prisma e migrações no `apps/api`. É o último item da definição de pronto do módulo e o padrão que os próximos módulos vão seguir.

## 2. Escopo

**Dentro:** `apps/api/prisma/schema.prisma` com `multiSchema` e o model `Backup` em `@@schema("backup")`; migração que cria o schema, copia os dados e confere a contagem; troca de `backup-repositorio-sql.ts` por `backup-repositorio-prisma.ts`; remoção do model `Backup` do `prisma/schema.prisma` do legado (com migração do legado que apaga `public.backups` só **depois** da cópia conferida); os 3 scripts de F15.

**Fora:** as outras tabelas que o backup lê (`licencas`, `clientes`...), que continuam pelo adaptador até a fase 5.

## 3. Arquivos afetados

| Arquivo | Ação | O quê |
|---------|------|-------|
| `apps/api/prisma/schema.prisma` | criar | Gerador, `schemas = ["backup"]`, model `Backup` e enums no schema `backup` |
| `apps/api/prisma.config.ts` | criar | Caminho do schema, `DATABASE_URL`, `shadowDatabaseUrl` |
| `apps/api/prisma/migrations/<carimbo>_backup_schema_proprio/migration.sql` | criar | Cria schema, enums, tabela e índices; `INSERT ... SELECT` de `public.backups`; conferência de contagem |
| `apps/api/src/plataforma/banco/prisma.ts` | criar | `PrismaClient` com `@prisma/adapter-pg` sobre o pool da PLAT-02 |
| `apps/api/src/modulos/backup/infra/backup-repositorio-prisma.ts` | criar | Mesma porta, sobre `backup.backups` |
| `apps/api/src/modulos/backup/infra/legado/backup-repositorio-sql.ts` | remover | Substituído |
| `prisma/schema.prisma` (legado) | alterar | Tirar o model `Backup` e os enums `TipoBackup`/`StatusBackup` |
| `prisma/migrations/<carimbo>_remove_backups_do_public/migration.sql` | criar | `DROP TABLE public.backups` (só depois da conferência §6.3) |
| `packages/database/src/repositories/backup.repository.ts` | remover | O aviso de retenção já saiu na fase 2 |
| `scripts/checar-elos-backup.ts`, `limpar-backups-para-cadeia.ts`, `sincronizar-inventario-backup.ts` | remover ou portar | Decidir com o usuário antes de começar (§7) |
| `apps/api/package.json` | alterar | `prisma`, `@prisma/client`, `@prisma/adapter-pg` 7.8.0; scripts `prisma:gerar` e `prisma:migrar` |
| `.github/workflows/api.yml` e `infra/deploy.sh` | alterar | `prisma generate` e `migrate deploy` do `apps/api` |

## 4. Contrato da API

Nenhum.

## 5. Dados e eventos

Mudança arriscada de dados (skill `migration` §5): **mover dados do `public` para o schema do módulo**.

- Cópia com contagem antes e depois, na mesma migração (falha se diferente).
- Backup do banco (`pg_dump`) antes do deploy.
- `DROP` da tabela antiga numa migração **separada**, aplicada só depois de o usuário conferir a contagem em produção.

## 6. Especificação técnica

### 6.1. Schema do Prisma do `apps/api`

```prisma
// Só os schemas NOVOS. Nunca um model do "public" (regra backend-architecture §4.5).
generator client {
  provider = "prisma-client"
  output   = "../src/plataforma/banco/gerado"   // fora do node_modules: não colide com o client do legado
  moduleFormat = "cjs"
}

datasource db {
  provider = "postgresql"
  schemas  = ["backup"]
}

enum TipoDeBackup {
  FULL
  FRAGMENTO
  @@schema("backup")
}

model Backup {
  id    String @id @default(uuid())
  // ... mesmos campos do model Backup do legado, mesmos índices ...
  @@map("backups")
  @@schema("backup")
}
```

As opções do gerador `prisma-client` (`output`, `moduleFormat`) e do `multiSchema` são conferidas na documentação do Prisma 7.8 instalado antes de escrever o arquivo (checklist da skill `spec`: comportamento de biblioteca), com um teste descartável no scratchpad.

Sem `@relation` com `licencas` ou `clientes` (ficam em outro schema e são de outros módulos); as chaves estrangeiras do `public` **não** são recriadas. A exclusão em cascata que o legado tinha (apagar a licença apagava os backups) passa a ser coberta pela tarefa `RemoverOrfaos`, que já existe.

### 6.2. Ordem na produção

1. Deploy com a migração de cópia (o sistema novo passa a usar `backup.backups`).
2. Usuário confere: `SELECT count(*) FROM backup.backups` = `SELECT count(*) FROM public.backups`.
3. Deploy seguinte com a migração do legado que apaga `public.backups`.

### 6.3. Conferência dentro da migração

```sql
-- Copia e confere na mesma transação: se a contagem não bater, a migração falha e nada muda.
INSERT INTO backup.backups SELECT ... FROM public.backups;
DO $$
BEGIN
  IF (SELECT count(*) FROM backup.backups) <> (SELECT count(*) FROM public.backups) THEN
    RAISE EXCEPTION 'contagem diferente entre public.backups e backup.backups';
  END IF;
END $$;
```

## 7. Decisões desta spec

1. Os 3 scripts de operação (F15) são decididos **com o usuário** no início da spec: portar para `apps/api` ou remover. Enquanto isso, esta spec não começa.
2. Sem chave estrangeira entre schemas (§6.1).

## 8. Ajustes em outras specs

- **Plataforma PLAT-02** — nota de revisão quando esta spec for ativada: "o Prisma entra pela backup SPEC-09".

## 9. Critérios de aceite

- [ ] Migração aplicada num banco descartável com 1.000 linhas em `public.backups` → 1.000 em `backup.backups`
- [ ] Contagem diferente → a migração falha e nada é criado
- [ ] As 50 gravações de contrato continuam verdes com o repositório Prisma
- [ ] `apps/api/prisma/schema.prisma` não tem nenhum model do `public`
- [ ] Definição de pronto do módulo (regra `strangler-migration` §4) inteira marcada, com evidência no `SUMMARY.md` do backup

## 10. Casos de teste

1. `backup-repositorio-prisma.integracao.test.ts`: os mesmos 8 casos da SPEC-03 §10.1, agora contra `backup.backups`.
2. Migração de cópia com contagem igual e com contagem forçada diferente.
3. Suíte de contrato completa (SPEC-05) verde.
