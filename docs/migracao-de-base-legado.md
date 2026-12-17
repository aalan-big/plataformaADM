# Roteiro: trocar o `db push` de produção por migrações (PLAT-10)

**Quem executa:** você, na VPS. O agente não roda nada disto (`.agent/AGENT.md` §6.3).
**Quando:** **uma vez**, antes do primeiro `npm run deploy` com o `infra/deploy.sh` (ele recusa publicar enquanto a base não estiver marcada).
**Por quê:** com migrações versionadas, nenhum deploy altera o banco sem uma migração revisada e commitada (risco R7 do plano). É um item do Portão A.
**Ensaiado em 2026-12-15** num banco descartável criado com o schema de produção (`fe1b142`): os passos abaixo terminam com "No difference detected".

## O que muda

- As duas migrações antigas foram **arquivadas** em `prisma/migracoes-arquivadas/` (estavam quebradas: ver o README de lá e a ADR-006).
- O histórico começa em `prisma/migrations/20261201230000_base_schema_atual/`. Em produção essa base **não é executada**: ela só é **marcada como aplicada**.
- A base foi gerada num fork e **não é igual à produção**. A migração seguinte, `20261215120000_corrige_base_producao`, acerta a diferença com `ADD COLUMN IF NOT EXISTS` (só acrescenta colunas; nenhum dado muda):

| Colunas | Na base | Em produção (dez/2026) | O que a correção faz em produção |
|---------|---------|------------------------|----------------------------------|
| `empresas_fiscal_config`: `emissorNfe`, `emissorNfce`, `uf` (NotaBig, 2ab9ac0) | não | sim (db push de 05/12) | nada (já existem) |
| `clientes`: `emailConfirmadoEm`, `falhasLogin`, `bloqueadoAte`, `tokenConfirmacaoEmail`, `tokenConfirmacaoExpiraEm`, `tokenSenha`, `tokenSenhaExpiraEm`, `ultimoEnvioLinkEm` (LIC-06) | sim | não | cria |
| `clientes_pf`: `telefone`, `celular` | sim | não | cria |

## Antes de começar

- Faça o roteiro e o `npm run deploy` **em seguida, na mesma sessão**. Depois do `git pull`, o processo `api` (que roda o código-fonte direto, sem compilar) passaria a usar o código novo se reiniciasse por qualquer motivo, e o código novo só funciona com o deploy completo.
- Tenha o `apps/web/.env` com `SERVER_URL=https://api.startbig.com.br` e o `apps/api/.env` com `DATABASE_URL`: o `deploy.sh` confere os dois e cancela sem eles.

## Passos

Na pasta do projeto na VPS (`/root/plataformaADM`), com o `apps/server/.env` de produção no lugar:

**1. Traga o código novo:**

```bash
git pull --ff-only
```

**2. Backup do banco** (guarde fora da VPS). A URL vem do `apps/server/.env`:

```bash
npx dotenv -e apps/server/.env -- bash -c 'pg_dump "${DIRECT_URL:-$DATABASE_URL}" --format=custom --file=backup-antes-da-base-$(date +%F).dump'
```

Confira que o arquivo existe e não está vazio (`ls -lh backup-antes-da-base-*.dump`).

**3. Veja a diferença entre produção e o schema novo** (só mostra, não altera nada):

```bash
npx prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --script
```

O esperado é **exatamente** isto (a ordem das colunas pode variar):

```sql
-- AlterTable
ALTER TABLE "clientes" ADD COLUMN     "bloqueadoAte" TIMESTAMP(3),
ADD COLUMN     "emailConfirmadoEm" TIMESTAMP(3),
ADD COLUMN     "falhasLogin" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "tokenConfirmacaoEmail" TEXT,
ADD COLUMN     "tokenConfirmacaoExpiraEm" TIMESTAMP(3),
ADD COLUMN     "tokenSenha" TEXT,
ADD COLUMN     "tokenSenhaExpiraEm" TIMESTAMP(3),
ADD COLUMN     "ultimoEnvioLinkEm" TIMESTAMP(3);
-- AlterTable
ALTER TABLE "clientes_pf" ADD COLUMN     "celular" TEXT,
ADD COLUMN     "telefone" TEXT;
```

Apareceu qualquer outra coisa (outra tabela, `DROP`, `ALTER COLUMN`, índice)? **Pare** e traga a saída para análise. Nada foi alterado até aqui.

**4. Veja o que o banco já registra:**

```bash
npx prisma migrate status
```

Se aparecerem as duas antigas (`..._migracao_inicial_postgres`, `..._remove_tipo_cliente`) como aplicadas, tudo bem: elas ficam lá e não atrapalham. As duas novas aparecem como pendentes.

**5. Marque a base como aplicada** (não executa nada no banco, só registra):

```bash
npx prisma migrate resolve --applied 20261201230000_base_schema_atual
```

**6. Aplique a correção** (cria só as colunas da tabela acima):

```bash
npm run db:migrar
```

Tem que dizer `Applying migration 20261215120000_corrige_base_producao` e `All migrations have been successfully applied`. O código que está rodando não usa essas colunas, então nada muda para os clientes ainda.

**7. Confira que produção ficou igual ao schema:**

```bash
npx prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --exit-code
```

Tem que dizer **"No difference detected."**. Depois disso, siga para o `npm run deploy`.

## Daqui em diante

- O deploy usa `npm run db:migrar` (`prisma migrate deploy`), nunca `db:push` (que agora recusa rodar com `NODE_ENV=production`).
- Depois das migrações, o `deploy.sh` repete o passo 7 e **cancela antes do build e do restart** se o banco não estiver igual ao schema.
- Mudança no `schema.prisma` do legado só por migração nova, revisada e commitada (skill `migration` §3.1).

## Se algo der errado

- Passo 3 com diferença inesperada: nada foi alterado. Traga a saída.
- Passo 5 marcou e você quer desfazer (antes do passo 6): `npx prisma migrate resolve --rolled-back 20261201230000_base_schema_atual`. Nenhuma tabela foi tocada.
- Passo 6 falhou: confira com o passo 3 o que ficou e traga a saída. Rodar a correção de novo é seguro (cada coluna tem `IF NOT EXISTS`). As colunas novas são opcionais ou com padrão e podem ficar no banco mesmo que você volte o código.
- Qualquer dúvida no meio: o backup do passo 2 restaura o banco com `pg_restore`.
