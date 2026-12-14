---
name: migration
description: Como criar, revisar, aplicar e testar migrações Prisma na plataformaADM — um schema PostgreSQL por módulo no sistema novo (apps/api/prisma) e a saída do prisma db push no legado (migração de base do schema public, fase 0). Cobre banco descartável, a armadilha do DIRECT_URL, a revisão do SQL gerado e as regras para não quebrar o banco compartilhado de produção. Use sempre que um schema.prisma for criado ou alterado.
---

# Skill `migration` — Prisma Migrate na plataformaADM

> Caminhos com `@/` são relativos a `.agent/`. Comandos rodam na raiz do repositório, salvo indicação.

**O que é uma migração?** Um arquivo SQL que descreve **uma mudança no banco** (criar tabela, adicionar coluna). O Prisma guarda no banco quais migrações já foram aplicadas (tabela `_prisma_migrations`) e aplica as que faltam, em ordem. Assim o banco de produção acompanha o código com histórico e sem surpresa. O `prisma db push`, que o legado usa hoje, **não** guarda histórico: ele força o banco a ficar igual ao schema e pode apagar coisas (risco R7 do plano).

## 0. Configuração atual

| | Legado | Sistema novo |
|---|--------|--------------|
| Schema | `prisma/schema.prisma` (29 models, schema `public`) | `apps/api/prisma/schema.prisma` (um `@@schema` por módulo) — criado na fase 0 |
| Config | `prisma.config.ts` na raiz: carrega `apps/server/.env` e usa **`DIRECT_URL` se existir, senão `DATABASE_URL`** | Definida na fase 0 |
| Migrações | `prisma/migrations/` começa na base `20261201230000_base_schema_atual` (PLAT-10; as 2 antigas estão arquivadas, ADR-006); produção por `npm run db:migrar` depois do roteiro `docs/migracao-de-base-legado.md` | `apps/api/prisma/migrations/`, aplicadas por `prisma migrate deploy` no deploy |
| Quem aplica em produção | O usuário (`npm run deploy`) | O deploy com CI verde |

> ⚠️ **Armadilha do `DIRECT_URL`:** o `prisma.config.ts` lê o `apps/server/.env` e **prefere `DIRECT_URL`**. Se você exportar só `DATABASE_URL` apontando para um banco descartável, o Prisma pode usar o `DIRECT_URL` do `.env` (que pode ser o banco real). **Sempre exporte as duas** para o banco descartável. O `dotenv` não sobrescreve variável que já existe no ambiente, então as exportadas vencem o `.env`.

---

## 1. Banco descartável (sempre)

Nunca gere, aplique ou teste migração num banco com dados reais (produção, homologação, o banco de outra pessoa). Use um PostgreSQL só seu:

```bash
# Sobe um PostgreSQL vazio num contêiner, na porta 55432 (longe da 5432 de um banco local real)
docker run --name pg-migracao -e POSTGRES_PASSWORD=teste -e POSTGRES_DB=migracao -p 55432:5432 -d postgres:16
```

```bash
# As DUAS variáveis apontam para o banco descartável (ver a armadilha do DIRECT_URL)
export DATABASE_URL="postgresql://postgres:teste@localhost:55432/migracao"
export DIRECT_URL="$DATABASE_URL"
```

PowerShell: `$env:DATABASE_URL = "postgresql://postgres:teste@localhost:55432/migracao"; $env:DIRECT_URL = $env:DATABASE_URL`.

Sem Docker? Peça ao usuário um banco de teste. Não use o banco "de desenvolvimento" do `.env` sem confirmar que ele é descartável.

---

## 2. Sistema novo: fluxo padrão

### 2.1. Alterar o schema

Edite `apps/api/prisma/schema.prisma`. Cada model fica no schema do **módulo dono** (`@@schema("backup")`), com nome de tabela em `snake_case` (`@@map`), dinheiro em centavos (`Int`/`BigInt`) ou `Decimal`, nunca `Float`. Comente o campo quando o nome não for óbvio (`///` vira documentação no Prisma).

```prisma
/// Um envio de backup feito pelo ERP de uma loja.
model Backup {
  id         String   @id @default(uuid())          // identificador único, gerado pelo banco
  licencaId  String   @map("licenca_id")            // de qual licença é (sem relação: a licença é de outro módulo)
  tipo       String                                  // "banco" ou "imagens"
  tamanhoBytes BigInt @map("tamanho_bytes")         // tamanho do arquivo; BigInt porque passa de 2 GB
  criadoEm   DateTime @default(now()) @map("criado_em")

  @@index([licencaId])                               // as consultas sempre filtram por licença
  @@map("backup")                                    // nome da tabela no banco
  @@schema("backup")                                 // a tabela mora no schema do módulo dono
}
```

- **Sem `@relation` para model de outro módulo.** A ligação entre módulos é só o id (`licencaId`); quem precisa do dado pergunta ao `index.ts` do dono. Relação só dentro do mesmo schema.
- Nunca declare para gravação um model do schema `public` (legado) no schema do sistema novo.

### 2.2. Gerar a migração

```bash
# Na pasta do sistema novo, com DATABASE_URL e DIRECT_URL no banco descartável
npx prisma migrate dev --name descricao_curta_em_snake_case --create-only
```

O `--create-only` gera o arquivo **sem aplicar**, para você revisar antes. O arquivo nasce em `apps/api/prisma/migrations/<data>_<nome>/migration.sql`.

### 2.3. Revisar o SQL gerado (obrigatório)

Leia o `migration.sql` inteiro e confira:

- [ ] Só tem o que você mudou, e só nos schemas do sistema novo (nenhum `ALTER`/`DROP` no `public`).
- [ ] Coluna nova `NOT NULL` em tabela com dados tem `DEFAULT` (senão a migração falha em produção) — ou é feita em três passos (§5).
- [ ] Nenhum `DROP TABLE`/`DROP COLUMN` de coisa com dados sem spec que peça e aprovação do usuário.
- [ ] Índices e constraints com nome explícito.
- [ ] Migração de **dados** (copiar do `public` para o schema do módulo) está separada da de **estrutura** e comentada (skill `strangler` §3).

### 2.4. Aplicar e conferir

```bash
npx prisma migrate dev          # aplica no banco descartável e regenera o client
```

```bash
npx prisma migrate status       # deve dizer que o banco está em dia
```

O Prisma não tem "downgrade". Para provar que a migração é segura, aplique-a num banco descartável que **já tenha dados** parecidos com os de produção (fictícios) e confira o resultado. Errou? Apague o banco descartável e gere de novo **antes do commit**. Depois do commit, erro se corrige com **nova migração**.

### 2.5. Testar

- [ ] Teste de integração do repositório (skill `tdd` §2) rodando contra o banco descartável migrado.
- [ ] Migração que copia dados: monte o banco descartável com linhas fictícias no formato antigo, aplique e confira contagem e valores.
- [ ] Ao terminar: `docker rm -f pg-migracao` (o contêiner que **você** criou) e `unset DATABASE_URL DIRECT_URL`.

---

## 3. Legado: saindo do `db push` (fase 0)

> **Concluído na PLAT-10 (2026-12-01):** a base é `prisma/migrations/20261201230000_base_schema_atual/`; as duas migrações antigas foram arquivadas em `prisma/migracoes-arquivadas/` ([ADR-006](../../docs/_arquitetura/adr/ADR-006-MIGRACOES-ANTIGAS-ARQUIVADAS.md)). A marcação em produção segue `docs/migracao-de-base-legado.md` (o usuário executa). Para gerar migração nova do legado, exporte também `SHADOW_DATABASE_URL` (banco vazio descartável).

O plano troca o `db push` do legado por uma **migração de base** (*baseline*): um SQL que descreve o schema `public` como ele está hoje, marcado como "já aplicado" em produção, e daí em diante `prisma migrate deploy`.

1. Escreva (ou retome) a spec da fase 0 que trata disso. É **trilha completa** e mexe em produção: nada sem spec aprovada.
2. Gere o SQL do schema atual num arquivo novo, no banco descartável:
   ```bash
   npx prisma migrate diff --from-empty --to-schema prisma/schema.prisma --script > ../base-legado.sql
   ```
   (Salve fora do repositório ou no scratchpad; o arquivo só entra em `prisma/migrations/` depois de revisado.)
   (Na versão do Prisma instalada, confira o nome exato das flags com `npx prisma migrate diff --help`.)
3. As duas migrações antigas de `prisma/migrations/` estão desatualizadas. **Não apague nem edite**: a decisão de como tratá-las (manter e criar a base depois, ou arquivar) é do usuário, registrada na spec.
4. Aplique a base num banco descartável vazio e compare com o schema (`npx prisma migrate diff --from-migrations ... --to-schema ...` sem diferenças).
5. A marcação em produção (`prisma migrate resolve --applied <nome>`) e a troca do `db:push` por `migrate deploy` no script `deploy` são feitas **pelo usuário**: entregue os comandos e o roteiro, não execute.

### 3.1. Mudar o schema do legado depois da base

Só para bug ou segurança (`@/rules/legacy-server.md`). Mesmo fluxo da §2 (`migrate dev --create-only`, revisar, aplicar no descartável), em `prisma/migrations/`. Nunca `db push` em banco compartilhado.

---

## 4. Regras que não se quebram

1. **Nunca editar nem apagar** uma migração já commitada. Erro nela → **nova migração** corrigindo.
2. **Nunca** `prisma migrate reset`, `db push --force-reset` ou `--accept-data-loss` (`@/AGENT.md` §6.3).
3. **Nunca** apontar o Prisma para produção ou homologação. Aplicar em produção é do deploy ou do usuário.
4. **Sistema novo só nos schemas dele.** O `public` é do legado até o dono do assunto migrar (`@/rules/backend-architecture.md` §4).
5. **Nada de `DROP` de tabela com dados** sem spec, plano de backup e aprovação do usuário. Antes de cada deploy com migração, backup do banco (risco R7).
6. **Uma cadeia por pasta:** confira com `prisma migrate status` que não há migração faltando ou "divergida".

---

## 5. Mudanças arriscadas (tabelas com dados)

| Mudança | Cuidado |
|---------|---------|
| Coluna `NOT NULL` nova | `DEFAULT` obrigatório, ou três passos: adiciona nula → preenche → exige |
| Renomear coluna/tabela | O Prisma gera `DROP` + `ADD` (perde dados): edite o SQL para `ALTER ... RENAME` antes de aplicar |
| Mudar tipo | Teste com dados fictícios; dinheiro de `Float` para centavos precisa de conversão explícita |
| Mover dados do `public` para o schema do módulo | Migração de dados separada, com contagem antes/depois e plano de volta (skill `strangler` §3) |
| Índice `UNIQUE` novo | Antes, conferir se já existem duplicados |
| Apagar coluna | Só depois que nenhum código (nem o legado) usa; avisar o usuário |

Qualquer uma destas → **trilha completa** e pergunta ao usuário antes de implementar.
