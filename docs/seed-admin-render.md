# Criar o usuário ADMIN na build do Render

Hoje não existe rota para criar usuário ADMIN, e o login (`POST /auth/login`) só funciona se o usuário já estiver na tabela `usuarios`. O script `prisma/seed-admin.ts` resolve isso: durante a **build** do Render ele cria o admin, **uma vez só**.

> **Seed** é um programinha que coloca dados iniciais no banco. Este põe só o admin (o `prisma/seed.ts` antigo também cria planos e **não** é chamado na build).

## O que ele faz (e o que nunca faz)

- Só roda se `SEED_ADMIN_NA_BUILD=1`. Sem isso, não toca em banco (build local, CI e VPS ficam como sempre).
- Cria `Administrador`, `tipoUsuario: ADMIN`, `ativo: true`, senha em bcrypt (custo 10, o formato que o login confere).
- Se já existe usuário com o e-mail: **não altera nada** (a senha não é sobrescrita) e só escreve "já existe" no log.
- Nunca apaga nada.
- Sem `DATABASE_URL`, ou se o banco não responder, escreve um aviso e **termina sem erro**: a build do Render não quebra por causa do seed.

## Variáveis para configurar no Render

No painel do Render: seu serviço → **Environment** → **Add Environment Variable**.

| Variável | Obrigatória? | O que é |
|----------|--------------|---------|
| `SEED_ADMIN_NA_BUILD` | sim | Coloque `1` para o seed rodar na build. |
| `ADMIN_SENHA` | recomendada | A senha do admin. Defina **só no painel do Render**, nunca no repositório. |
| `ADMIN_EMAIL` | não | E-mail do admin. Sem ela: `admin@plataforma.local`. |
| `DATABASE_URL` | sim (já existe) | O banco. É a mesma que a API já usa. |

## Comando de build do Render

No painel do Render: serviço → **Settings** → **Build Command**. Use:

```bash
npm ci --include=dev && npm run build:render
```

> **Por que `--include=dev`?** O Render roda com `NODE_ENV=production`, e nesse modo o `npm ci` **pula as `devDependencies`**. Mas o build precisa delas: `tailwindcss` e `@tailwindcss/postcss` (o `next build` do painel quebra no `postcss.config.mjs` sem elas), `typescript`, e `tsx`, `dotenv-cli` e `prisma` (migração e seed). O `--include=dev` força a instalação delas. (Alternativa: criar no Render a variável `NPM_CONFIG_PRODUCTION=false`.)

O `build:render` (definido no `package.json` da raiz) faz, nesta ordem:

1. `npm run build` — o mesmo build de sempre (painel, API legada e sistema novo);
2. `npm run db:migrar` — `prisma migrate deploy` do **legado** (schema `public`);
3. `npm run prisma:migrar --workspace=apps/api` — `prisma migrate deploy` do **sistema novo** (schema `fiscal`, tabela `fiscal.nota`);
4. `npm run db:seed-admin` — o seed do admin (as migrações vêm **antes** dele).

O `npm run build` sozinho **não mudou**: o seed só roda por `build:render`, e mesmo assim só com `SEED_ADMIN_NA_BUILD=1`.

### Por que o passo 3 existe

O `db:migrar` (passo 2) só migra o **legado**: ele usa o `prisma.config.ts` da raiz e o `prisma/schema.prisma` do legado. O sistema novo (`apps/api`) tem **outro** Prisma, com outro schema (`fiscal`) e outra pasta de migrações (`apps/api/prisma/migrations/`). Sem o passo 3, o schema `fiscal` nunca era criado no Render e `POST /v2/fiscal/nfe` respondia 500 com `The table fiscal.nota does not exist`.

> **Qual banco o passo 3 usa?** O `apps/api/prisma.config.ts` lê **só** a variável `DATABASE_URL`. Ele tenta carregar um `apps/api/.env`, mas esse arquivo não existe no Render; então vale a `DATABASE_URL` que o Render exporta para o ambiente da build, a **mesma** que a API já usa (o `loadEnvFile` nunca troca uma variável já exportada). A tabela de controle das migrações do sistema novo fica no schema `api_migracoes`, separada da `public._prisma_migrations` do legado: as duas migrações convivem no mesmo banco sem se atrapalhar. Não é preciso criar variável nova.

> A `infra/deploy.sh` (VPS) **não mudou**: ela já roda as migrações do sistema novo sozinha. O passo 3 existe só para o Render.

> Se o seu Build Command já roda as migrações por outro caminho, use `npm ci --include=dev && npm run build && npm run db:seed-admin` (o seed tem que vir **depois** das migrações, senão a tabela `usuarios` pode ainda não existir; nesse caso ele só avisa e segue). Atenção: esse caminho tem de migrar **as duas** bases (legado e sistema novo), senão o fiscal quebra.

## Como achar a senha gerada no log

Se você **não** definiu `ADMIN_SENHA`, o seed gera uma senha aleatória forte e a mostra **uma única vez** num bloco assim, no log da build:

```
==================================================================
  ATENCAO: USUARIO ADMIN CRIADO COM SENHA GERADA AUTOMATICAMENTE
==================================================================
  e-mail: admin@plataforma.local
  senha : (a senha aparece aqui)
  >> TROQUE ESTA SENHA APOS O 1o LOGIN. <<
```

Para achar: Render → seu serviço → **Events** (ou **Logs**) → abra o deploy → procure por `ATENCAO` ou `seed-admin`.

⚠️ **Sem `ADMIN_SENHA` definida, essa é a única vez que a senha aparece.** Só o hash fica no banco; se você perder a senha, não há como recuperar. Se isso acontecer, é preciso apagar o usuário no banco (por você, fora do seed) e rodar de novo, de preferência já com `ADMIN_SENHA`.

## Depois do primeiro login

1. Faça login com o e-mail e a senha.
2. **Troque a senha.** A senha gerada ficou escrita no log da build (que outras pessoas do Render podem ver).
3. Pode tirar `SEED_ADMIN_NA_BUILD` das variáveis (ou deixar: o seed vai só dizer "já existe").

## Observação para a lista de achados: o seed antigo é inseguro

O `prisma/seed.ts` (comando `npm run db:seed`) usa, quando `ADMIN_EMAIL` e `ADMIN_SENHA` não existem, o padrão fixo `admin@admin.com` / `admin123`, e ainda cria planos de exemplo. **Nunca o rode contra produção** sem definir as duas variáveis. O comportamento dele **não foi alterado** (fora do escopo); fica aqui como pendência a tratar.

## Rodar localmente (banco descartável)

Só com um banco local que você possa perder (nunca o de produção):

```bash
SEED_ADMIN_NA_BUILD=1 npm run db:seed-admin
```

O `DATABASE_URL` vem de `apps/server/.env` (copie de `apps/server/.env.example`).

## Testes

```bash
npm test --workspace=apps/server   # inclui test/seed-admin/ (banco falso, sem PostgreSQL)
```
