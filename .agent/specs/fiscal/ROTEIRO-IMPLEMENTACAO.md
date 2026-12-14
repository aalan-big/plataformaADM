# Roteiro de implementação — Fiscal (primeira entrega na NotaBig)

> Skill `spec` §2.7. Série de 4 specs do módulo `fiscal` ([README](./README.md)), a partir do plano [`09`](../../../docs/fiscal-v2/09-plano-primeira-entrega-notabig.md). Escrito em 2026-12-12.
>
> **Revisão 1 (2026-12-12) — ordem escolhida para a implementação (usuário):** como o Prisma 7.8.0 já estava aprovado (portão 0.2), a FIS-01 **não** é partida em duas: vale a ordem alternativa prevista na nota da §1, **1+4 → 2 → 3 → 5**, isto é, FIS-01 completa (config, erros, cliente, `/eu` **e** a base Prisma) → FIS-03 → FIS-02 → FIS-04, com uma spec ativa por vez. Os "pontos de atenção por passo" da §2 continuam valendo; os do passo 1 e do passo 4 se aplicam juntos à FIS-01.
>
> **Revisão 2 (2026-12-12) — passos 1 a 5 implementados:** FIS-01, FIS-03, FIS-02 e FIS-04 concluídas na `feat/fiscal` (um commit por spec), testadas sem rede. O **passo 6** (verificação real, §3) continua pendente com o usuário: depende do `apps/api/.env`, de N3 e N10 e da janela até 2026-12-19.
>
> **Revisão 3 (2026-12-13) — segunda série escrita:** FIS-05 (eventos), FIS-06 (arquivos) e FIS-07 (numeração, inutilização e reconciliação), todas em **Backlog**. Ordem, portões, pontos de atenção e verificação final na **§7** (as seções 0 a 6 continuam valendo para a primeira série).
>
> **Revisão 4 (2026-12-13) — passos 7 e 8 implementados:** FIS-06 parte A (XML e DANFE) e FIS-05 (cancelamento e carta, migração `20261213181254_fiscal_evento_da_nota`) na `feat/fiscal`, testadas sem rede. Decisões 11 a 14 da §7.6 aprovadas pelo usuário. A verificação real (§7.7) continua com o usuário.
>
> **Revisão 5 (2026-12-13) — passo 9 implementado:** FIS-06 parte B (arquivos dos eventos); FIS-06 concluída.
>
> **Revisão 6 (2026-12-14) — passos 10 a 12 implementados:** FIS-07 partes c, b e a (migração `20261213182910_fiscal_numeracao_inutilizacao`, variáveis `FISCAL_RECONCILIACAO_*`); decisões 10 a 17 da §7.6 aprovadas (U2: a plataforma aloca). Segunda série concluída sem rede. Falta só o **passo 13** (verificação real, roteiro na §7.7), que é do usuário.

## 0. Antes de começar (portões)

| # | Portão | Quem | Bloqueia |
|---|--------|------|----------|
| 0.1 | **ADR de exceção de fase** do fiscal: [ADR-001 do fiscal](../../docs/fiscal/adr/ADR-001-CONSTRUIR-ANTES-DAS-FASES-1-E-2.md), escrita em 2026-12-12 no padrão da [ADR-001 do backup](../../docs/backup/adr/ADR-001-CONSTRUIR-ANTES-DO-PORTAO-A.md) | **Aceita em 2026-12-12** | — |
| 0.2 | **Dependência Prisma** (`prisma`, `@prisma/client`, `@prisma/adapter-pg` 7.8.0, publicados em 2026-04-22; instalar com `npx -y npm@11.21.2 install`) | **Aprovada em 2026-12-12** (instalação no passo 4) | — |
| 0.3 | Respostas às decisões pendentes da §5 (pelo menos as marcadas "antes de") | Usuário | A spec indicada em cada uma |
| 0.4 | Pedidos à NotaBig: **N3** (`certificados:gerir` no token de teste), **N10** (renovar o teste e um `.pfx` novo de teste), prefixo de `ref` (P20) e CNPJ alfanumérico (DV-23) | Usuário (canal oficial da NotaBig) | Teste real da FIS-02; teste real em geral depois de 19/12 |

## 1. Passos

| # | Spec | Módulo (skill `doc`) | Lugar | Depende de | Skills |
|---|------|----------------------|-------|------------|--------|
| 1 | FIS-01, §6.0 passos 1 a 4 (config, erros, cliente, `/eu`) | `fiscal` | Sistema novo + `plataforma/config` | 0.1 | `tdd` |
| 2 | FIS-03 (conferência) | `fiscal` | Sistema novo | 1 | `tdd` |
| 3 | FIS-02 (certificado) | `fiscal` | Sistema novo | 1 (pode ir em paralelo ao 2) | `tdd` |
| 4 | FIS-01, §6.0 passo 5 (base Prisma) | `fiscal` (+ `plataforma`) | Sistema novo, CI, `deploy.sh` | 1, 0.2 | `migration`, `tdd` |
| 5 | FIS-04 (emissão, consulta, `fiscal.nota`) | `fiscal` | Sistema novo + migração | 2, 4 | `migration`, `tdd` |
| 6 | Verificação real em homologação (§3) | `fiscal` | Local, contra a NotaBig de teste | 1 a 5, 0.4 | `verify` |

> Os passos 1 e 4 são a **mesma spec** (FIS-01) em duas partes, para o passo 2 e o 3 não esperarem a aprovação do Prisma (ver a proposta de divisão no topo da FIS-01). Se o usuário preferir a ordem do `09` sem partir a spec, os passos viram 1+4 → 2 → 3 → 5.

## 2. Pontos de atenção por passo

1. **FIS-01 (sem Prisma)** — a configuração é o único lugar que lê `process.env`; nenhum segredo com valor de reserva nem no log. Conferir o primeiro `GET /v2/fiscal/eu` real **com o usuário** (é o primeiro contato com a NotaBig: mostra as permissões e o vencimento do token). **Pronto quando:** os casos das §10.1 a §10.7 passam, o `openapi.json` tem a rota e a varredura do log não acha token nem chave.
2. **FIS-03** — o formato do pedido (FIS-03 §6.5) é reaproveitado pela emissão: errar aqui é errar duas vezes. Antes de implementar, **abrir o OpenAPI** (fora do repositório) e confirmar: o tipo de `numero`/`serie` (DV-14), a resposta 200 com `confere: false` (DV-32) e o prefixo de `ref` (DV-20). **Pronto quando:** as §10.1 a §10.5 passam e um teste de rota recebe os três erros de uma vez.
3. **FIS-02** — o certificado e a senha só existem como `Segredo` depois do controller. Nunca usar o CNPJ de teste da NotaBig para nada que revogue (o `DELETE` está fora). **Pronto quando:** as §10.1 a §10.6 passam e a varredura do log não acha base64, senha, token nem CNPJ inteiro.
4. **FIS-01 (Prisma)** — **antes de escrever o `prisma.config.ts`**, um teste descartável no scratchpad para conferir: onde fica a `_prisma_migrations` com a D-7, o gerador `prisma-client` com `moduleFormat = "cjs"`, o `process.loadEnvFile` e o `PrismaPg` com pool próprio (checklist da skill `spec`: comportamento de biblioteca). Coordenar com a backup SPEC-09 (quem vier primeiro cria). Atualizar o `CLAUDE.md`. **Limite conhecido:** a `UnidadeDeTrabalho` (pg) e o Prisma não dividem transação; quando a cota entrar (ponte do ERP), isso pede decisão. **Pronto quando:** a §10.8 passa, o CI fica verde com o passo novo e o `deploy.sh` foi relido.
5. **FIS-04** — gravar `enviando` **antes** da chamada e nunca segurar transação aberta durante o HTTP. Revisar o SQL da primeira migração (skill `migration` §2.3: nada no `public`). Os fragmentos de texto dos 422 (§6.7) são premissa: conferir nos exemplos do OpenAPI. **Pronto quando:** as §10.1 a §10.7 passam, inclusive a corrida da mesma `ref` com o banco descartável.
6. **Verificação real** — só `ambiente: 2`; números e refs combinados com o usuário; respeitar 60 pedidos/min. Toda chamada real precisa da confirmação do usuário na hora.

### 2.1. Prazo: janela de teste da NotaBig

- O acesso de teste da NotaBig vale **só até 2026-12-19** (`10` §1.1 item 6 e §6). Hoje (2026-12-12) restam **7 dias**.
- Para caber: a FIS-01 nos primeiros dias (portões 0.1 e 0.2 já cumpridos em 2026-12-12); `/eu` real logo em seguida (confirma token e chave); FIS-03 e FIS-02 em paralelo; FIS-04 em seguida.
- **Se não couber:** pedir a renovação (N10) **antes** de 19/12. Depois dessa data, tudo continua testável **sem rede** (portas em memória e servidor HTTP falso), mas os critérios "teste real em homologação" das specs ficam "não verificados" até a renovação.

## 3. Verificação final ponta a ponta (skill `verify`)

Ambiente local: PostgreSQL descartável, `apps/api` com as variáveis da NotaBig de **homologação** (o usuário preenche o `apps/api/.env`; o agente não lê nem imprime), `FISCAL_AMBIENTES_LIBERADOS=2`, `FISCAL_ANEXAR_REGISTRO=true`. Chamadas com o token de admin, como o painel faria.

| Fluxo | Resultado esperado |
|-------|--------------------|
| `GET /v2/fiscal/eu` | 200 com **todas** as permissões e `tokenVenceEm`; `aviso` preenchido se faltar 30 dias ou menos (senão `null`) |
| `GET /v2/fiscal/certificados/{CNPJ de teste}` | 200 com `validoAte` e `venceEmDias` |
| `POST /v2/fiscal/certificados` com o `.pfx` novo de teste (só depois de N3 e N10) | 201 sem `certificado` nem `senha` na resposta |
| `POST /v2/fiscal/nfe/conferir` com um corpo correto | 200 `confere: true` com os campos em `camelCase`, nenhuma linha em `fiscal.nota` |
| O mesmo corpo com o total errado | 422 `NOTA_RECUSADA_NA_CONTA` com a lista de campos em `detalhes` (conferir aqui o formato real das divergências, DV-34) |
| `POST /v2/fiscal/nfe` com o corpo correto | 201, `situacao` `AUTORIZADA` ou `PROCESSANDO`, e uma linha em `fiscal.nota` com a mesma situação |
| `GET /v2/fiscal/nfe/{ref}?cnpj=` até `AUTORIZADA` | 200; o registro acompanha |
| Repetir o `POST` da mesma nota | 200, `jaExistia: true`, a **mesma** linha em `fiscal.nota` |
| Mesmo `POST` com `ambiente: 1` | 409 `AMBIENTE_NAO_LIBERADO`, nenhuma chamada nem linha nova |
| Respostas da sessão inteira | Nenhum campo em `snake_case`; erros com `detalhes` `null` ou lista de campos |
| Log da sessão inteira | Nenhum token, chave de teste, base64, senha, XML, dado de destinatário ou CNPJ inteiro |

## 4. Virada e volta

- **Não há virada no nginx:** as rotas são novas e o nginx já manda `/v2/` para o sistema novo (`infra/nginx/`). Nenhuma rota antiga (`/erp/fiscal/*`) muda: o ERP continua na Focus pelo legado.
- **Desligar** o fiscal novo: apagar `NOTABIG_URL_BASE` e `NOTABIG_TOKEN` do `apps/api/.env` e recarregar o `api-nova` (pelo usuário). As rotas passam a responder 503 `NOTABIG_NAO_CONFIGURADA`.
- **Banco:** a tabela `fiscal.nota` não é lida por ninguém fora do módulo. Não apagar (histórico); se for preciso desfazer, nova migração, nunca editar a commitada.
- **Produção (`ambiente: 1`)** está fora desta série: depende do caminho de rede até a NotaBig (U3, N4) e da confirmação do usuário.

## 5. Decisões do usuário

Todas as decisões desta tabela foram tomadas em 2026-12-12. Continuam abertas só as perguntas à NotaBig (portão 0.4) e as premissas a conferir no OpenAPI (DV-14, 20, 23, 26, 30, 32 e 34 do [README](./README.md#7-divergências-e-lacunas-encontradas)).

| # | Decisão | Recomendação | Antes de |
|---|---------|--------------|----------|
| 1 | ~~Aprovar a [ADR-001 do fiscal](../../docs/fiscal/adr/ADR-001-CONSTRUIR-ANTES-DAS-FASES-1-E-2.md) (DV-01)~~ | **Aceita em 2026-12-12** | — |
| 2 | ~~Aprovar o Prisma 7.8.0 no `apps/api` (P-2)~~ | **Aprovado em 2026-12-12** | — |
| 3 | ~~Dividir a FIS-01 (DV-02)~~ | **Decidido: manter as 4 specs** (2026-12-12) | — |
| 4 | ~~Formato das respostas (DV-03, 04, 05)~~ | **Decidido: seguir a `api-contract`** (2026-12-12); specs traduzidas | — |
| 5 | ~~Tabela de migrações do `apps/api` (DV-16)~~ | **Aceito: schema `api_migracoes`** | — |
| 6 | ~~Unicidade do número da nota (DV-11)~~ | **Aceito: sem unicidade agora**; rever com a U2 (quem aloca o número) | Antes de ligar o ERP |
| 7 | ~~`NOTABIG_TIMEOUT_MS` (DV-19)~~ | **Aceito: 30000 ms** até a resposta da N6 | — |
| 8 | ~~Arquivos novos fora da árvore do `09` (DV-33)~~ | **Aprovados** | — |
| 9 | ~~`docs/fiscal/` e `ACORDO.md` (DV-28)~~ | **Aceito:** o `09` vale como acordo; `SUMMARY.md` e `CHANGELOG.md` criados ao ativar a FIS-01 | Ativar a FIS-01 |

## 6. Branches e entrega

Uma branch para a série (`AGENT.md` §7): **`feat/fiscal`**, criada a partir da `feat/plataforma`. Um commit por spec concluída e um PR no fim, aberto **só quando o usuário pedir**.

## 7. Segunda série: FIS-05 a FIS-07 (escrita em 2026-12-13)

Mesma branch (`feat/fiscal`), uma spec ativa por vez, um commit por spec (ou por parte, quando a spec é dividida em partes A/B ou a/b/c). Premissa das três: os ajustes A1 a A5 de 2026-12-13 ([CHANGELOG](../../docs/fiscal/CHANGELOG.md)).

### 7.1. Portões

| # | Portão | Quem | Bloqueia |
|---|--------|------|----------|
| 7.0.1 | Aprovar as três specs (decisões D-x de cada uma; em especial FIS-05 D-3 e D-6, FIS-06 D-3, FIS-07 D-8 e D-12) | Usuário | Ativar cada spec |
| 7.0.2 | **U2: quem aloca o número** (DV-47). A FIS-07 assume "a plataforma" | Usuário | Só a FIS-07 parte (a) |
| 7.0.3 | **N3:** `nfe:cancelar`, `nfe:corrigir` e `nfe:inutilizar` no token de teste | Usuário → NotaBig | Teste real da FIS-05, da FIS-06 parte B e da FIS-07 parte (b) |
| 7.0.4 | **N10:** renovar o acesso de teste (vale até **2026-12-19**; hoje, 2026-12-13, restam 6 dias) | Usuário → NotaBig | Todo teste real depois de 19/12 |
| 7.0.5 | Perguntas novas N11 a N18 (listadas na §12 de cada spec) | Usuário → NotaBig | Nenhuma bloqueia: viram premissa até a resposta |

### 7.2. Passos

| # | Spec / parte | Lugar | Depende de | Skills |
|---|--------------|-------|------------|--------|
| 7 | FIS-06 parte A (XML e DANFE da nota) | Sistema novo | FIS-04 | `tdd`, `verify` (real já possível: `nfe:consultar`) |
| 8 | FIS-05 (cancelamento e carta) | Sistema novo + migração | FIS-04, 7.0.1 | `migration`, `tdd` |
| 9 | FIS-06 parte B (arquivos dos eventos) | Sistema novo | passo 7; passo 8 só para o teste real | `tdd` |
| 10 | FIS-07 parte (c) (reconciliação) | Sistema novo + config + migração (a da FIS-07 nasce aqui, inteira: as duas tabelas e os dois índices de `fiscal.nota`) | FIS-04 | `migration`, `tdd` |
| 11 | FIS-07 parte (b) (inutilização) | Sistema novo | passo 10 (migração) | `tdd` |
| 12 | FIS-07 parte (a) (numeração) | Sistema novo | passo 11, **7.0.2** | `tdd` |
| 13 | Verificação real da segunda série (§7.4) | Local, contra a NotaBig de teste | passos 7 a 12, 7.0.3, 7.0.4 | `verify` |

> **Por que esta ordem:** a FIS-06 parte A só lê, não tem tabela e usa a permissão que o token já tem: é a única que dá para verificar de verdade antes da N3, dentro da janela de teste. A reconciliação (07 c) vem antes da inutilização e da numeração porque fecha `ENVIANDO`/`PROCESSANDO` antigos, e é isso que deixa a lista de buracos (07 a) confiável. A numeração fica por último porque depende da U2. Se a U2 for decidida cedo, os passos 11 e 12 podem ser uma rodada só.

### 7.3. Pontos de atenção por passo

7. **FIS-06 parte A** — o `@Res()` muda o caminho da resposta: conferir no teste de rota que o corpo é o binário (não `{ data: null }`) e que o erro continua `{ erro }`. A NotaBig falsa precisa mandar `Buffer`. Antes de escrever, conferir se o `ApiResponse` do `@nestjs/swagger` aceita `content` (OpenAPI com `application/xml`/`application/pdf`). **Pronto quando:** §10.1 a §10.4 passam, inclusive o teste de integridade binária (sha256 igual), e o `openapi:conferir` fica verde.
8. **FIS-05** — criar o `statusDevolvidos` (se a FIS-06 ainda não criou) sem mudar o resultado de nenhum teste atual do cliente. Revisar o SQL da migração (FK para `fiscal.nota` com `RESTRICT`, nada no `public`). Os fragmentos de texto dos 422 (§6.7) são premissa: anotar os textos reais no teste em homologação. **Pronto quando:** §10.1 a §10.6 passam, inclusive a corrida do cancelamento com o banco descartável, e a varredura do log não acha justificativa nem correção.
9. **FIS-06 parte B** — mesmo molde da parte A; a `sequencia` vem do caminho (texto convertido em inteiro 1 a 20). **Pronto quando:** os critérios 11 a 13 passam.
10. **FIS-07 (c)** — a migração da FIS-07 nasce aqui, **inteira** (as duas tabelas e os dois índices de `fiscal.nota`), mesmo que a parte (a) ainda espere a U2: tabela vazia não atrapalha, e duas migrações para a mesma spec só complicariam. As duas variáveis novas na configuração (fora do módulo, no molde das `FISCAL_*` da FIS-01); a tarefa nasce **desligada**. A gravação condicional muda o `ConfirmarNota` da FIS-04: rodar **todos** os testes do fiscal, não só os novos. Conferir com teste de integração que o `atualizadaEm` volta com a mesma precisão (milissegundos). **Pronto quando:** critérios 19 a 25 passam, inclusive a corrida com barreira.
11. **FIS-07 (b)** — a ligação com o contador (§6.2.2, passo 4) funciona com o contador vazio (nenhuma série semeada): nada avança. **Pronto quando:** critérios 11 a 18 passam.
12. **FIS-07 (a)** — antes de escrever o repositório, **teste descartável no scratchpad**: transação interativa do Prisma 7 com o `@prisma/adapter-pg`, `SELECT ... FOR UPDATE` dentro dela e o nome gerado da chave composta. Aplicar as notas de revisão da FIS-07 §8 nas specs antigas. **Pronto quando:** critérios 1 a 10 passam, inclusive as 20 emissões simultâneas com números distintos e consecutivos.
13. **Verificação real** — toda chamada confirmada pelo usuário na hora; só `ambiente: 2`; refs `andre-...`; números combinados; respeitar 60 pedidos/min (a reconciliação, se ligada, usa até 21 por execução).

### 7.4. Verificação final ponta a ponta da segunda série (skill `verify`)

Ambiente: o da §3 (PostgreSQL descartável, `apps/api` com as variáveis de homologação preenchidas pelo usuário, `FISCAL_AMBIENTES_LIBERADOS=2`, `FISCAL_ANEXAR_REGISTRO=true`). Chamadas com o token de admin.

| Fluxo | Resultado esperado |
|-------|--------------------|
| `GET /v2/fiscal/eu` | `permissoes` com `nfe:consultar`; com a N3, também `nfe:cancelar`, `nfe:corrigir` e `nfe:inutilizar` |
| `PUT /v2/fiscal/numeracao/{CNPJ de teste}` e emissão **sem** `numero` | 201 e 201; a nota usa o número do contador |
| `GET .../xml` e `.../danfe` da nota autorizada | 200, XML com `<nfeProc`, PDF com "SEM VALOR FISCAL"; corpo sem envelope |
| Carta de correção e o XML/PDF dela | 200; anotar se veio a `sequencia` (DV-41) |
| Cancelamento, repetição e o XML do cancelamento | 200 `CANCELADA`; repetição `jaEstavaCancelada: true`; XML do evento 200; o DANFE sai marcado como cancelado |
| Carta numa nota cancelada | 409/422 conforme a FIS-05 §4.3; anotar texto e status reais |
| `PUT` avançando a numeração, `GET` com os buracos e inutilização deles | Buracos listados; 201 `INUTILIZADA`; `GET` não lista mais; repetição 200 |
| Reconciliação ligada com uma nota pendente | A nota fecha na execução seguinte; linha de resumo no log |
| Respostas da sessão inteira | Nenhum campo em `snake_case`; erros com `detalhes` `null` ou lista de campos; nenhum 501 |
| Log da sessão inteira | Nenhum token, chave de teste, justificativa, correção, byte de arquivo, nome de arquivo, XML, dado de destinatário ou CNPJ inteiro |

### 7.5. Virada e volta

- **Sem virada no nginx:** rotas novas no `/v2/`, que já vai para o sistema novo. Nenhuma rota antiga (`/erp/fiscal/*`) muda; o ERP continua na Focus.
- **Desligar a reconciliação:** `FISCAL_RECONCILIACAO_ATIVA=false` e recarregar o `api-nova` (pelo usuário): a agenda é removida no boot.
- **Banco:** as tabelas novas (`fiscal.evento_da_nota`, `fiscal.numeracao`, `fiscal.inutilizacao`) não são lidas fora do módulo. Desfazer = migração nova, nunca editar a commitada.
- **Numeração:** se a U2 decidir "o ERP aloca" depois da parte (a), o caminho "sem número" sai do `emitir-nota.ts` e do schema; o contador pode continuar só como registro (FIS-07, quadro do topo).

### 7.6. Decisões do usuário (segunda série)

| # | Decisão | Recomendação | Antes de |
|---|---------|--------------|----------|
| 10 | **U2: quem aloca o número** (DV-47) | A plataforma (contador atômico) | Passo 12 |
| 11 | Guardar só o hash da justificativa e da correção (FIS-05 D-3) | Sim | Passo 8 |
| 12 | Cancelamento e carta respondem 200 (FIS-05 D-6) | Sim | Passo 8 |
| 13 | `@Res()` no módulo em vez de mexer no envelope da plataforma (FIS-06 D-3, DV-45) | `@Res()` | Passo 7 |
| 14 | Limite de 10 MB por arquivo (FIS-06 D-4) | Sim | Passo 7 |
| 15 | Gravação condicional no `ConfirmarNota` (FIS-07 D-12, DV-49) | Sim | Passo 10 |
| 16 | No máximo 1000 números por faixa de inutilização (FIS-07 D-8, DV-50) | Sim | Passo 11 |
| 17 | Semente manual da numeração por série (FIS-07 D-2) | Sim | Passo 12 |

### 7.7. Roteiro de verificação real em homologação (passo 13 — o USUÁRIO roda; o agente não chama a NotaBig)

> ⚠️ **Antes de começar, leia:**
> - **Só homologação** (`ambiente: 2`). Nunca `ambiente: 1`.
> - **Permissões (N3):** o token de teste ainda **não** tem `nfe:cancelar`, `nfe:corrigir` e `nfe:inutilizar`. Sem elas, cancelamento, carta e inutilização respondem **503 `NOTABIG_SEM_PERMISSAO`** (e o registro do evento/faixa fica `RECUSADO`/`RECUSADA`, pronto para repetir depois). A parte A da FIS-06 (XML e DANFE) e a numeração já funcionam com o token atual (`nfe:consultar`, `nfe:emitir`).
> - **Janela (N10):** o acesso de teste da NotaBig vale até **2026-12-19**. Depois disso, peça a renovação antes de testar.
> - **Irreversível:** cancelamento, carta de correção e inutilização em homologação **não têm volta** para aquela nota ou aquele número. Use refs e números combinados só para isto (refs `andre-...`).
> - Os exemplos usam dados **fictícios** (CNPJ `11222333000181`, refs `andre-0101`...). Troque pelo CNPJ de teste **na hora de rodar**, sem escrever o real em nenhum arquivo do repositório.

**Preparação (usuário):**
1. Deploy da `feat/fiscal` no Render: o `build:render` já roda `prisma:migrar` do `apps/api`, que aplica as duas migrações novas (`fiscal_evento_da_nota` e `fiscal_numeracao_inutilizacao`). Nenhuma variável nova é obrigatória.
2. Para o passo 10 (reconciliação), e só nele: `FISCAL_RECONCILIACAO_ATIVA=true` e, se quiser ver mais rápido, `FISCAL_RECONCILIACAO_IDADE_MINIMA_MINUTOS=5`; depois **volte para `false`** e recarregue.
3. No terminal: `API=https://<endereço da api>` e `TOKEN=<token de admin do login do painel>` (não cole o token em arquivo nem em chat).

```bash
# Atalho: cabeçalhos de admin em JSON
H=(-H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json")
CNPJ=11222333000181   # fictício: troque pelo CNPJ de teste só no seu terminal
```

| # | Chamada | Esperado |
|---|---------|----------|
| 0 | `curl "${H[@]}" $API/v2/fiscal/eu` | 200; anote se `permissoes` tem `nfe:cancelar`, `nfe:corrigir`, `nfe:inutilizar` (N3). Sem elas, pule os passos 5, 6 e 8–9 (dariam 503 `NOTABIG_SEM_PERMISSAO`) |
| 1 | `curl -X PUT "${H[@]}" $API/v2/fiscal/numeracao/$CNPJ -d '{"ambiente":2,"modelo":55,"serie":1,"proximoNumero":<maior número já usado em homologação + 1>}'` | **201** (série nova) com `numeroInicial` = `proximoNumero`; repetir → 200 |
| 2 | `curl -X POST "${H[@]}" $API/v2/fiscal/nfe -d @nota-sem-numero.json` (o corpo da FIS-03 §4.1 **sem** o campo `numero`, `ref: "andre-0101"`) | **201**; `numero` = o do contador; `GET .../numeracao/$CNPJ?ambiente=2&modelo=55&serie=1` mostra o contador +1 |
| 3 | `curl "${H[@]}" "$API/v2/fiscal/nfe/andre-0101?cnpj=$CNPJ"` até `AUTORIZADA` | 200 |
| 4 | `curl -H "Authorization: Bearer $TOKEN" -o nota.xml -D - "$API/v2/fiscal/nfe/andre-0101/xml?cnpj=$CNPJ"` e o mesmo com `/danfe` e `-o danfe.pdf` | 200, sem `{ data }`; `Content-Type` XML/PDF, `Content-Disposition` com nome, `Cache-Control: no-store`; o XML tem `<nfeProc`; o PDF abre com **"SEM VALOR FISCAL"** |
| 4b | O mesmo XML de uma ref que **não** existe (`andre-inexistente`) | 404 `NOTA_NAO_ENCONTRADA` |
| 5 | `curl -X POST "${H[@]}" $API/v2/fiscal/nfe/andre-0101/carta-correcao -d '{"cnpj":"'$CNPJ'","correcao":"Onde se le Rua A, leia-se Rua B, numero 100."}'` (**N3**, irreversível) | 200 com `cartaDeCorrecao`; **anote se `sequencia` veio** (DV-41/N12). Depois `GET .../carta-correcao/1/xml?cnpj=` e `/pdf` → 200 |
| 6 | `curl -X POST "${H[@]}" $API/v2/fiscal/nfe/andre-0101/cancelamento -d '{"cnpj":"'$CNPJ'","justificativa":"Teste de cancelamento em homologacao"}'` (**N3**, irreversível) | 200 `situacao: "CANCELADA"`, `jaEstavaCancelada: false`; repetir → 200 `jaEstavaCancelada: true`; `GET .../cancelamento/xml?cnpj=` → 200 (`procEventoNFe`); o DANFE sai marcado como cancelado |
| 7 | Carta na nota cancelada (mesmo comando do 5) | 409 `NOTA_NAO_AUTORIZADA` ou 422 da Sefaz: **anote o status e o texto** (confere os fragmentos da FIS-05 §6.7) |
| 8 | `PUT` da numeração avançando 3 números; `GET` da numeração | 200; os 3 aparecem em `numerosParaInutilizar` (`SEM_REGISTRO`) |
| 9 | `curl -X POST "${H[@]}" $API/v2/fiscal/nfe/inutilizacao -d '{"cnpj":"'$CNPJ'","uf":"<UF do emitente de teste>","ambiente":2,"serie":1,"numeroInicial":<1º pulado>,"numeroFinal":<3º pulado>,"justificativa":"Numeros pulados no teste de homologacao"}'` (**N3**, irreversível) | **201** `codigoSefaz` 102 com protocolo; repetir → 200 `jaEstavaInutilizada: true`; o `GET` da numeração não lista mais os 3 |
| 9b | Inutilizar uma faixa que contém o número da nota do passo 2 | 409 `FAIXA_COM_NOTA_EMITIDA` (local, sem chamar a NotaBig) |
| 9c | Emitir com `numero` dentro da faixa inutilizada (ref nova) | 409 `NUMERO_JA_USADO` (local) |
| 10 | Reconciliação ligada (preparação 2) com uma nota parada em `PROCESSANDO` ou `ENVIANDO` há mais que a idade mínima | Na execução seguinte (a cada 10 min) a nota fecha; o log tem **uma** linha "reconciliação de notas pendentes terminou" só com contagens. Depois **desligue** (`false`) e recarregue: o log diz "DESLIGADA" e a agenda some |
| 11 | Respostas e log da sessão | Nenhum campo `snake_case`; nenhum 501; erros com `detalhes` `null` ou lista de campos. No log: nenhum token, chave de teste, justificativa, correção, byte de arquivo, nome de arquivo, XML ou CNPJ inteiro (só `11**********81`) |

O prazo de cancelamento (501) não dá para provocar em homologação sem esperar o prazo da Sefaz: fica coberto só pelos testes sem rede.

