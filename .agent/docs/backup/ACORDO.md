# Acordo — `backup` (fase 1 · série de migração do módulo)

> Escrito na skill `spec` §2.2. Decisões numeradas (`D-NN`) para as specs e os testes citarem. Nenhuma spec da série é escrita antes de este acordo ser aprovado.

**Status:** Aprovado em 2026-12-01 (acordo, ADR-001, ADR-002 e os pontos P-01 a P-03)

## 1. Contexto

### 1.1. Material lido

- Plano de Refatoração (25/11/2026) e o resumo dele em [`_arquitetura/README.md`](../_arquitetura/README.md) e [`SUMMARY.md`](../_arquitetura/SUMMARY.md).
- Regras [`backend-architecture`](../../rules/backend-architecture.md), [`api-contract`](../../rules/api-contract.md), [`strangler-migration`](../../rules/strangler-migration.md), [`legacy-server`](../../rules/legacy-server.md); skills `spec` e `strangler`.
- Visão do módulo: [`README.md`](./README.md).
- Contrato com o ERP: `docs/erp-portas-de-entrada-backup.md`, `docs/backup-plano-cadeia.md` (raiz do repositório).
- Código do legado no `main` (`981fa71`) e na branch `fix/licenca-seguranca` (LIC-05).
- As decisões fechadas com o usuário na conversa de 30/11 e 01/12/2026, em três lotes de perguntas.

### 1.2. Fatos do sistema que moldaram as decisões

Linhas do legado no `main`, salvo onde diz "LIC-05" (arquivo da branch `fix/licenca-seguranca`).

| # | Fato | Onde |
|---|------|------|
| F1 | O backup do ERP tem 4 rotas: `url-upload`, `confirmar`, `status`, `url-download`, todas com o token RS256 da licença | `apps/server/src/features/erp/erp-backup.controller.ts` |
| F2 | O painel tem 3 rotas: `GET /backups`, `GET /backups/:licencaId/eventos`, `POST /backups/:licencaId/url-download`, com o token do admin | `apps/server/src/features/backup/backup.controller.ts` |
| F3 | O formato de erro do legado é `{ statusCode, path, message, codigo?, detalhes? }`, montado pelo filtro global | `apps/server/src/core/filters/http-exception.filter.ts` |
| F4 | A semana é um **ciclo** aberto na segunda-feira, no fuso de São Paulo; o 1º envio do ciclo é FULL (sequência 0) e os seguintes são FRAGMENTOS | `packages/database/src/repositories/backup.repository.ts` (`cicloAtual`) |
| F5 | Constantes de regra: limite diário 4 (`BACKUP_LIMITE_DIARIO`), queda suspeita 50%, lock = TTL de upload | LIC-05 `erp-backup.service.ts:76`, `:86`, `:92` |
| F6 | URL de envio vale 30 min e de download 5 min | `apps/server/src/common/storage/storage.service.ts:50`, `:56` |
| F7 | "Atrasado" no painel é 36 h sem backup | `apps/server/src/features/backup/backup.service.ts:30` |
| F8 | O download pelo suporte grava em `logs` (`registrarLog`) | `apps/server/src/features/backup/backup.service.ts:228` |
| F9 | O `features/cron` roda 6 rotinas de backup: pendurados (a cada 10 min), aviso de retenção por e-mail, verificação de integridade, rotação de ciclo, retenção de 90 dias e órfãos (01:00) | `apps/server/src/features/cron/cron.service.ts:94`, `:112`, `:191`–`:206` |
| F10 | Retenção 90 dias, poda de eventos 180 dias, avisos aos 75 e 83 dias, pendurado = TTL + 30 min, 1 ciclo antigo mantido | `apps/server/src/features/cron/cron.service.ts:50`, `:52`, `:67`, `:79`, `:87` |
| F11 | **LIC-05:** só o **servidor atual** da licença (`licencas.hwidServidor`) envia, consulta e baixa; outra máquina recebe `403 BACKUP_MAQUINA_REVOGADA`; token sem hwid recebe `403 BACKUP_HWID_AUSENTE` | LIC-05 `erp-backup.service.ts:171` |
| F12 | **LIC-05:** licença sem servidor registrado ganha como servidor a primeira máquina que chama o backup (gravação condicional em `licencas.hwidServidor`) | LIC-05 `erp-backup.service.ts:191`; `licenca-servidor.repository.ts` (`assumirServidorSeVazio`) |
| F13 | **LIC-05:** o trial envia **um** full; depois recebe `TRIAL_BACKUP_USADO` no `/status` e `403 BACKUP_TRIAL_LIMITE` no envio; o download do trial segue a regra da licença paga | LIC-05 `erp-backup.service.ts:148`, `:231`, `:300` |
| F14 | **LIC-05:** o guard do ERP recusa máquina revogada com `401 LICENCA_HWID_REVOGADO` (tabela `licencas_hwids_revogados`), antes de qualquer regra do backup | LIC-05 `apps/server/src/core/guards/erp-licenca.guard.ts` |
| F15 | Fora do repositório de backup, só 3 scripts de operação leem a tabela `backups` | `scripts/checar-elos-backup.ts`, `limpar-backups-para-cadeia.ts`, `sincronizar-inventario-backup.ts` |
| F16 | O painel chama `/backups` pelo repasse `proxyRequest` | `apps/web/src/app/api/backups/` |
| F17 | O `README.md` deste módulo ainda descreve o modelo antigo (`banco.zip` / `imagens.zip`), substituído pelo ciclo em 03/08/2026 | [`README.md`](./README.md) §5 |

## 2. Decisões

### A. Arquitetura e modelo de dados

| ID | Decisão | Motivo | Alternativa descartada |
|----|---------|--------|------------------------|
| D-01 | O código do backup é construído **antes do Portão A**. A **virada** só acontece com o Portão A atravessado ([ADR-001](./adr/ADR-001-CONSTRUIR-ANTES-DO-PORTAO-A.md)) | Construir não muda nada em produção; o portão protege a virada, que é onde mora o risco | Esperar a fase 0 inteira antes de escrever código |
| D-02 | O esqueleto de `apps/api` (config, banco, http, segurança, logs, agendador, CI, nginx, pm2) é uma **série própria de `plataforma`** (fase 0), só com o que o backup precisa. A série do backup depende dela | Mudança em outro módulo é spec desse módulo (`AGENT.md` §7) | Esqueleto como primeira spec da série do backup |
| D-03 | Durante a transição, o backup novo **grava na tabela atual `public.backups`**. A mudança para o schema `backup` só acontece quando nenhum código fora do módulo ler mais `public.backups`: legado removido (SPEC-08), e-mail de retenção migrado (fase 2) e os 3 scripts de F15 ajustados | Devolver as rotas ao legado no nginx não pode perder backups gravados no meio. A regra `backend-architecture` §4.4 permite ao **dono** gravar no `public` durante a migração, quando a spec aprova | Criar `backup.backups` já e copiar os dados (um rollback perderia o que foi gravado depois da cópia) |
| D-04 | O acesso às tabelas do `public` usa **SQL explícito** com a biblioteca `pg`, em `infra/legado/`. O `schema.prisma` de `apps/api` só nasce com a migração para o schema próprio (SPEC-09) | Se o Prisma do `apps/api` declarasse tabelas do `public`, o `prisma migrate` tentaria criá-las de novo (risco R7) | Prisma com as tabelas antigas declaradas "só para leitura" |
| D-05 | Os dados de licença, cliente e plano entram por **uma porta** (`LicencasDoBackup`), implementada em `infra/legado/` lendo `licencas`, `licencas_hwids_revogados`, `clientes`, `clientes_pf`, `clientes_pj` e `planos`. Na fase 5, só esse arquivo é trocado pelo `index.ts` da `licenca` | Plano §3.4: módulo novo lê dados de módulo não migrado por adaptador | Ler as tabelas direto nos casos de uso |
| D-06 | **Exceção registrada ([ADR-002](./adr/ADR-002-GRAVACOES-EM-TABELAS-DE-OUTROS-MODULOS.md)):** dois adaptadores de `infra/legado/` gravam em tabela de outro módulo: `licencas.hwidServidor` (assumir servidor vazio, F12) e `logs` (auditoria do download pelo suporte, F8). Cada um some quando o dono migrar (`licenca` fase 5, `auditoria`) | O contrato com o ERP exige os dois efeitos; sem eles o adaptador responderia diferente do legado | Deixar de gravar (muda o comportamento) ou antecipar `licenca`/`auditoria` |
| D-07 | A máquina revogada (F14) é conferida **pelo caso de uso do backup**, pela porta `LicencasDoBackup`, e não pelo guard da plataforma. O guard da plataforma só confere a assinatura RS256 e a validade do token | `plataforma/` não pode ler tabela de módulo. Na fase 5 a conferência sobe para o guard via `obterDireitos` (achado S2) | Guard da plataforma lendo `licencas_hwids_revogados` |
| D-08 | Os casos de uso recebem a data por uma porta `Relogio`; o domínio recebe a data por parâmetro | Regra `backend-architecture` §3: o domínio não chama `Date.now()`; testes de ciclo e de limite diário ficam determinísticos | `new Date()` espalhado |

### B. Regras de negócio

| ID | Decisão | Motivo | Alternativa descartada |
|----|---------|--------|------------------------|
| D-09 | A base de comportamento é o legado **com LIC-05** (branch `fix/licenca-seguranca`). O merge da LIC-05 no `main` é pré-requisito da gravação dos contratos (SPEC-01) e da virada | O módulo novo precisa responder igual ao legado que estiver em produção na virada | Copiar o `main` e revisar depois |
| D-10 | As regras ficam **idênticas** ao legado: F5, F6, F7, F10, F11, F12, F13, o cálculo do ciclo (F4), a chave no bucket `clientes/{clienteId}/{licencaId}/ciclos/{ciclo}/{full.zip \| frag-NNN.zip}` e todos os textos de `mensagem` | Migração sem mudança de comportamento; o teste de contrato prova | Aproveitar a migração para "melhorar" regras |
| D-11 | O limite de 5 GB por envio (o full deixa de caber por volta de 14 meses de uso) **fica fora** desta série | Exige mudança no ERP (envio em partes); misturar com a migração aumenta o risco | Resolver junto |

### C. Contrato da API

| ID | Decisão | Motivo | Alternativa descartada |
|----|---------|--------|------------------------|
| D-12 | Rotas `/v2` no padrão da regra `api-contract` §2 (plural, ação como verbo no fim). Lista na §4 | Regra do projeto | `/v2/erp/backup/...` e `/v2/admin/backups/...` (combinado antes do harness) |
| D-13 | No `/v2`, o **HWID vem só do token**. O corpo não leva `hwid`, e o código `BACKUP_HWID_DIVERGENTE` não existe no `/v2` | Menos campo para o ERP mandar e nenhuma divergência possível | HWID no corpo e no token, como hoje |
| D-14 | O `/v2` segue a regra `api-contract`: sucesso em `{ data }`, erro em `{ erro: { codigo, mensagem, detalhes } }`, entrada inválida em `422` com o código definido pela plataforma. Os códigos de negócio são os mesmos do legado (§4) | Padrão do projeto; o ERP novo ramifica pelos mesmos códigos | Novos códigos só para o `/v2` |
| D-15 | `/v2/erp/*` exige `X-ERP-Versao` (código e status definidos na série `plataforma`). As rotas antigas aceitam sem o cabeçalho e registram a chamada | Regra `api-contract` §6 | — |
| D-16 | As rotas antigas `/erp/backup/*` e `/backups/*` são atendidas pelo `legado-erp` com **caminho, segurança, status e corpo idênticos** ao legado com LIC-05, inclusive `400 BACKUP_DADOS_INVALIDOS` e o formato de erro F3 | Contrato com o ERP e com o painel não muda (regra `api-contract` §8) | — |
| D-17 | **Testes de contrato por gravação:** um script roda o legado localmente contra um PostgreSQL descartável, com armazenamento falso, e grava pares requisição → resposta em JSON (campos variáveis viram coringas do mesmo tipo). O teste confere o **legado** e o **adaptador** contra a mesma gravação. Os arquivos ficam em `apps/api/src/modulos/legado-erp/testes/contrato/backup/` | A gravação sobrevive à remoção do legado e é a fonte que a skill `strangler` §2 pede; não temos acesso a requisições reais de produção | Teste diferencial com os dois sistemas rodando juntos (combinado antes do harness) |

### D. Migração

| ID | Decisão | Motivo | Alternativa descartada |
|----|---------|--------|------------------------|
| D-18 | As tarefas agendadas do backup (pendurados, integridade, rotação, retenção, órfãos) existem no sistema novo com pg-boss, mas **desligadas** por padrão (`BACKUP_TAREFAS_ATIVAS=false`). O legado ganha a chave inversa (`BACKUP_TAREFAS_NO_LEGADO`, padrão ligada). As duas trocam juntas na virada | Rotação e retenção apagam arquivos no bucket: nunca podem rodar nos dois sistemas ao mesmo tempo | Mover as tarefas já; deixá-las no legado até o fim |
| D-19 | A chave no legado é uma spec própria (lugar: legado), tratada como preparação da remoção do assunto (regra `legacy-server` §1) | Uma spec por lugar (skill `spec` §2.4) | Alterar o legado dentro de uma spec do sistema novo |
| D-20 | O **e-mail de aviso de retenção** (75 e 83 dias) continua no legado até a fase 2 (`comunicacao`). Nesta série o backup **não publica eventos**; `RetencaoProxima` e `BackupAtrasado` entram na série da fase 2 | O ouvinte (`comunicacao`) ainda não existe; evento sem ouvinte pararia os e-mails | Enviar o e-mail direto do backup novo, provisoriamente |
| D-21 | A virada leva **todas** as rotas do backup de uma vez (`/erp/backup/*` e `/backups/*`) e troca as chaves de D-18 na mesma janela. Pré-requisitos: Portão A, LIC-05 em produção, contratos verdes no CI | O assunto é um só; virar metade deixaria tarefas e rotas em sistemas diferentes | Virar rota a rota |
| D-22 | Remoção do legado (SPEC-08) e mudança para o schema próprio (SPEC-09) são specs separadas, nessa ordem, depois da semana de observação | Skill `strangler` §6; D-03 | — |

### E. Painel

| ID | Decisão | Motivo | Alternativa descartada |
|----|---------|--------|------------------------|
| D-23 | O painel continua chamando `/backups` (atendido pelo `legado-erp` depois da virada). A troca para `/v2/backups`, com os tipos de `packages/contratos`, é uma spec do painel **fora desta série** | Uma mudança por vez; a tela não precisa mudar para o módulo migrar | Trocar a tela junto |

## 3. Consequências

- **ERP das lojas:** nada muda até a virada. Depois dela, as mesmas rotas respondem igual, servidas pelo sistema novo. O ERP só passa ao `/v2` numa versão nova do app (cliente Python gerado do OpenAPI).
- **Painel:** nada muda nesta série (D-23).
- **Banco:** nenhuma tabela nova e nenhuma coluna alterada nesta série; o sistema novo grava em `public.backups`, `licencas.hwidServidor` e `logs` (D-03, D-06). O pg-boss cria o schema `pgboss` (série `plataforma`).
- **Legado:** recebe só a chave das tarefas (D-19) e, depois da observação, perde o código de backup (SPEC-08), menos o e-mail de retenção (D-20).
- **Outros módulos:** `licenca` (fase 5) herda a substituição do adaptador `LicencasDoBackup` e da gravação do servidor (ADR-002); `auditoria` herda a gravação em `logs`; `comunicacao` (fase 2) herda o e-mail de retenção e os eventos.
- **Definição de pronto:** "tabelas no schema próprio" e "código apagado do legado" só se cumprem com a SPEC-09, que depende da fase 2. Até lá o módulo fica "virado, legado parcialmente removido".

## 4. Rotas e códigos de erro

### 4.1. Rotas `/v2` (novas)

| Método e rota | Substitui | Quem chama · segurança | Sucesso |
|---------------|-----------|------------------------|---------|
| `GET /v2/erp/backups/status` | `GET /erp/backup/status` | ERP · token da licença + `X-ERP-Versao` | `200` |
| `POST /v2/erp/backups/envios` | `POST /erp/backup/url-upload` | ERP · token + `X-ERP-Versao` | `201` com `acao: ENVIAR`; `200` com `PULAR` ou `AGUARDANDO_OUTRO_TERMINAL` (P-01) |
| `POST /v2/erp/backups/envios/{uploadId}/confirmar` | `POST /erp/backup/confirmar` | ERP · token + `X-ERP-Versao` | `200` |
| `POST /v2/erp/backups/restauracoes` | `POST /erp/backup/url-download` | ERP · token + `X-ERP-Versao` | `200` |
| `GET /v2/backups` | `GET /backups` | Painel · admin | `200` |
| `GET /v2/backups/{licencaId}/eventos` | `GET /backups/:licencaId/eventos` | Painel · admin | `200` |
| `POST /v2/backups/{licencaId}/downloads` | `POST /backups/:licencaId/url-download` | Painel · admin (grava auditoria) | `201` |

### 4.2. Rotas antigas (via `legado-erp`, formato F3)

`POST /erp/backup/url-upload` · `POST /erp/backup/confirmar` · `GET /erp/backup/status` · `POST /erp/backup/url-download` · `GET /backups` · `GET /backups/:licencaId/eventos` · `POST /backups/:licencaId/url-download`

### 4.3. Códigos de erro

| Código | Status | Onde | Observação |
|--------|--------|------|------------|
| `LICENCA_HWID_REVOGADO` | 401 | ERP (antigas e `/v2`) | D-07 |
| `BACKUP_HWID_AUSENTE` | 403 | ERP | Token sem hwid |
| `BACKUP_HWID_DIVERGENTE` | 403 | **só rotas antigas** | D-13 |
| `BACKUP_MAQUINA_REVOGADA` | 403 | ERP | Não é o servidor atual |
| `BACKUP_PLANO_INATIVO` | 403 | ERP (envio e download) | |
| `BACKUP_TRIAL_LIMITE` | 403 | ERP (envio) | |
| `BACKUP_LICENCA_NAO_ENCONTRADA` | 404 | ERP e painel `/v2` | No painel antigo: 404 sem `codigo` |
| `BACKUP_NAO_ENCONTRADO` | 404 | ERP (confirmar) | |
| `BACKUP_INEXISTENTE` | 404 | ERP (restaurar) e painel (download) | |
| `BACKUP_ELO_NAO_ENCONTRADO` | 404 | **só painel `/v2`** | Novo: o painel antigo devolvia 404 sem código |
| `BACKUP_CICLO_DIVERGENTE` | 409 | ERP (envio) | |
| `BACKUP_FULL_OBRIGATORIO` | 409 | ERP (envio) | |
| `BACKUP_FULL_JA_EXISTE` | 409 | ERP (envio) | |
| `BACKUP_TAMANHO_SUSPEITO` | 409 | ERP (envio automático) | |
| `BACKUP_ARQUIVO_AUSENTE` | 409 | ERP (confirmar) | |
| `BACKUP_TAMANHO_DIVERGENTE` | 409 | ERP (confirmar) | |
| `BACKUP_CORRENTE_SEM_FULL` | 409 | ERP (restaurar) | |
| `BACKUP_LIMITE_DIARIO` | 429 | ERP (envio) | |
| `BACKUP_NAO_CONFIGURADO` | 503 | Todas que tocam o bucket | Bucket sem credenciais |
| `BACKUP_DADOS_INVALIDOS` | 400 | **só rotas antigas** | No `/v2`: `422` com o código da plataforma (D-14) |

Os códigos de bloqueio do `/status` (`codigoBloqueio`) continuam: `TRIAL_BACKUP_USADO`, `LICENCA_<STATUS>` e `LICENCA_VENCIDA`.

## 5. Mapeamento das specs

Série em `specs/backup/`. Todas dependem da série `plataforma` (D-02), indicada como `PLAT-*` até ela ser escrita.

| Ordem | Arquivo | Lugar | Conteúdo | Depende de |
|-------|---------|-------|----------|------------|
| 1 | `SPEC-01-CONTRATO-BACKUP.md` | Sistema novo (testes) | Script que grava as 7 rotas antigas do legado com LIC-05 e o teste que confere o legado contra as gravações | PLAT (Vitest), LIC-05 no `main` |
| 2 | `SPEC-02-DOMINIO-BACKUP.md` | Sistema novo | Domínio (ciclo, direito ao backup, servidor atual, trial, chave no bucket, corrente, situação do painel) e os 7 casos de uso com as portas, testados em memória | PLAT (erro de negócio) |
| 3 | `SPEC-03-INFRA-V2-BACKUP.md` | Sistema novo | Adaptadores `infra/legado/` (SQL), R2, auditoria e as 7 rotas `/v2` com OpenAPI; testes de integração com PostgreSQL | 02, PLAT (banco, http, segurança) |
| 4 | `SPEC-04-TAREFAS-BACKUP.md` | Sistema novo | As 5 tarefas agendadas no pg-boss, desligadas por padrão (D-18) | 03, PLAT (agendador) |
| 5 | `SPEC-05-LEGADO-ERP-BACKUP.md` | Sistema novo | Adaptador das 7 rotas antigas, com as gravações da SPEC-01 verdes | 01, 03 |
| 6 | `SPEC-06-CHAVE-TAREFAS-LEGADO-BACKUP.md` | Legado | Chave `BACKUP_TAREFAS_NO_LEGADO` no `features/cron` (D-19) | — |
| 7 | `SPEC-07-VIRADA-BACKUP.md` | Infra | Diff do `rotas.conf`, roteiro de volta, checklist pré-virada e semana de observação | 04, 05, 06, Portão A, PLAT (nginx, pm2, CI) |
| 8 | `SPEC-08-REMOCAO-LEGADO-BACKUP.md` | Legado | Apagar o backup do legado, menos o e-mail de retenção | 07 + uma semana estável |
| 9 | `SPEC-09-SCHEMA-PROPRIO-BACKUP.md` | Sistema novo | Prisma no `apps/api`, schema `backup`, migração de dados e troca do repositório | 08, fase 2 (e-mail de retenção), scripts de F15 |

## 6. Pontos pendentes

> Todos respondidos em 2026-12-01. Ficam aqui como registro.

- **P-01** `POST /v2/erp/backups/envios`: `201` só quando `acao: ENVIAR` (cria o envio) e `200` para `PULAR` e `AGUARDANDO_OUTRO_TERMINAL`? **Aprovado:** `201` com `ENVIAR`, `200` com `PULAR` e `AGUARDANDO_OUTRO_TERMINAL`.
- **P-02** Quando a LIC-05 entra no `main`? Ela bloqueia a SPEC-01 (D-09). **Aprovado:** a LIC-05 entra no `main` antes de começar a SPEC-01; as specs 02 a 04 andam sem ela, já escritas com a regra da LIC-05. O merge é feito pelo usuário (o agente não altera a branch `fix/licenca-seguranca`). **Revisão (2026-12-02, decisão do usuário):** a condição fica cumprida com a LIC-05 na `develop` (PR #3): as gravações da SPEC-01 foram feitas contra o legado do repositório, que já a tem. A LIC-05 **em produção** continua obrigatória para a virada (BKP-07).
- **P-03** Propor ao time a correção do [`README.md`](./README.md) do módulo: §5 descreve `banco.zip` / `imagens.zip` (F17), e §3 cita `/v2/erp/backups...` sem a lista de rotas da §4.1 deste acordo. **Aprovado e aplicado** em 2026-12-01.
- **P-04** Decisões que fecham no acordo da `plataforma`: código e status do `422`, do pedido sem `X-ERP-Versao` e do `ERP_DESATUALIZADO`; nome dos decorators de segurança; porta do `apps/api` em desenvolvimento. **Encaminhado** ao acordo da `plataforma`.

## 7. Fora do escopo (registrado)

- Envio do full em partes, acima de 5 GB (D-11) — melhoria do módulo depois da virada, com mudança no ERP.
- Eventos `RetencaoProxima` e `BackupAtrasado` e o e-mail de retenção no sistema novo (D-20) — série da fase 2.
- Tela de backups chamando `/v2/backups` (D-23) — spec do painel depois da virada.
- Laboratório `/api/debug/backup-upload` sem validação de token (achado S4) — correção de segurança no painel, fora desta série.
- Cliente Python do ERP gerado do OpenAPI — depois que o `/v2` estiver no ar.
