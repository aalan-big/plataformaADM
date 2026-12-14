# Plataforma 10 — Migração de base do banco legado e fim do `db push`

| Campo        | Valor |
|--------------|-------|
| Status       | Concluída (2026-12-01) |
| Lugar        | Legado (`prisma/`, `prisma.config.ts`, `package.json` da raiz) |
| Fase         | 0 · Fundação — bloco 2 (Portão A) |
| Dependências | A branch `fix/licenca-seguranca` no `main` **antes** de gerar a base (§7.1) |
| Bloqueia     | PLAT-11; Portão A |
| Referência   | [acordo](../../../docs/plataforma/ACORDO.md) D-26; fatos F8 e F9; skill `migration` §3 e §4; risco R7 |

> **Revisão 1 (2026-12-01) — implementação, decisão do usuário:**
> - As duas migrações antigas **não se sustentam** (a segunda altera `clientes`, que nenhuma migração cria): o `migrate diff --from-migrations` falha com `relation "clientes" does not exist`. Por isso não dava para criar a base "por cima" delas (§2, §6.2, decisão 2 da §7).
> - **Decisão do usuário:** as duas foram **arquivadas** com `git mv` (conteúdo intacto) em `prisma/migracoes-arquivadas/`, com README, e a base `20261201230000_base_schema_atual` foi gerada **do vazio** (`migrate diff --from-empty`): 804 linhas, 29 tabelas, nenhum `DROP`, já com as colunas da LIC-06. Exceção à regra do `AGENT.md` §6.3 registrada na [ADR-006](../../../docs/_arquitetura/adr/ADR-006-MIGRACOES-ANTIGAS-ARQUIVADAS.md).
> - O roteiro de produção (§6.4) muda: marca-se só a **base** como aplicada; as duas antigas continuam registradas no banco sem atrapalhar (verificado numa produção simulada).
> - O `db:push` roda a trava depois do `dotenv` (vale o `NODE_ENV` do terminal e o do `.env`).
> - Critério "as duas migrações antigas byte a byte iguais": cumprido no arquivo arquivado (`git mv`, similaridade 100%).
> - Fora da lista: `prisma/migracoes-arquivadas/README.md`, ADR-006, `CLAUDE.md` (`db:migrar`).

## 1. Objetivo

Trocar o `prisma db push` de produção por migrações versionadas. Depois desta spec, nenhum deploy do legado consegue alterar o banco sem uma migração revisada e commitada (risco R7), e o sistema novo pode criar os schemas dele sem medo de o legado apagá-los.

## 2. Escopo

**Dentro:**

- `shadowDatabaseUrl` no `prisma.config.ts` (necessário para gerar a diferença no Prisma 7, F9).
- Uma migração nova, por cima das duas antigas, que leva o banco ao `prisma/schema.prisma` atual.
- Conferência num banco descartável.
- Scripts da raiz: `db:migrar` (`prisma migrate deploy`); `db:push` passa a recusar rodar com `NODE_ENV=production`.
- O **roteiro de produção** (§6.4), que o usuário executa.

**Fora:** o script `deploy` completo (PLAT-11); qualquer mudança no `schema.prisma`.

## 3. Arquivos afetados

| Arquivo | Ação | O quê |
|---------|------|-------|
| `prisma.config.ts` | alterar | `shadowDatabaseUrl: process.env.SHADOW_DATABASE_URL` (só quando definida) |
| `prisma/migrations/<AAAAMMDDHHMMSS>_base_schema_atual/migration.sql` | criar | A diferença entre as 2 migrações antigas e o schema atual |
| `prisma/migrations/20260418165620_migracao_inicial_postgres/` | **não mexer** | Regra `migration` §4.1 |
| `prisma/migrations/20260524094842_remove_tipo_cliente/` | **não mexer** | Idem |
| `package.json` (raiz) | alterar | `db:migrar`; `db:push` com trava de produção |
| `scripts/recusar-em-producao.mjs` | criar | Sai com erro se `NODE_ENV=production` (usado pelo `db:push`) |
| `apps/server/.env.example` | alterar | `SHADOW_DATABASE_URL` comentada (banco vazio, só para gerar migração) |
| `docs/migracao-de-base-legado.md` | criar | O roteiro de produção (§6.4) |
| `.agent/skills/migration/SKILL.md` | alterar | §0: "produção atualizada por `prisma migrate deploy`"; §3: passo concluído com o nome da migração |

## 4. Contrato da API

Nenhum.

## 5. Dados e eventos

Nenhuma mudança de dados em produção: lá, a migração nova é só **marcada** como aplicada (o `db push` já deixou o banco nesse estado).

## 6. Especificação técnica

### 6.1. `prisma.config.ts`

```ts
export default defineConfig({
  schema: './prisma/schema.prisma',
  datasource: {
    url: (process.env.DIRECT_URL ?? process.env.DATABASE_URL)!,
    // Banco VAZIO e descartável que o Prisma usa para "ensaiar" as migrações e descobrir a
    // diferença para o schema. Só é preciso para GERAR migração; o deploy não usa.
    ...(process.env.SHADOW_DATABASE_URL ? { shadowDatabaseUrl: process.env.SHADOW_DATABASE_URL } : {}),
  },
})
```

### 6.2. Gerar a migração (num ambiente com PostgreSQL descartável)

```bash
# Tudo apontando para bancos DESCARTÁVEIS criados agora (skill migration §1).
export DATABASE_URL=postgresql://postgres@localhost:55432/base_vazia
export DIRECT_URL=$DATABASE_URL
export SHADOW_DATABASE_URL=postgresql://postgres@localhost:55432/sombra
```
```bash
# Diferença entre "as 2 migrações antigas aplicadas" e o schema.prisma de hoje.
npx prisma migrate diff --from-migrations prisma/migrations --to-schema prisma/schema.prisma --script > /tmp/base.sql
```

O SQL vai para `prisma/migrations/<carimbo>_base_schema_atual/migration.sql` **depois de revisado** (skill `migration` §2.3): sem `DROP TABLE` de tabela com dados, sem `DROP COLUMN` (se houver, parar e perguntar ao usuário).

### 6.3. Conferir no banco descartável

```bash
npx prisma migrate deploy          # aplica as 3 migrações num banco vazio
```
```bash
# Nenhuma diferença entre o banco migrado e o schema: a base está completa.
npx prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --exit-code
```

`--exit-code` faz o comando sair com erro se houver diferença.

### 6.4. Roteiro de produção (o usuário executa; `docs/migracao-de-base-legado.md`)

1. **Backup do banco** de produção (`pg_dump`), guardado fora da VPS.
2. Conferir que produção está igual ao schema (o `db push` mais recente deveria garantir):
   `npx prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --exit-code`. Diferença → **parar** e trazer a saída para análise.
3. Ver quais migrações o banco já registra: `npx prisma migrate status`.
4. Marcar como aplicadas as que faltarem, na ordem: `npx prisma migrate resolve --applied <nome>` (as 2 antigas, se não estiverem registradas, e a nova).
5. `npx prisma migrate status` → "Database schema is up to date".
6. A partir daqui, o deploy usa `npm run db:migrar` (PLAT-11), nunca `db:push`.

O agente **não** executa nenhum passo deste roteiro (`AGENT.md` §6.3).

## 7. Decisões desta spec

1. A base é gerada **depois** de a branch `fix/licenca-seguranca` entrar no `main`, porque ela muda o `schema.prisma` (colunas novas da LIC-06). Gerada antes, essas colunas ficariam sem migração e chegariam a produção só por `db push`.
2. As duas migrações antigas ficam intactas; a nova vai por cima (acordo D-26).
3. `db:push` continua existindo para banco descartável, mas recusa `NODE_ENV=production`.

## 8. Ajustes em outras specs

Nenhum.

## 9. Critérios de aceite

- [x] `migrate deploy` num banco vazio aplica as 3 migrações sem erro
- [x] `migrate diff --from-config-datasource --to-schema ... --exit-code` sai com 0 depois disso
- [x] O SQL novo não tem `DROP TABLE` nem `DROP COLUMN`
- [x] As duas migrações antigas estão byte a byte iguais (`git diff` vazio nelas)
- [x] `NODE_ENV=production npm run db:push` sai com erro antes de chamar o Prisma
- [x] `docs/migracao-de-base-legado.md` tem o roteiro do §6.4

## 10. Casos de teste

1. Banco descartável vazio → `npm run db:migrar` → `migrate status` diz "up to date" (critério 1).
2. Diferença zero com `--exit-code` (critério 2).
3. Banco descartável preparado por `db push` do schema atual (simula produção) → `migrate resolve --applied` das 3 → `migrate status` "up to date" e `migrate deploy` não faz nada (ensaio do roteiro §6.4).
4. `NODE_ENV=production npm run db:push` → código de saída diferente de 0 e mensagem "db:push é proibido em produção; use db:migrar".
