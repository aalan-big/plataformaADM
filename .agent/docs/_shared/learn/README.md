# Índice — aprendizados compartilhados (`_shared`)

Leia este índice no início de toda tarefa (skill `doc` §2) e abra só os aprendizados cuja área bate com a tarefa. Regra de manutenção: `@/rules/session-learnings.md` §4.

> Aqui entram só aprendizados que **não** estão no `CLAUDE.md`, no `AGENTS.md`, nas regras, no plano nem no código. Portas, comandos e variáveis de ambiente já estão no `CLAUDE.md`. Armadilhas já descritas nas skills (o `DIRECT_URL` na skill `migration`, o `dotenv` com `override` na skill `verify`, o `setup.ts` dos testes do legado na skill `tdd`) também não se repetem aqui.

| Aprendizado | Área | Quando abrir |
|-------------|------|--------------|
| [O npm 10.9.9 quebra ao instalar o Vitest; instale com o npm 11](./2026-12-01-npm-10-quebra-com-vitest.md) | ambiente, dependências | Antes de rodar `npm install <pacote>` ou mudar uma versão em qualquer `package.json` |
| [Na sessão na nuvem, o PostgreSQL de teste não pode morar no scratchpad](./2026-12-01-postgres-de-teste-fora-do-scratchpad.md) | ambiente do agente, testes | Antes de subir um PostgreSQL local para os testes de integração numa sessão na nuvem |
| [Prisma 7, gerador `prisma-client`: use `importFileExtension = "js"` no `apps/api`](./2026-12-12-prisma-7-gerador-prisma-client.md) | banco, api, ferramentas | Antes de mexer no `apps/api/prisma/schema.prisma`, no `prisma.config.ts` do `apps/api` ou no client gerado |
| [Datas do Prisma lidas pelo `pg`: converta com `AT TIME ZONE 'UTC'`](./2026-12-01-datas-do-prisma-no-pg-sem-fuso.md) | banco, api | Antes de escrever SQL que lê ou grava data numa tabela do legado (`public`) |
| [Teste que sobe vários módulos não pode ficar em `src/plataforma/`](./2026-12-14-teste-que-sobe-modulos-fica-fora-do-src.md) | testes, fronteiras | Antes de criar um teste que importa `BackupModule`, `FiscalModule` ou mais de um módulo |
| [A URL do servidor de teste pode ser IPv6: escape tudo antes de pôr numa regex](./2026-12-15-url-do-servidor-de-teste-pode-ser-ipv6.md) | testes, CI | Antes de montar uma regex com `app.getUrl()` ou outro endereço de máquina num teste |

## Promovidos

Aprendizados que viraram padrão e saíram da pasta. Registre aqui o destino (`AAAA-MM-DD`: tema → onde está agora).

| Tema | Onde está |
|------|-----------|
| _(nenhum)_ | — |
