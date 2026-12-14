# Acordo — `plataforma` (fase 0 · Fundação)

> Escrito na skill `spec` §2.2. Decisões numeradas (`D-NN`) para as specs e os testes citarem.

> **Revisão 1 (2026-12-01) — D-22, decisão do usuário na PLAT-06:** o `npm audit` do CI roda como **aviso** (não bloqueia) até a PLAT-12, porque as 6 vulnerabilidades encontradas estão em pacotes que o legado também usa, e a correção do `multer` (Nest 11.2.12) só passa na regra das duas semanas em 2026-12-09. O audit verde é obrigatório antes da virada do backup.

> **Revisão 2 (2026-12-01) — D-26, decisão do usuário na PLAT-10:** as duas migrações antigas estavam quebradas (a segunda altera `clientes`, que nenhuma migração cria), então a base "por cima delas" não funciona. Elas foram **arquivadas** em `prisma/migracoes-arquivadas/` e o histórico recomeça numa base única ([ADR-006](../_arquitetura/adr/ADR-006-MIGRACOES-ANTIGAS-ARQUIVADAS.md)).

**Status:** Aprovado em 2026-12-01 — o usuário aceitou **todas as recomendações em bloco** e pediu as specs de uma vez, com revisão dele no fim. A [ADR-004](../_arquitetura/adr/ADR-004-CONTRATOS-DO-PORTAO-A-POR-MODULO.md) foi aceita pelo usuário em 2026-12-01.

## 1. Contexto

### 1.1. Material lido

- Plano de Refatoração e [`_arquitetura/README.md`](../_arquitetura/README.md) §3.1 (pré-requisitos), §4 e §5 (stack); [ADR-003](../_arquitetura/adr/ADR-003-STACK.md).
- Regras [`backend-architecture`](../../rules/backend-architecture.md) §8 e [`api-contract`](../../rules/api-contract.md) §11 (decisões pendentes da fase 0); skills `tdd` §2, `migration` §3, `verify` §1.
- [Acordo do backup](../backup/ACORDO.md), que depende desta série (D-02 de lá) e encaminhou para cá o ponto P-04.
- Código do legado: `apps/server/src/main.ts`, `core/config/secrets.ts`, `core/guards/`, `core/filters/http-exception.filter.ts`, `app.module.ts`; `apps/web/src/lib/server.ts`; `ecosystem.config.js`; `package.json` (script `deploy`); `prisma.config.ts`.
- Teste descartável no scratchpad (2026-12-01) com as versões que a série fixa: pg-boss, nestjs-zod, @nestjs/swagger, Zod e Prisma.

### 1.2. Fatos do sistema que moldaram as decisões

| # | Fato | Onde |
|---|------|------|
| F1 | O legado sobe com `dotenv.config({ override: true })`: o `.env` vence o ambiente | `apps/server/src/main.ts` |
| F2 | Em produção o legado exige `JWT_SECRET`, `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`; sem as chaves RSA ele **gera um par e imprime no log** (achado S3) | `apps/server/src/core/config/secrets.ts`; `features/dispositivos/dispositivo.service.ts:132` |
| F3 | Guards globais do legado: Throttler (100 por minuto), `AuthGuard` (HS256 com `JWT_SECRET`, `@Public()` libera) e `RolesGuard`. O token do ERP é RS256, verificado com `LICENCA_PUBLIC_KEY` | `apps/server/src/app.module.ts:74`; `core/guards/auth.guard.ts`; `core/guards/erp-licenca.guard.ts` |
| F4 | Formato de erro do legado: `{ statusCode, path, message, codigo?, detalhes? }` | `apps/server/src/core/filters/http-exception.filter.ts` |
| F5 | Helmet e CORS restrito por `CORS_ORIGINS` em produção; porta `PORT`, padrão 3001; sem `trust proxy` (achado S6) | `apps/server/src/main.ts` |
| F6 | O painel chama a API pelo servidor do Next, em `SERVER_URL` (padrão `http://localhost:3001`) | `apps/web/src/lib/server.ts:4` |
| F7 | O script `deploy` faz `git pull` + `npm install` + `db push` + build + `pm2 restart api web`; o `ecosystem.config.js` declara outros nomes (`startbig-server`, `startbig-web`) | `package.json`; `ecosystem.config.js` |
| F8 | `prisma/migrations/` tem 2 migrações antigas e desatualizadas; produção é atualizada por `db push` | `prisma/migrations/` |
| F9 | No Prisma 7.8, `migrate diff --from-migrations` exige `datasource.shadowDatabaseUrl` no `prisma.config.ts` | Teste descartável, 2026-12-01 |
| F10 | O pg-boss 12 é só ESM, mas carrega em código CommonJS compilado (`module: nodenext`) no Node 22.23 (`require` de ESM) | Teste descartável, 2026-12-01 |
| F11 | O `ZodValidationPipe` do nestjs-zod responde **400** `{ statusCode, message, errors }`, com mensagens em inglês; o OpenAPI sai certo com `createZodDto` + `cleanupOpenApiDoc` | Teste descartável, 2026-12-01 |
| F12 | `z.locales.pt().localeError(issue)` traduz um erro já pronto do Zod, sem mudar a configuração global | Teste descartável, 2026-12-01 |
| F13 | O legado lê `process.env` em 47 pontos; o sistema novo, nesta fase, só precisa de `DATABASE_URL`, `JWT_SECRET`, `LICENCA_PUBLIC_KEY`, `CORS_ORIGINS` e das variáveis `BACKUP_S3_*` | `grep process.env apps/server/src` |

## 2. Decisões

### A. Escopo, estrutura e execução

| ID | Decisão | Motivo | Alternativa descartada |
|----|---------|--------|------------------------|
| D-01 | A série cobre a **fase 0 inteira** em dois blocos. **Bloco 1** (PLAT-01 a PLAT-07): esqueleto do `apps/api`; libera as specs do backup. **Bloco 2** (PLAT-08 a PLAT-11): itens do Portão A e a infraestrutura de produção; libera a virada | Um acordo só e uma ordem clara; o Portão A é exigido pela virada do backup | Série só com o esqueleto |
| D-02 | `apps/api` é CommonJS compilado por `tsc` (`module: nodenext`), `strict: true`, Node `>=22.12` (F10). Produção roda `node dist/main.js`; desenvolvimento compila e roda o mesmo `dist/` | ADR-003 (compilado, strict); sem `ts-node` nem `--transpile-only` | ESM puro (exige extensão `.js` em todo import relativo, confuso para quem começa) |
| D-03 | Porta **3002** (desenvolvimento e VPS) e processo PM2 **`api-nova`** | 3000 é do painel e 3001 do legado | — |
| D-04 | Só `plataforma/config/` lê `process.env`, valida com Zod no boot e exporta um objeto tipado. Obrigatórias **sempre** (sem valor de reserva): `DATABASE_URL`, `JWT_SECRET`, `LICENCA_PUBLIC_KEY`. Opcionais: `PORT` (3002), `NODE_ENV`, `CORS_ORIGINS`, `LOG_NIVEL` (`info`), `ERP_VERSAO_MINIMA`, `BACKUP_S3_*`, `BACKUP_TAREFAS_ATIVAS` (`false`), `BACKUP_LIMITE_DIARIO`. O `.env` fica em `apps/api/.env` e é lido por `node --env-file-if-exists`; o ambiente vence o arquivo (o contrário do F1) | Achado S3 (segredo nunca gerado nem impresso); os nomes iguais aos do legado deixam reaproveitar os valores. O `apps/api` **não lê** `LICENCA_PRIVATE_KEY` nesta fase: só verifica tokens | Valor de reserva em desenvolvimento, como o legado |
| D-05 | Logs com **pino** em JSON. Toda requisição gera uma linha com `requisicaoId` (do cabeçalho `X-Request-Id` ou gerado), `metodo`, `rota` (o padrão, ex.: `/v2/backups/:licencaId/eventos`), `status`, `duracaoMs`, `licencaId` e `erpVersao` quando houver. Cabeçalhos `authorization` e `cookie` e o corpo das requisições **nunca** entram no log | Plano §8 (operação); regra `backend-architecture` §6 | Log de corpo para depuração |

### B. Banco e erros

| ID | Decisão | Motivo | Alternativa descartada |
|----|---------|--------|------------------------|
| D-06 | `plataforma/banco/` tem **um** pool `pg` (`DATABASE_URL`), a classe `BancoDeDados` (`consultar(sql, parametros)`) e a porta `UnidadeDeTrabalho` (`executar(fn)`), que abre uma transação e faz as consultas feitas dentro de `fn` usarem a mesma conexão (`AsyncLocalStorage`). O Prisma (com `@prisma/adapter-pg` sobre o mesmo pool) entra quando o primeiro módulo tiver schema próprio (backup SPEC-09) | Fecha a decisão pendente da regra `backend-architecture` §8; o backup lê e grava tabelas do `public` com SQL ([acordo do backup](../backup/ACORDO.md) D-04) | Decorator `@Transacional` (esconde onde a transação começa, mais difícil de entender) |
| D-07 | `ErroDeNegocio` mora em `plataforma/erros/erro-de-negocio.ts`, um arquivo **sem nenhum import**. Ele leva `codigo`, `mensagem`, `tipo` e `detalhes`. É o **único** arquivo de fora que o `dominio/` pode importar, e o dependency-cruiser trava isso | Fecha a pendência "classe base dos erros" sem repetir a classe em cada módulo | Uma classe de erro por módulo |
| D-08 | Os tipos de erro e o status HTTP correspondente: `REQUISICAO_INVALIDA` 400, `NAO_AUTENTICADO` 401, `PROIBIDO` 403, `NAO_ENCONTRADO` 404, `CONFLITO` 409, `ENTRADA_INVALIDA` 422, `ERP_DESATUALIZADO` 426, `LIMITE_EXCEDIDO` 429, `INDISPONIVEL` 503. A tabela fica só no filtro de `plataforma/http` | Fecha a pendência "tabela codigo → status"; o domínio diz **o que** aconteceu, a plataforma diz o status | Status HTTP dentro do domínio |

### C. HTTP e contrato

| ID | Decisão | Motivo | Alternativa descartada |
|----|---------|--------|------------------------|
| D-09 | Pipe global do nestjs-zod. O erro de validação vira **`422 ENTRADA_INVALIDA`**, com `detalhes: [{ campo, mensagem }]` e mensagens em PT-BR: as mensagens padrão do Zod são traduzidas erro a erro com `z.locales.pt()` (F12); a mensagem escrita no schema é mantida. **Não** se usa `z.config()` global | Regra `api-contract` §5 (422) e F11. Uma configuração global traduziria também as mensagens das rotas antigas, que o `legado-erp` valida com os schemas do legado e precisam continuar em inglês | `z.config(z.locales.pt())` no boot |
| D-10 | Sucesso embrulhado em `{ data }` por um interceptor; erro em `{ erro: { codigo, mensagem, detalhes } }` por um filtro global. Erro não previsto: `500 ERRO_INTERNO` com mensagem genérica e detalhe só no log. Rota inexistente: `404 ROTA_NAO_ENCONTRADA` | Regra `api-contract` §4 e §5 | — |
| D-11 | Decorator **`@FormatoLegado()`** (classe ou método): desliga o envelope e faz o filtro responder no formato F4 (`{ statusCode, path, message, codigo?, detalhes? }`). Só o `legado-erp` usa | O adaptador precisa responder igual ao legado (regra `strangler-migration` §6) sem duplicar o filtro | Filtro próprio dentro do `legado-erp` |
| D-12 | OpenAPI gerado com nestjs-zod + `@nestjs/swagger` por `npm run openapi --workspace=apps/api`, gravado em `apps/api/openapi.json` (commitado). Só as rotas `/v2` entram. O CI falha se o arquivo estiver desatualizado. **`packages/contratos` fica para a primeira spec do painel que consumir o `/v2`** | Ninguém consome os tipos ainda (backup D-23); a regra `api-contract` §7.3 ganha uma nota de revisão apontando para cá | Criar `packages/contratos` vazio já |

### D. Segurança

| ID | Decisão | Motivo | Alternativa descartada |
|----|---------|--------|------------------------|
| D-13 | Segurança **declarada no método** com um de quatro decorators: `@RotaDoAdmin()`, `@RotaDoErp()`, `@RotaDoErpLegada()`, `@RotaPublica()`. O guard global **nega** o que não tem declaração (`403 ROTA_SEM_SEGURANCA`) e o boot **falha** se algum método de controller não tiver uma, listando as rotas | Lição do achado B1 (segurança errada que ninguém percebeu); fecha a pendência "nome dos decorators" | `@Public()` como no legado (o padrão permissivo esconde erros) |
| D-14 | `@RotaDoAdmin()`: JWT HS256 com `JWT_SECRET`, o mesmo token do cookie do painel. `@RotaDoErp()` e `@RotaDoErpLegada()`: JWT RS256 com `LICENCA_PUBLIC_KEY`; o pedido ganha `erp = { licencaId, hwid }`. A revogação de máquina **não** é do guard nesta fase: cada módulo confere pela porta dele (backup D-07) | `plataforma/` não lê tabela de módulo; na fase 5 o guard passa a consultar `licenca.obterDireitos` (achado S2) | Guard lendo `licencas_hwids_revogados` |
| D-15 | `X-ERP-Versao` em `/v2/erp/*` (`@RotaDoErp()`): sem o cabeçalho → **`400 ERP_VERSAO_AUSENTE`**; abaixo de `ERP_VERSAO_MINIMA` → **`426 ERP_DESATUALIZADO`**, mensagem "Atualize o StartBIG para continuar.". Formato `MAIOR.MENOR.CORRECAO` (ex.: `2.14.0`); sem `ERP_VERSAO_MINIMA`, não há mínimo. `@RotaDoErpLegada()` aceita sem o cabeçalho e aplica a versão mínima só quando ele vem, no formato F4 (igual à PLAT-09 no legado) | Fecha a pendência da regra `api-contract` §6 e §11; 426 (*Upgrade Required*) diz exatamente "atualize" | 400 para os dois casos |
| D-16 | Limite global de 100 requisições por minuto por IP (`@nestjs/throttler`, igual ao legado F3), com `trust proxy` só para o próprio servidor (`loopback`), para o IP vir do `X-Forwarded-For` do nginx (achado S6). Erro: `429 LIMITE_EXCEDIDO` no `/v2`; formato F4 nas rotas antigas | Mesmo comportamento do legado, corrigindo o IP atrás de proxy | Sem limite no sistema novo |
| D-17 | Helmet e CORS iguais ao legado (F5): em produção só as origens de `CORS_ORIGINS` | Sem mudança de comportamento para o navegador | — |

### E. Agendador

| ID | Decisão | Motivo | Alternativa descartada |
|----|---------|--------|------------------------|
| D-18 | `plataforma/agendador/` envolve o **pg-boss 12** (schema `pgboss` no mesmo banco) com `Agendador.registrar({ nome, cron, executar })`, fuso `America/Sao_Paulo`. O pg-boss liga no boot e para no desligamento. Cada disparo roda **uma vez** mesmo com dois processos; tarefa que falha é registrada no log e **não** é repetida automaticamente | Plano §8 (execução única); o `@Cron` do legado também não repete | `@nestjs/schedule` (roda em cada processo) |
| D-19 | Eventos e outbox **ficam fora** desta série: nenhum módulo da fase 1 publica evento (backup D-20). Entram na série da fase 2 (`comunicacao`) | YAGNI | Barramento pronto e sem uso |

### F. Testes, fronteiras e CI

| ID | Decisão | Motivo | Alternativa descartada |
|----|---------|--------|------------------------|
| D-20 | Vitest 5 com `unplugin-swc` (metadados dos decorators do Nest), dois projetos: **`unidade`** (sem banco) e **`integracao`** (PostgreSQL real). A integração usa `TESTE_DATABASE_URL`: cria um banco descartável por execução, aplica o schema do legado (`prisma db push` **só** nesse banco) e apaga o banco no fim | Skill `tdd` §2; o backup lê tabelas do `public` e precisa delas no teste | Banco falso em memória para a infra |
| D-21 | `.dependency-cruiser.cjs` com as regras: (1) módulo só importa `index.ts` de outro módulo, de camada acima; (2) mesma camada não se importa; (3) `plataforma/` não importa `modulos/`; (4) `dominio/` só importa o próprio domínio e `plataforma/erros/erro-de-negocio.ts`; (5) `aplicacao/` não importa `infra/` nem `http/`; (6) nada importa `modulos/legado-erp/`; (7) ninguém importa `apps/server` nem `@startbig/database`; (8) só o `legado-erp` importa `@startbig/schemas` | Regra `backend-architecture` §2.6; a (8) deixa o adaptador validar com os schemas do legado (mesmas mensagens) | — |
| D-22 | CI em `.github/workflows/api.yml`, a cada push e PR que toque `apps/api`, `packages/`, `prisma/` ou `.github/`: `npm ci` → `prisma generate` → tipos → fronteiras → OpenAPI atualizado → testes (serviço `postgres:16`) → build → `npm audit --workspace=apps/api --omit=dev --audit-level=high`. O legado **não** entra no CI nesta série | Plano §8; o legado tem 19 vulnerabilidades conhecidas (S7) que deixariam o CI sempre vermelho | CI único para tudo |
| D-23 | Ferramenta de **gravação de contratos** em `apps/api/testes/contrato/` (fora de `src/`): sobe controllers do legado em memória com armazenamento falso, grava pares requisição → resposta em JSON com **coringas** para campos variáveis (`<uuid>`, `<data-iso>`, `<url-assinada>`) e compara uma resposta com a gravação. Cada série de módulo escreve os próprios cenários | Skill `strangler` §2; backup D-17 | Ferramenta dentro do `legado-erp` (a plataforma não cria arquivo em módulo) |

### G. Portão A e produção (bloco 2)

| ID | Decisão | Motivo | Alternativa descartada |
|----|---------|--------|------------------------|
| D-24 | O legado registra **toda chamada** numa linha JSON (`tipo: "chamada"`, método, rota-padrão, status, `duracaoMs`, `erpVersao` ou `null`), por um middleware no `main.ts` do legado. Um script em `infra/relatorios/` lê o log e mostra chamadas por rota e versão, e o p95 por rota | Portão A item 1, indicador "chamadas às rotas antigas" e medição do risco R8, numa mudança só | Gravar chamadas numa tabela (mais escrita no banco compartilhado) |
| D-25 | Aviso de versão mínima no legado: com `ERP_VERSAO_MINIMA` definida e `X-ERP-Versao` presente e menor, as rotas `/erp/*` e `/licenca/*` respondem `426` no formato F4 com `codigo: ERP_DESATUALIZADO`. Sem o cabeçalho, nada muda | Portão A item 3; o ERP antigo (que não manda o cabeçalho) não é afetado | Recusar quem não manda o cabeçalho (quebraria todas as lojas) |
| D-26 | Migração de base do legado: as duas migrações antigas ficam **intactas**; uma migração nova, **por cima delas**, leva o banco ao `schema.prisma` atual. Em produção o usuário marca as três como aplicadas (`prisma migrate resolve --applied`) e o `deploy` troca `db push` por `prisma migrate deploy`. O `prisma.config.ts` ganha `shadowDatabaseUrl` lido de `SHADOW_DATABASE_URL` (F9) | Skill `migration` §3 e §4.1 (nunca editar migração commitada) | Arquivar as migrações antigas |
| D-27 | `infra/nginx/rotas.conf`: arquivo para incluir no `server` do nginx, com os upstreams `legado` (127.0.0.1:3001) e `api_nova` (127.0.0.1:3002), um bloco `location` por assunto e **tudo apontando para o legado**. `infra/nginx/README.md` explica como incluir, testar (`nginx -t`) e recarregar | Plano §4.1; a virada vira uma troca de upstream por bloco | — |
| D-28 | `infra/pm2.config.js` com os processos **`api`** (legado, 3001), **`web`** (3000) e **`api-nova`** (3002), os nomes que a VPS usa (F7). O `ecosystem.config.js` da raiz é removido | Uma fonte só; os nomes do `ecosystem.config.js` não batem com a VPS | Manter os dois arquivos |
| D-29 | O script `deploy` passa a: conferir que o commit tem CI verde (`gh api`), `npm ci`, `prisma migrate deploy`, build do painel, do legado e do `apps/api`, e `pm2 reload infra/pm2.config.js`. Quem roda continua sendo o usuário | Plano §8 ("nada vai para a VPS com o CI vermelho") | Deploy automático pelo CI |

## 3. Consequências

- **Bloco 1** não muda nada em produção: o `apps/api` existe no repositório, testado no CI, sem receber tráfego.
- **Bloco 2** muda o legado em três pontos permitidos pela regra `legacy-server` §1 (pré-requisitos da fase 0): uma linha de log por chamada, o aviso de versão mínima (desligado até alguém definir `ERP_VERSAO_MINIMA`) e o deploy com migrações.
- **VPS:** ganha o processo `api-nova`, o `rotas.conf` no nginx e a troca do `db push` por `migrate deploy`. Tudo aplicado pelo usuário.
- **ERP desktop:** precisa passar a mandar `X-ERP-Versao` (fora deste repositório; item P-03).
- **Regras do Harness:** `backend-architecture` §8 e `api-contract` §11 têm as pendências fechadas aqui; `api-contract` §7.3 ganha uma nota sobre `packages/contratos` (D-12). As notas são aplicadas junto com as specs.

## 4. Rotas e códigos de erro da plataforma

| Código | Status | Quando |
|--------|--------|--------|
| `ENTRADA_INVALIDA` | 422 | Corpo, parâmetro ou consulta fora do schema Zod (`/v2`) |
| `NAO_AUTENTICADO` | 401 | Sem token, token inválido ou expirado |
| `ROTA_SEM_SEGURANCA` | 403 | Rota sem decorator de segurança (não deve acontecer: o boot falha antes) |
| `ERP_VERSAO_AUSENTE` | 400 | `/v2/erp/*` sem `X-ERP-Versao` |
| `ERP_DESATUALIZADO` | 426 | Versão abaixo de `ERP_VERSAO_MINIMA` |
| `LIMITE_EXCEDIDO` | 429 | Mais de 100 requisições por minuto do mesmo IP |
| `ROTA_NAO_ENCONTRADA` | 404 | Rota inexistente |
| `ERRO_INTERNO` | 500 | Erro não previsto |

A plataforma tem uma rota própria: `GET /v2/saude` (`@RotaPublica()`), que responde `{ data: { status: "ok", banco: "ok" } }` e serve para o nginx e o PM2 saberem se o processo está de pé.

## 5. Mapeamento das specs

| Ordem | Arquivo | Bloco | Lugar | Conteúdo | Depende de |
|-------|---------|-------|-------|----------|------------|
| 1 | `SPEC-01-ESQUELETO-PLATAFORMA.md` | 1 | Sistema novo | `package.json`, `tsconfig`, `main.ts`, config, logs, Vitest, `/v2/saude` | — |
| 2 | `SPEC-02-BANCO-E-ERROS-PLATAFORMA.md` | 1 | Sistema novo | Pool `pg`, `BancoDeDados`, `UnidadeDeTrabalho`, `ErroDeNegocio`, banco descartável dos testes | 01 |
| 3 | `SPEC-03-HTTP-PLATAFORMA.md` | 1 | Sistema novo | Pipe Zod (422), envelope, filtro de erro, `@FormatoLegado()`, OpenAPI | 02 |
| 4 | `SPEC-04-SEGURANCA-PLATAFORMA.md` | 1 | Sistema novo | Quatro decorators, guard que nega por padrão, verificação no boot, `X-ERP-Versao`, limite, Helmet, CORS | 03 |
| 5 | `SPEC-05-AGENDADOR-PLATAFORMA.md` | 1 | Sistema novo | pg-boss e `Agendador` | 02 |
| 6 | `SPEC-06-FRONTEIRAS-E-CI-PLATAFORMA.md` | 1 | Sistema novo + CI | dependency-cruiser e workflow do GitHub | 01 a 05 |
| 7 | `SPEC-07-GRAVADOR-DE-CONTRATOS-PLATAFORMA.md` | 1 | Sistema novo (testes) | Ferramenta de gravação e comparação com coringas | 02 |
| 8 | `SPEC-08-REGISTRO-DE-CHAMADAS-LEGADO-PLATAFORMA.md` | 2 | Legado + infra | Linha JSON por chamada e o relatório por rota e versão | — |
| 9 | `SPEC-09-VERSAO-MINIMA-LEGADO-PLATAFORMA.md` | 2 | Legado | `426 ERP_DESATUALIZADO` com `ERP_VERSAO_MINIMA` | 08 |
| 10 | `SPEC-10-MIGRACAO-DE-BASE-LEGADO-PLATAFORMA.md` | 2 | Legado (Prisma) | Migração de base, `shadowDatabaseUrl`, roteiro de produção | — |
| 11 | `SPEC-11-INFRA-PRODUCAO-PLATAFORMA.md` | 2 | Infra | `rotas.conf`, `pm2.config.js`, novo `deploy` | 06, 10 |

## 6. Pontos pendentes

- **P-01** Qual proxy fica na frente da API na VPS hoje (nginx, Caddy, Cloudflare)? A PLAT-11 escreve o `rotas.conf` para nginx; se for outro, a spec ganha uma revisão antes de ser aplicada. **Respondido (2026-12-01): assumir nginx**; se na hora de aplicar a VPS usar outro proxy, a PLAT-11 ganha uma revisão.
- **P-02** Qual é o `SERVER_URL` do painel na VPS? Se for `localhost:3001` direto, a virada de qualquer rota do painel precisa apontar o `SERVER_URL` para o nginx (passo registrado na backup SPEC-07). **Respondido (2026-12-01):** o `SERVER_URL` do painel passa a ser o **domínio público** da API (`https://api.startbig.com.br`), já na PLAT-11: o painel sempre passa pelo proxy, como o ERP.
- **P-03** O ERP desktop (outro repositório, em Python) precisa mandar `X-ERP-Versao` em toda chamada. Sem isso o Portão A não fecha. Fora deste repositório: depende do time do ERP.
- **P-04** [ADR-004](../_arquitetura/adr/ADR-004-CONTRATOS-DO-PORTAO-A-POR-MODULO.md) **Aceita em 2026-12-01:** o item "testes de contrato" do Portão A passa a ser cumprido **por módulo**, antes da virada de cada um, em vez de todas as rotas `/erp/*` de uma vez.

- **P-05** Docker para o sistema novo? **Respondido (2026-12-01):** PM2 agora (PLAT-11, com `pm2-logrotate`); Docker avaliado na fase 7, na [ADR-005](../_arquitetura/adr/ADR-005-DOCKER-DEPOIS-DO-LEGADO.md) (Proposta).

## 7. Fora do escopo (registrado)

- Eventos, outbox e ouvintes (D-19) — série da fase 2.
- `packages/contratos` (D-12) — primeira spec do painel que consumir o `/v2`.
- Prisma no `apps/api` (D-06) — backup SPEC-09.
- CI do legado e do painel (D-22) — depois de resolver as vulnerabilidades do achado S7.
- Cliente Python do ERP gerado do OpenAPI — quando o time do ERP for usar o `/v2`.
