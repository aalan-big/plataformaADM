# Plataforma — Histórico de alterações

## 2026-12-09 — PLAT-12 Atualização de segurança das dependências

**Módulos afetados:** plataforma (legado e sistema novo)
**Onde:** `apps/api/package.json`, `apps/server/package.json`, `packages/schemas/package.json`, `package-lock.json`, `.github/workflows/api.yml`, `apps/api/src/plataforma/http/traduzir-erros-do-zod.ts`

### Alterado
- Nest 11.1.19 → **11.2.12** e Zod 4.4.3 → **4.6.7**, com versão fixa nos dois lados (o legado e o `packages/schemas` tinham `"*"`, achado S7).
- Pacotes indiretos corrigidos: `proxy-addr` 2.0.8, `body-parser` 2.4.0, `qs` 6.17.1, `multer` 2.5.0. `npm audit` de produção do `apps/api`: **0 vulnerabilidades**.
- O `npm audit` do CI passou a **bloquear** (sai o `continue-on-error`).
- Tradutor de erros do `/v2` usa `z.locales.ptBR()`: no Zod 4.6 o `pt` virou português de Portugal.
- `openapi.json` regerado (o `datetime()` do Zod 4.6 exige segundos).

### Verificado
- 50 gravações de contrato do backup iguais (legado e adaptador); legado 309 testes e `tsc` sem erro; sistema novo 307 testes.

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
