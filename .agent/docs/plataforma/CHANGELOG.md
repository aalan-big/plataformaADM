# Plataforma — Histórico de alterações

## 2026-12-15 — Migração que acerta a base com a produção e trava de banco no deploy

**Módulos afetados:** plataforma (migrações do legado e deploy)
**Onde:** `prisma/migrations/20261215120000_corrige_base_producao/`, `docs/migracao-de-base-legado.md`, `infra/deploy.sh`

### Corrigido
- A base `20261201230000_base_schema_atual` foi gerada no fork e não batia com a produção: faltavam `emissorNfe`, `emissorNfce` e `uf` em `empresas_fiscal_config` (NotaBig, 2ab9ac0, já em produção por db push de 05/12) e sobravam as colunas da LIC-06 em `clientes` e `clientes_pf` (nunca publicadas). Seguido o roteiro antigo, a produção marcaria a base e nunca criaria as colunas da LIC-06; um banco novo (Render) ficaria sem as da NotaBig.
- Migração nova `20261215120000_corrige_base_producao`, só com `ADD COLUMN IF NOT EXISTS`: serve tanto ao banco novo quanto à produção. A base não foi editada (skill `migration` §4.1).
- Roteiro `docs/migracao-de-base-legado.md` reescrito: diferença esperada no passo 3, aplica a correção antes do deploy, `pg_dump` lendo a URL do `.env`.

### Adicionado
- `infra/deploy.sh`: depois de `npm run db:migrar`, `prisma migrate diff --exit-code` contra o `schema.prisma`; com diferença, cancela antes do build e do restart. Só olha o schema `public`.

### Verificação (resultado real, 2026-12-15, banco descartável `prisma dev`)
- Banco vazio + `migrate deploy` (base + correção): "No difference detected".
- Banco criado com o schema de produção (`fe1b142`): o passo 3 mostra só as colunas da LIC-06; marcar a base + `migrate deploy` aplica a correção; diferença final "No difference detected"; segundo `migrate deploy` sem pendência.
- Trava: schemas `fiscal` e `api_migracoes` presentes não contam como diferença (saída 0); coluna apagada à mão dá saída 2.

## 2026-12-14 — Prisma 7.10.1 e `npm audit` verde de novo

**Módulos afetados:** plataforma (dependências); o legado também usa a CLI do Prisma da raiz
**Onde:** `apps/api/package.json`, `package.json` (raiz), `package-lock.json`

### Alterado
- `prisma`, `@prisma/client` e `@prisma/adapter-pg` do `apps/api`: **7.8.0 → 7.10.1** (versão exata). A CLI da raiz (`^7`) passou a resolver para a mesma 7.10.1. Tira do caminho as versões vulneráveis de `hono`, `@hono/node-server`, `fast-uri`, `mysql2`, `valibot` e `deepmerge-ts`.
- `cross-spawn` (dependência interna da CLI do Prisma): 7.0.6 → 7.1.2, dentro da faixa já aceita.
- **`overrides` novo na raiz: `effect` em 3.22.6.** O `@prisma/config` 7.10.1 fixa o `effect` em 3.20.0 (vulnerável: ReDoS, GHSA-7589-6fvf-x4pw), e nenhuma versão do Prisma 7 corrige isso. A 3.22.6 é a última da linha 3 (sem quebra de compatibilidade). **Tirar o override** quando um Prisma novo trouxer `effect` acima de 3.22.0.

### Motivo
- O passo `npm audit` do CI (bloqueante desde a PLAT-12) passou a falhar em todas as branches (`develop` inclusive) com 11 alertas publicados depois do merge do PR #7: 1 crítico, 7 altos. Todos vinham da CLI do Prisma.

### Verificação (resultado real, 2026-12-14)
- `npm audit --workspace=apps/api --omit=dev --audit-level=high`: **0 vulnerabilidades**. `npm ci` (npm 10) instala sem erro; `prisma validate` ok nos dois schemas; `typecheck`, `fronteiras`, `openapi:conferir` e build do `apps/api` ok; tipos do legado ok; `npm run test:api`: 86 arquivos, 825 testes verdes (a integração roda o `prisma migrate deploy` da 7.10.1 de verdade).

## 2026-12-13 — Guard de admin do `/v2` confere o papel ADMIN (DV-35)

**Módulos afetados:** plataforma (segurança); fiscal e backup (as rotas deles passam a exigir ADMIN)
**Onde:** `apps/api/src/plataforma/seguranca/` (`guarda-de-rotas.ts`, `decorators.ts`), `apps/api/openapi.json`

### Alterado
- `@RotaDoAdmin()` passou a exigir `role === 'ADMIN'` no token do painel (o `role` é o `tipoUsuario` do login do legado). Token válido sem esse papel → **403 `SEM_PERMISSAO`**; sem token ou token inválido continua **401 `NAO_AUTENTICADO`**. A regra é a mesma do `RolesGuard` do legado (ADMIN por padrão). Antes, qualquer token válido do painel passava.
- Rotas afetadas (as 12 que usam `@RotaDoAdmin()`): fiscal `GET /v2/fiscal/eu`, `POST` e `GET /v2/fiscal/certificados`, `POST /v2/fiscal/nfe/conferir`, `POST /v2/fiscal/nfe`, `GET /v2/fiscal/nfe/{ref}`; backup `GET /v2/backups`, `GET /v2/backups/{licencaId}/eventos`, `POST /v2/backups/{licencaId}/downloads`; e as 3 rotas antigas do `legado-erp` (`GET /backups`, `GET /backups/{licencaId}/eventos`, `POST /backups/{licencaId}/url-download`), que respondem 403 no formato antigo (`statusCode`, `path`, `message`, mais o `codigo`). O painel só tem usuários `ADMIN` hoje, então ninguém é barrado na prática; a mudança fecha a porta para um token de outro papel.
- OpenAPI: resposta `403` documentada nas 9 rotas `/v2`.

## 2026-12-12 — Seed só do ADMIN na build do Render

**Módulos afetados:** plataforma (infra)
**Onde:** `prisma/seed-admin.ts`, `prisma/seed-admin-logica.ts`, `package.json`, `apps/server/.env.example`, `apps/server/test/seed-admin/`, `docs/seed-admin-render.md`

### Adicionado
- `npm run db:seed-admin`: cria o usuário ADMIN (idempotente, nunca sobrescreve senha). Só roda com `SEED_ADMIN_NA_BUILD=1`; sem `DATABASE_URL` ou com falha de banco avisa e sai com código 0. Sem `ADMIN_SENHA`, gera senha aleatória e a imprime uma vez no log.
- `npm run build:render` = `build` + `db:migrar` + `db:seed-admin` (o `npm run build` não mudou).
- Testes (12) com banco falso; guia em `docs/seed-admin-render.md`.

### Pendência registrada
- O `prisma/seed.ts` antigo usa o padrão `admin@admin.com` / `admin123` quando faltam as variáveis (inseguro); não foi alterado.

## 2026-12-02 — PLAT-11 nginx, PM2 e deploy com CI verde

**Módulos afetados:** plataforma (infra)
**Onde:** `infra/nginx/`, `infra/pm2.config.js`, `infra/deploy.sh`, `package.json`, `CLAUDE.md`

### Adicionado
- `infra/nginx/` (`upstreams.conf`, `proxy-comum.conf`, `rotas.conf`, README): o nginx decide por rota quem responde; hoje `/v2/` no sistema novo e o resto no legado. Virada e volta ensaiadas num nginx de teste.
- `infra/pm2.config.js` com `api` (3001), `web` (3000) e `api-nova` (3002).
- `infra/deploy.sh`: `git pull --ff-only`, CI verde, `SERVER_URL` conferido, `npm ci`, trava da migração de base, `db:migrar`, build dos três, `pm2 reload`.

### Alterado
- `npm run deploy` passa a ser `bash infra/deploy.sh` (sai o `db push` e o `npm install`); `npm run build` inclui o `apps/api`.

### Removido
- `ecosystem.config.js` da raiz (nomes `startbig-*` não batiam com a VPS).

## 2026-12-01 — PLAT-10 Migração de base do legado e fim do `db push`

**Módulos afetados:** plataforma (legado: `prisma/`)
**Onde:** `prisma/`, `prisma.config.ts`, `package.json`, `scripts/`, `docs/migracao-de-base-legado.md`

### Adicionado
- Migração de base `20261201230000_base_schema_atual` (schema inteiro, 29 tabelas, gerada do vazio).
- `npm run db:migrar` (`prisma migrate deploy`); `db:push` recusa `NODE_ENV=production`.
- `shadowDatabaseUrl` no `prisma.config.ts` (`SHADOW_DATABASE_URL`).
- Roteiro de produção em `docs/migracao-de-base-legado.md` (o usuário executa antes do primeiro deploy com a PLAT-11).

### Alterado
- As duas migrações antigas foram arquivadas em `prisma/migracoes-arquivadas/` (estavam quebradas). ADR-006, decisão do usuário.

## 2026-12-01 — PLAT-09 Aviso de versão mínima no legado

**Módulos afetados:** plataforma
**Onde:** apps/server (legado), `docs/erp-portas-de-entrada.md`

### Adicionado
- Middleware `versaoMinima` nas rotas `/erp/*` e `/licenca/*`: com `ERP_VERSAO_MINIMA` definida e `X-ERP-Versao` menor, responde `426 ERP_DESATUALIZADO` no formato do legado. Desligado sem a variável; o ERP sem o cabeçalho passa sempre.
- Contrato com o ERP documenta o cabeçalho `X-ERP-Versao` e o 426.

## 2026-12-01 — PLAT-08 Legado registra cada chamada

**Módulos afetados:** plataforma
**Onde:** apps/server (legado), `infra/relatorios/`

### Adicionado
- Middleware `registroDeChamadas` no legado: uma linha JSON por resposta (método, rota-padrão, status, duração, `X-ERP-Versao`), sem corpo, query, token ou cookie. Nenhuma resposta muda.
- `infra/relatorios/chamadas-por-rota.mjs`: total, 5xx, p50 e p95 por rota, e chamadas por versão do ERP.

### Decisões
- Recomendada a rotação de logs do PM2 antes do deploy (revisão 1 da spec).

## 2026-12-01 — PLAT-06 Regras de fronteira e CI

**Módulos afetados:** plataforma
**Onde:** apps/api, `.github/workflows/api.yml`, `CLAUDE.md`, `AGENT.md`

### Adicionado
- `.dependency-cruiser.cjs` com as 8 regras de fronteira, `no-circular` e `not-to-unresolvable`; script `fronteiras`.
- Miniprojeto `testes/fronteiras/` com um import proibido por regra e o teste que prova cada uma.
- CI `api`: tipos, fronteiras, OpenAPI em dia, testes com PostgreSQL, build e `npm audit` (aviso).
- Spec nova **PLAT-12** (atualização de segurança das dependências, legado e novo juntos).

### Decisões
- `npm audit` como aviso até a PLAT-12, decisão do usuário; `dependency-cruiser` 18.7.1 para não mudar o `semver` do legado (revisão 1 da spec).

## 2026-12-01 — PLAT-07 Ferramenta de gravação de contratos

**Módulos afetados:** plataforma (apoio aos testes do `legado-erp`)
**Onde:** `apps/api/testes/contrato/`

### Adicionado
- Formato das gravações (requisição → resposta), coringas para campos variáveis e `compararComGravacao()` com o caminho de cada diferença.
- `subirLegadoEmMemoria()` com o filtro de erro e o `AuthGuard` reais do legado; `GuardDoErpDeTeste` no lugar do guard da licença.
- `verificarCenario()`: grava com `GRAVAR_CONTRATOS=1` ou confere; script `contrato:gravar`.

### Decisões
- Legado carregado por `importarDoLegado()` para o `strict` do `apps/api` não entrar nele (revisão 1 da spec).

## 2026-12-01 — PLAT-05 Agendador de tarefas (pg-boss)

**Módulos afetados:** plataforma
**Onde:** apps/api

### Adicionado
- `plataforma/agendador`: porta `Agendador` (`registrar`, `remover`) e `AgendadorPgBoss`. Cada disparo roda uma vez mesmo com dois processos; falha vai para o log e não é repetida; fuso de São Paulo; schema `pgboss`.

### Corrigido
- PLAT-02: erro de conexão do `pg` sem quem escute derrubava o processo. Agora o pool registra no log e a transação descarta a conexão que caiu.

### Decisões
- `pg-boss` 12.18.2 (decisão do usuário), para não mudar o driver de banco do legado; limite por tarefa de 1 hora (revisão 1 da spec).

## 2026-12-01 — PLAT-04 Segurança por rota, versão do ERP, limite e saúde

**Módulos afetados:** plataforma
**Onde:** apps/api

### Adicionado
- `@RotaDoAdmin()`, `@RotaDoErp()`, `@RotaDoErpLegada()` e `@RotaPublica()`; guard global que nega rota sem declaração, e o boot falha listando as rotas sem carimbo.
- Tokens: admin HS256 e ERP RS256 com algoritmo fixo (recusa o ataque de troca de algoritmo); mensagens de 401 iguais às do legado.
- `X-ERP-Versao`: `400 ERP_VERSAO_AUSENTE` no `/v2/erp/*`, `426 ERP_DESATUALIZADO` abaixo de `ERP_VERSAO_MINIMA`.
- Limite de 100 requisições por minuto (por rota e por IP), `trust proxy` só para o próprio servidor, Helmet e CORS.
- `GET /v2/saude` (pública), com `503 BANCO_INDISPONIVEL` quando o banco cai.

### Decisões
- Throttler na versão do legado; limite por rota e por IP, como o legado (revisão 1 da spec).

## 2026-12-01 — PLAT-03 HTTP: validação, envelope, erros, formato legado e OpenAPI

**Módulos afetados:** plataforma
**Onde:** apps/api, regras `api-contract` e `backend-architecture`

### Adicionado
- Pipe global do nestjs-zod: corpo inválido vira `422 ENTRADA_INVALIDA` com `detalhes: [{ campo, mensagem }]` em PT-BR (sem mudar o idioma do Zod no projeto).
- Envelope `{ data }` e filtro de erros `{ erro: { codigo, mensagem, detalhes } }`; tabela tipo → status em `status-por-tipo.ts`.
- `@FormatoLegado()` e `ErroNoFormatoLegado` para o `legado-erp` responder como o legado.
- `npm run openapi` e `openapi:conferir`; `apps/api/openapi.json` (só rotas `/v2`).

### Decisões
- `@RespostaV2` no lugar de `@ZodResponse` para documentar a resposta já embrulhada (revisão 1 da spec).

## 2026-12-01 — PLAT-02 Banco, unidade de trabalho e erro de negócio

**Módulos afetados:** plataforma
**Onde:** apps/api, `CLAUDE.md`

### Adicionado
- `plataforma/banco`: pool `pg`, `BancoDeDados.consultar()` com SQL parametrizado e a porta `UnidadeDeTrabalho` (transação implícita para os repositórios, explícita no caso de uso).
- `plataforma/erros/erro-de-negocio.ts`: `ErroDeNegocio` com `codigo`, `mensagem`, `tipo` e `detalhes`, sem nenhum import.
- Banco descartável dos testes de integração (`TESTE_DATABASE_URL`, só host local), com o schema do legado aplicado por `prisma db push` só nele.

### Decisões
- `pg` fixado na versão do legado (8.20.0); unidade de trabalho em três arquivos para evitar import circular (revisão 1 da spec).

## 2026-12-01 — PLAT-01 Esqueleto do `apps/api`, configuração e logs

**Módulos afetados:** plataforma
**Onde:** apps/api (novo), `package.json` e `package-lock.json` da raiz, `CLAUDE.md`

### Adicionado
- Workspace `apps/api` (`@startbig/api`): TypeScript `strict`, build para `dist/`, porta 3002.
- `plataforma/config`: configuração validada com Zod no boot; sem `DATABASE_URL`, `JWT_SECRET` ou `LICENCA_PUBLIC_KEY` a API não sobe.
- `plataforma/logs`: pino em JSON e uma linha `tipo: "chamada"` por requisição (rota-padrão, status, duração, licença, versão do ERP).
- Vitest com os projetos `unidade` e `integracao`; scripts `dev:api` e `test:api` na raiz.

### Decisões
- `@types/express` acrescentado (aprovado pelo usuário); `supertest` trocado pelo `fetch` do Node e `@swc/core` fixado na versão do legado, para não mudar versões que o legado usa (revisão 1 da spec).
- Dependências instaladas com o npm 11 (o npm 10.9.9 quebra com o Vitest).

## 2026-12-01 — Planejamento da série

**Módulos afetados:** plataforma
**Onde:** `.agent/` (só documentação)

### Adicionado
- Acordo de decisões (`ACORDO.md`), 11 specs no backlog, índice e roteiro de implementação.
