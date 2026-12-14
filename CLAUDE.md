# CLAUDE.md

Este arquivo orienta o Claude Code (claude.ai/code) ao trabalhar neste repositório.

## Harness do agente (leia primeiro)

Antes de qualquer tarefa, leia **`.agent/AGENT.md`**. Ele é o ponto de entrada do Harness do agente:
trilhas de trabalho (completa e leve), a arquitetura-alvo do **Plano de Refatoração** (`.agent/docs/_arquitetura/`),
regras (`.agent/rules/`), skills (`.agent/skills/`), specs (`.agent/specs/`), docs por módulo (`.agent/docs/`)
e cenários de avaliação (`.agent/evals/`).
Este `CLAUDE.md` continua sendo a fonte dos **comandos, portas, variáveis de ambiente e deploy**.

## Next.js deste projeto

@AGENTS.md

## Visão do projeto

Plataforma web que sustenta o ERP desktop StartBIG das lojas: licenças, cobrança (Stripe e Asaas), fiscal (Focus NFe),
backup (Cloudflare R2) e o painel administrativo. Monorepo com npm workspaces, Node 22, PostgreSQL.

| Pasta | O que é |
|-------|---------|
| `apps/server` | API NestJS 11 **legada** (congelada: só bug e segurança). Porta `PORT`, padrão **3001** |
| `apps/web` | Painel Next.js 16 e páginas públicas. Porta **3000** |
| `apps/api` | Sistema novo (monólito modular), em construção na fase 0. Porta `PORT`, padrão **3002**; processo PM2 `api-nova` |
| `packages/database` | Prisma Client e repositórios do legado |
| `packages/schemas` | Schemas Zod compartilhados entre API e painel |
| `packages/ui` | Sem uso (achado do code review) |
| `prisma/` | `schema.prisma` do legado (schema `public`), migrações (a partir da base de 2026-12-01; as antigas em `migracoes-arquivadas/`) e seed |
| `scripts/` | Scripts de operação e diagnóstico (falam com Stripe, Asaas, R2, Focus ou alteram dados) |
| `docs/` | Contratos com o ERP (`erp-*.md`, `backup-*.md`, `renovacao-*.md`) e guias de operação |

## Comandos de desenvolvimento

Todos na raiz do repositório.

```bash
npm install                 # instala todos os workspaces e roda "prisma generate" (postinstall)
```
```bash
npm run dev                 # painel Next.js na porta 3000 (NÃO sobe a API)
```
```bash
npm run dev:server          # API legada com nodemon, porta 3001
```
```bash
npm run dev:api             # sistema novo: compila e sobe o dist/ na porta 3002 (lê apps/api/.env)
```
```bash
npm test --workspace=apps/server   # testes da API legada (node:test + banco falso, sem PostgreSQL)
```
```bash
npm run test:api            # testes do sistema novo (Vitest: unidade + integração)
                            # a integração precisa de TESTE_DATABASE_URL apontando para um PostgreSQL LOCAL
                            # (ex.: postgresql://postgres@localhost:5432/postgres): cria e apaga um banco teste_api_*
```
```bash
npm run typecheck --workspace=apps/api   # checagem de tipos do sistema novo (strict)
```
```bash
npm run mutacao --workspace=apps/api -- backup   # teste de mutação: quebra regras de propósito e confere que os testes pegam
                                                 # (apps/api/testes/mutacao/README.md); não precisa de banco
```
```bash
npx tsc --noEmit -p apps/server/tsconfig.json   # checagem de tipos do legado (o start NÃO checa)
```
```bash
npm run db:generate         # regenera o Prisma Client
```
```bash
npm run db:migrar           # aplica as migrações do legado (prisma migrate deploy); substitui o db:push em produção
```
```bash
npm run prisma:gerar --workspace=apps/api    # gera o client do Prisma do sistema novo (src/plataforma/banco/gerado/, fora do git)
```
```bash
npm run prisma:migrar --workspace=apps/api   # aplica as migrações do sistema novo (apps/api/prisma/migrations; prisma migrate deploy)
```

Comandos que mexem em banco, build ou produção (`npm run db:push`, `npm run db:seed`, `npm run build`, `npm run deploy`)
seguem a classificação do `.agent/AGENT.md` §6: o agente só roda com confirmação, e o `deploy` nunca.

## Variáveis de ambiente

- **API:** `apps/server/.env` (copie de `apps/server/.env.example`; os comentários de lá explicam cada variável).
  Nunca versione nem leia o `.env` real.
- **Sistema novo:** `apps/api/.env` (copie de `apps/api/.env.example`). Lido pelo próprio Node (`--env-file-if-exists`):
  aqui, ao contrário do legado, a variável exportada no terminal **vence** o arquivo.
- **Painel:** `SERVER_URL` (onde está a API; padrão `http://localhost:3001`), `COOKIE_SECURE` (cookie `secure`),
  `NEXT_PUBLIC_API_URL` (usada pela página de confirmação de e-mail e pelo laboratório `/debug`).

### Armadilhas de ambiente

- **`dotenv.config({ override: true })`** em `apps/server/src/main.ts`: o `apps/server/.env` **vence** as variáveis
  exportadas no terminal. Exportar `DATABASE_URL` não muda o banco da API legada.
- **`prisma.config.ts`** carrega `apps/server/.env` e usa **`DIRECT_URL` antes de `DATABASE_URL`**. Para apontar o
  Prisma para outro banco, exporte as duas.
- **Prisma do sistema novo (`apps/api/prisma.config.ts`)** é outro: lê o `apps/api/.env` (a variável exportada vence),
  usa **só `DATABASE_URL`** e guarda a tabela de controle das migrações no schema **`api_migracoes`** (não na
  `public._prisma_migrations` do legado). Os comandos do Prisma do `apps/api` rodam **dentro de `apps/api/`**
  (ou com `--workspace=apps/api`); rodados na raiz, usam o schema do legado.
- **Laboratório `/debug`:** sem `NEXT_PUBLIC_API_URL`, as páginas de `apps/web/src/app/debug/` chamam
  `https://api.startbig.com.br` (**produção**).
- **`ts-node --transpile-only`:** a API legada sobe mesmo com erro de tipo. Rode o `tsc --noEmit`.
- **Lint do painel quebrado:** `eslint` e `eslint-config-next` não estão no `package.json` de `apps/web` (achado B4).
- **Instalar ou mudar dependências usa o npm 11:** o npm 10.9.9 (o que vem com o Node 22 do ambiente) quebra com
  `Cannot read properties of null (reading 'edgesOut')` ao resolver o Vitest. Use `npx -y npm@11.21.2 install ...`.
  O `npm ci` (CI e VPS) funciona com o npm 10. Detalhes em `.agent/docs/_shared/learn/`.
- **Chave do Asaas começa com `$`:** scripts rodados com `dotenv -e` a transformam em texto vazio (ver `.env.example`).

## Deploy (hoje)

Feito **pelo usuário** na VPS, com `npm run deploy`, que roda o `infra/deploy.sh` (PLAT-11). Ele para no primeiro erro e:

1. `git pull --ff-only`;
2. confere o CI do commit (job `api`, pelo `gh`; sem `gh`, pergunta) e **cancela** se não estiver verde;
3. confere `SERVER_URL=https://api.startbig.com.br` no `apps/web/.env` (o painel passa pelo nginx);
4. `npm ci`;
5. **cancela** se a migração de base ainda não foi marcada em produção (roteiro `docs/migracao-de-base-legado.md`, uma vez só);
6. `npm run db:migrar` (`prisma migrate deploy`; o `db:push` recusa rodar com `NODE_ENV=production`) e, depois,
   `npm run prisma:migrar --workspace=apps/api` (migrações do sistema novo, nos schemas dele);
7. `npm run build` (painel, legado e sistema novo);
8. `pm2 reload infra/pm2.config.js --update-env` e `pm2 save`.

**Primeira vez com o deploy novo:** rode `git pull` e depois `bash infra/deploy.sh` (não `npm run deploy`): o script antigo
já carregado chamaria o `db:push`, que agora recusa produção e pararia o deploy no meio.

| Processo PM2 | O quê | Porta |
|--------------|-------|-------|
| `web` | Painel (`apps/web`) | 3000 |
| `api` | Legado (`apps/server`) | 3001 |
| `api-nova` | Sistema novo (`apps/api`, roda o `dist/` compilado) | 3002 |

O nginx da VPS decide quem responde cada rota com os arquivos de `infra/nginx/` (hoje: `/v2/` no sistema novo, todo o resto no
legado). Virar e voltar uma rota está em `infra/nginx/README.md`; mexer no nginx de produção é decisão do usuário.
Há CI só para o sistema novo (`.github/workflows/api.yml`: tipos, fronteiras, OpenAPI, testes com PostgreSQL, build e `npm audit`
bloqueante desde a PLAT-12); o legado e o painel ainda não têm.

## Idioma

Código, comentários, nomes, mensagens de API e documentação em **português (PT-BR)**. O usuário é programador
iniciante: todo código novo leva comentários explicando o que faz e por quê (`.agent/AGENT.md` §7).
