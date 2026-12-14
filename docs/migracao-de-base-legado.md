# Roteiro: trocar o `db push` de produção por migrações (PLAT-10)

**Quem executa:** você, na VPS. O agente não roda nada disto (`.agent/AGENT.md` §6.3).
**Quando:** **antes do primeiro deploy** depois da PLAT-11, que troca o `db push` por `npm run db:migrar` no deploy.
**Por quê:** com migrações versionadas, nenhum deploy altera o banco sem uma migração revisada e commitada (risco R7 do plano). É um item do Portão A.

## O que muda

- As duas migrações antigas foram **arquivadas** em `prisma/migracoes-arquivadas/` (estavam quebradas: ver o README de lá e a ADR-006).
- O histórico agora começa em `prisma/migrations/20261201230000_base_schema_atual/`, que descreve o banco inteiro como ele está hoje.
- Em produção essa base **não é executada**: o banco já está assim. Ela só é **marcada como aplicada**.

## Passos

Na pasta do projeto na VPS, já com o código novo (`git pull`), e com o `apps/server/.env` de produção no lugar:

**1. Backup do banco** (guarde fora da VPS):

```bash
pg_dump "$DATABASE_URL" --format=custom --file=backup-antes-da-base-$(date +%F).dump
```

**2. Confirme que produção está igual ao schema** (o último `db push` deveria garantir). O comando sai com 0 se estiver igual:

```bash
npx prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --exit-code
```

Se sair diferente de 0 (há diferença), **pare** e traga a saída para análise. Não siga para o passo 3.

**3. Veja o que o banco já registra:**

```bash
npx prisma migrate status
```

Se aparecerem as duas antigas (`..._migracao_inicial_postgres`, `..._remove_tipo_cliente`) como aplicadas, tudo bem: elas ficam lá e não atrapalham.

**4. Marque a base como aplicada** (não executa nada no banco, só registra):

```bash
npx prisma migrate resolve --applied 20261201230000_base_schema_atual
```

**5. Confira:**

```bash
npx prisma migrate status
```

Tem que dizer **"Database schema is up to date!"**.

## Daqui em diante

- O deploy usa `npm run db:migrar` (`prisma migrate deploy`), nunca `db:push` (que agora recusa rodar com `NODE_ENV=production`).
- Mudança no `schema.prisma` do legado só por migração nova, revisada e commitada (skill `migration` §3.1).

## Se algo der errado

- Passo 2 com diferença: nada foi alterado. Traga a saída.
- Passo 4 marcou e você quer desfazer: `npx prisma migrate resolve --rolled-back 20261201230000_base_schema_atual`. Nenhuma tabela foi tocada.
- Qualquer dúvida no meio: o backup do passo 1 restaura o banco com `pg_restore`.
