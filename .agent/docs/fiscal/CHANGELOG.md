# Fiscal — Histórico de alterações

> Acumulado, mais recente no topo. Uma entrada por spec concluída (ou por mudança de comportamento na trilha leve). Skill `doc` §7.2.

## 2026-12-15 — FIS-11 Produção: emitir NF-e de verdade pela NotaBig e portões da virada revistos

**Módulos afetados:** fiscal; `plataforma/config` (validação e uma trava de boot)
**Onde:** apps/api, docs/, infra/nginx/README.md (só texto; nenhum `.conf`)
**Estado:** pronta no código. A produção liga pela **configuração** no deploy (`FISCAL_AMBIENTES_LIBERADOS=1`); a virada do `/erp/fiscal/` no nginx é do usuário, depois da verificação do roteiro.

### Adicionado
- **`FISCAL_AMBIENTES_LIBERADOS=1`** (só produção), além de `2` e `1,2`.
- **Trava de boot:** produção liberada com `NOTABIG_CHAVE_TESTE` preenchida → a API nova não sobe (configuração misturada).
- **Tarefa `fiscal.vigiar-token-da-notabig`** (todo dia às 08h15, liga sozinha quando a NotaBig está configurada): escreve no log se o token vence em breve (ou venceu) e se faltar alguma das 6 permissões que a emissão usa. Nunca lança erro.
- **Roteiro de produção** no `infra/nginx/README.md` §"Fiscal": variáveis, verificação depois do deploy, primeira nota controlada e troca do token.

### Alterado
- **Mensagem do `409 AMBIENTE_NAO_LIBERADO`:** montada pela lista liberada. Com só homologação, a frase é a de sempre; com só produção: "Esta plataforma não emite no ambiente 2 (homologação) agora. Ambientes liberados: 1 (produção)." O código e o status não mudam.
- **Portões da virada (ADR-003 Revisão 1, decisão do usuário):** saem FIS-10 (cotas arquivadas: franquia e consumo seguem em 503 e o excedente não é cobrado), FIS-12 (numeração e certificados já preparados) e Portão A.

### Verificação (2026-12-15)
- `npm run test:api` com PostgreSQL local descartável: **108 arquivos, 1193 testes verdes** (16 novos); `typecheck`, `fronteiras` (361 módulos, 0 violações) e `openapi:conferir` limpos.
- **Não verificado:** emissão em produção de verdade e a virada (do usuário).

## 2026-12-15 — FIS-13 Ponte `legado-erp` do fiscal: todo o `/erp/fiscal/*` na plataforma nova, NF-e pela NotaBig

**Módulos afetados:** fiscal; legado-erp (controllers e tradução novos); `plataforma/config` (uma variável)
**Onde:** apps/api, docs/, infra/nginx/README.md (só texto; nenhum `.conf`)
**Estado:** construída e testada, **desligada**: o nginx ainda manda `/erp/fiscal/` ao legado. A virada espera a FIS-10, 11 e 12 e é do usuário.

### Adicionado
- **Adaptador `legado-erp/fiscal`:** `POST nfe/emitir`, `GET nfe/consultar`, `POST nfe/cancelar`, `POST nfe/inutilizar`, `POST nfe/carta-correcao`, `GET config`, `POST certificado`, `POST ativacao`, `POST csc` (501), `GET nfe/arquivo/{assinatura}` (link assinado) e os `501` de `nfce/*` e `nfse/*`; `franquia` e `nfe/consumo` respondem 503 até a FIS-10. Mesmo formato do legado (sem `{ data }`, erro `{ statusCode, path, message, codigo? }`); o contrato está em `docs/erp-fiscal-contrato.md`.
- **Casos de uso** (`index.ts` do fiscal): `EmitirParaOErpAntigo` (idempotência por `X-Idempotency-Key` → CNPJ da ficha → duplicidade em 1 h → `EmitirNota`; a rejeição e a denegação voltam como nota), `InutilizarParaOErpAntigo`, `CorrigirParaOErpAntigo`, `ConsultarConfigDoErpAntigo`, `EnviarCertificadoDoErp`, `AtivarEmissaoDoErp`, `AssinarUrlDeArquivo` (HMAC-SHA256, 24 h). Domínio: `assinatura-da-nota` (mesmo hash do legado).
- **Banco (schema `fiscal`, migração `20261214191514_fiscal_ponte_do_erp`):** `idempotencia_do_erp` e `assinatura_da_nota`.
- **Exceção de escrita registrada (ADR-003, decisão 4):** `infra/legado/ficha-fiscal-sql.ts`, o único arquivo que escreve no `public`, só `certificadoStatus`, `certificadoVencimento`, `cscConfigurado = false` (UPDATE) e o INSERT da ficha na ativação. Some na FIS-12.
- **Configuração:** `FISCAL_URL_ASSINADA_SEGREDO` (nome no `.env.example`, sem valor). **Com a NotaBig configurada e o segredo faltando (ou com menos de 32 caracteres), a API nova não sobe.**
- Gravações do legado: 55 cenários com a Focus simulada (`legado-erp/testes/contrato/fiscal/`); o adaptador responde a todas.

### Decisões
- **`uf` obrigatória na inutilização** (única mudança de contrato; o ERP será atualizado): 400 `Estrutura JSON inválida` com `{ campo: "uf" }`.
- Sem repasse ao legado e sem janela de transição: notas da Focus respondem "não encontrada" depois da virada. O `numero` do ERP é descartado.
- Todo código de erro do fiscal novo tem tradução para o ERP antigo; nenhum vaza (teste `fiscal-legado-erp-codigos.test.ts`).

### Verificação (2026-12-15)
- `typecheck`, `fronteiras` (359 módulos, 0 violações) e `openapi:conferir` limpos; `npm run test:api` com PostgreSQL local descartável: **107 arquivos, 1177 testes, todos verdes**.
- **Não verificado:** emissão real contra a NotaBig em homologação (do usuário, janela até 2026-12-19); a virada no nginx.

## 2026-12-14 — FIS-09 Interface do ERP no `/v2` (`/v2/erp/fiscal/*`) e padrão comum com o backup

**Módulos afetados:** fiscal; `plataforma/seguranca` (decorator novo); backup (só refatoração, nenhuma resposta muda)
**Onde:** apps/api, docs/

### Adicionado
- **Parte A, padrão único:** decorator `@LicencaDoErp()` (`{ licencaId, hwid }`, falha alto sem `@RotaDoErp()`); página `docs/erp-v2-padrao.md`; teste de conformidade `apps/api/testes/rotas-do-erp-padrao.test.ts` que quebra o CI se uma rota `/v2/erp/*` não for `@RotaDoErp()` (ou o contrário).
- **Parte B, 12 rotas `/v2/erp/fiscal/*`** (só NF-e, NotaBig, homologação): `GET config`; `POST nfe/conferir`; `POST nfe` (201/200); `GET nfe/{ref}`; `POST nfe/{ref}/cancelamento` e `/carta-correcao`; `POST nfe/inutilizacao`; `GET nfe/{ref}/xml`, `/danfe`, `/cancelamento/xml`, `/carta-correcao/{sequencia}/xml` e `/pdf`. O CNPJ vem da ficha da licença, nunca da URL; o corpo só é conferido (`CNPJ_DIFERENTE_DA_LICENCA` 403, `AMBIENTE_DIFERENTE_DA_FICHA` 409) antes de qualquer chamada à NotaBig.
- Domínio `direito-fiscal` (status, vencimento, módulo `NFE`, ficha), porta `LicencasDoFiscal` e o adaptador `infra/legado/licencas-do-fiscal-sql.ts` (**só leitura**, o único arquivo do fiscal que lê tabelas da licença), `ResolverEmitente`, `ConsultarConfigFiscal` (sem chamar a NotaBig) e `ErpFiscalGuard` (máquina revogada → 401 `LICENCA_HWID_REVOGADO`, antes do pipe).
- Códigos novos: `LICENCA_<STATUS>`, `FISCAL_LICENCA_NAO_ENCONTRADA`, `MODULO_FISCAL_NAO_CONTRATADO`, `EMPRESA_FISCAL_NAO_CONFIGURADA`, `CNPJ_DIFERENTE_DA_LICENCA`, `AMBIENTE_DIFERENTE_DA_FICHA`.
- `openapi.json` regenerado (só acrescenta 12 rotas e 11 schemas).

### Alterado
- `erp-backups.controller.ts` usa `@LicencaDoErp()` no lugar da função `licencaDoToken` (uma conversão de nome `hwid` → `hwidDoToken`). Os 12 testes de rota do backup e as 50 gravações de contrato continuam verdes; o `openapi.json` do backup não mudou.
- Comentário de `Contexto.quem`: id do admin **ou** da licença.

### Decisões
- **Teste de conformidade fora do `src/`** (`apps/api/testes/`): a regra `plataforma-nao-conhece-modulos` barra qualquer arquivo de `src/plataforma/` de importar módulos (decisão do usuário; Revisão 1 da spec).
- **Módulos-base não contam** (decisão do usuário, spec ao pé da letra): diferença conhecida em relação ao legado (Revisão 3 da spec).
- O `numero` mandado pelo ERP na emissão é ignorado (a plataforma aloca).

### Verificação (2026-12-14)
- `typecheck`, `fronteiras` (320 módulos, 0 violações) e `openapi:conferir` limpos; `npm run test:api` com PostgreSQL local descartável: **95 arquivos, 902 testes, todos verdes**.
- **Não verificado:** `GET /v2/erp/fiscal/config` e uma emissão em homologação com token RS256 real (do usuário, janela até 2026-12-19).

## 2026-12-14 — Diagnóstico da resposta 2xx fora do formato (trilha leve)

**Módulos afetados:** fiscal
**Onde:** apps/api

### Corrigido
- Uma resposta de sucesso da NotaBig fora do formato esperado (relatado no `POST /v2/fiscal/nfe/conferir`) virava 503 `NOTABIG_RESPOSTA_INESPERADA` **sem nenhuma pista no log**: a linha da chamada dizia `SUCESSO` e os campos que falharam se perdiam. Agora sai uma linha de erro com o campo e o problema (`modelo: esperado number, veio string`), sem valores. Vale para todas as rotas do fiscal (`cliente-http.ts` `lerResposta`, `mapper-resposta.ts` `respostaForaDoFormato`).
- Testes: `emissor-notabig.test.ts` (2b) e `rotas-v2.test.ts` (conferência com 200 fora do formato).

## 2026-12-14 — Correção: corrida da mesma ref com a numeração semeada (achada no CI do PR #9)

**Módulos afetados:** fiscal
**Onde:** apps/api

### Corrigido
- Duas emissões **simultâneas** da mesma ref, com `numero` informado e o contador da série já semeado, davam 409 `NUMERO_JA_USADO` para a segunda (a trava `FOR UPDATE` a fazia ler o número já com a nota da primeira, que tem a mesma ref). Agora a segunda recebe 409 `REF_EM_PROCESSAMENTO`, como sem contador. Ajuste em `RegistroDeNotasPrisma.reservarNumeroECriar`; a versão em memória já se comportava assim.
- Testes de integração do fiscal limpam também `fiscal.numeracao` e `fiscal.inutilizacao` antes de cada teste: o banco de teste é o mesmo para todos os arquivos, e um contador deixado por outro arquivo mudava o caminho do teste 11 (a ordem dos arquivos no CI não é a da máquina local). Teste novo 11b cobre a corrida com o contador.

### Verificação (resultado real, 2026-12-14)
- Sem a correção, o 11b falha com o mesmo erro do CI; com ela, passa. `typecheck` sem erros, `fronteiras` sem violações, `openapi:conferir` em dia, `npm run test:api`: **86 arquivos, 825 testes, todos verdes**.

## 2026-12-14 — FIS-07 Numeração, inutilização e reconciliação (segunda série concluída)

**Módulos afetados:** fiscal (+ `plataforma/config` com 2 variáveis e uma migração do `apps/api`)
**Onde:** apps/api

### Adicionado
- **Numeração (parte a; U2 decidida pelo usuário: a plataforma aloca):** `GET` e `PUT /v2/fiscal/numeracao/{cnpj}` (só admin). Contador por série em `fiscal.numeracao`, semeado à mão (201 ao criar, 200 ao avançar, 409 `NUMERACAO_NAO_VOLTA`), com a lista de até 200 números sem nota para inutilizar (`haMaisNumeros`).
- `POST /v2/fiscal/nfe`: o campo `numero` passou a **opcional** (a conferência continua exigindo). Sem ele, o número sai do contador numa transação com `SELECT ... FOR UPDATE` que também cria o registro. Códigos novos: `NUMERACAO_NAO_INICIADA` (409 na emissão, 404 no `GET`), `NUMERACAO_ESGOTADA` (409); `NUMERO_JA_USADO` ganhou a conferência local (número abaixo do próximo que não está livre).
- **Inutilização (parte b):** `POST /v2/fiscal/nfe/inutilizacao` (só admin; 201/200), faixa de até 1000 números, `fiscal.inutilizacao` com a justificativa (D-9). Códigos novos: `FAIXA_COM_NOTA_EMITIDA`, `FAIXA_JA_INUTILIZADA_EM_PARTE`, `INUTILIZACAO_EM_PROCESSAMENTO` (409), `INUTILIZACAO_RECUSADA_PELA_SEFAZ`, `INUTILIZACAO_RECUSADA_PELA_NOTABIG` (422). 563/206 = já inutilizada (200). A faixa que passa do próximo número empurra o contador antes da chamada.
- **Reconciliação (parte c):** tarefa `fiscal.reconciliar-notas-pendentes` no pg-boss (a cada 10 min), **desligada por padrão**: pré-voo `GET /eu`, até 20 notas `ENVIANDO`/`PROCESSANDO` paradas há mais que a idade mínima, 3 s entre consultas; para no 429, na credencial recusada ou em 3 sem resposta seguidos; 404 numa `ENVIANDO` antiga vira `RECUSADA` (`NOTA_NAO_CHEGOU_A_NOTABIG`). Nunca reenvia nota.
- Variáveis (só os nomes no `.env.example`): `FISCAL_RECONCILIACAO_ATIVA` (padrão `false`) e `FISCAL_RECONCILIACAO_IDADE_MINIMA_MINUTOS` (padrão 15, mínimo 5, maior que `NOTABIG_TIMEOUT_MS`, senão a API não sobe).
- Migração `20261213182910_fiscal_numeracao_inutilizacao`: `fiscal.numeracao`, `fiscal.inutilizacao` e dois índices não únicos em `fiscal.nota`. Nada no `public`.

### Alterado
- `ConfirmarNota` grava de forma **condicional** (`atualizadaEm` como versão, D-12): uma resposta velha nunca rebaixa a nota que a consulta manual acabou de gravar. Vale para emissão, consulta, eventos e a tarefa.
- Mensagem de `NUMERO_JA_USADO`/`NUMERO_INUTILIZADO` vinda da Sefaz (539/206): oferece enviar sem o campo `numero`. O código não mudou.
- `criarEnviando` saiu da porta `RegistroDeNotas` (substituído por `reservarNumeroECriar`). Notas de revisão: FIS-01 (Revisão 6), FIS-03 (Revisão 5), FIS-04 (Revisão 5).

### Verificação (resultado real, 2026-12-14)
- `npm run typecheck --workspace=apps/api`: sem erros. `npm run fronteiras`: sem violações (298 módulos). `npm run openapi:conferir`: em dia (16 operações do fiscal no `openapi.json`).
- `npm run test:api` com PostgreSQL local descartável: **86 arquivos, 824 testes, todos verdes** (eram 625 antes da série). Inclui 20 emissões simultâneas com números distintos e consecutivos, a corrida da mesma ref, a corrida reconciliação × consulta manual com barreira, a agenda no pg-boss real e a precisão do `atualizadaEm`.
- `npm run mutacao --workspace=apps/api -- backup`: 32 de 32 mutantes pegos (não há conjunto de mutação para o fiscal).
- **Não verificado:** teste real em homologação (roteiro no [ROTEIRO](../../specs/fiscal/ROTEIRO-IMPLEMENTACAO.md) §7.7), do usuário; a parte b depende da N3 (`nfe:inutilizar`).

## 2026-12-13 — FIS-06 parte B (arquivos dos eventos) — FIS-06 concluída

**Módulos afetados:** fiscal
**Onde:** apps/api

### Adicionado
- `GET /v2/fiscal/nfe/{ref}/cancelamento/xml?cnpj=`, `GET /v2/fiscal/nfe/{ref}/carta-correcao/{sequencia}/xml?cnpj=` e `.../pdf?cnpj=` (só admin): o XML do cancelamento e o XML/PDF de cada carta, pelo mesmo proxy da parte A (bytes sem alteração, sem envelope, limite de 10 MB). A `sequencia` vem do caminho e é conferida (inteiro de 1 a 20; `0`, `21`, `abc`, `1.5` → 422 sem chamar).
- 404 vira `CANCELAMENTO_NAO_ENCONTRADO` ou `CARTA_NAO_ENCONTRADA` (com a sequência na mensagem); 409 vira `EVENTO_SEM_COMPROVANTE`.
- OpenAPI: as 3 rotas com `application/xml`/`application/pdf` no 200 e os erros em JSON.

### Verificação
- `rotas-v2-arquivos.test.ts` (parte B): bytes iguais por sha256, cabeçalhos, caminhos e `Accept` na NotaBig, 404/409/500/502, conteúdo estranho, sequência inválida, 401/403.
- **Não verificado:** teste real (precisa de uma nota cancelada e de uma carta registrada em homologação: FIS-05 + N3).

## 2026-12-13 — FIS-05 Eventos da nota (cancelamento e carta de correção) e FIS-06 parte A (XML e DANFE)

**Módulos afetados:** fiscal (e uma migração do `apps/api`; `apps/api/vitest.config.ts` só na configuração de teste)
**Onde:** apps/api

### Adicionado
- `POST /v2/fiscal/nfe/{ref}/cancelamento` (só admin): cancela a NF-e autorizada pela NotaBig. **200** (ação sobre a nota que já existe, D-6) com a nota (campos **da autorização**), `jaEstavaCancelada` e `cancelamento` (código, motivo e protocolo **do evento**); `registro` e `evento` com `FISCAL_ANEXAR_REGISTRO=true`. A nota passa a `CANCELADA` no nosso registro.
- `POST /v2/fiscal/nfe/{ref}/carta-correcao` (só admin): carta de correção (só NF-e). **200** com `cartaDeCorrecao` (`sequencia` quando a NotaBig informa, DV-41). Repetir com o **mesmo** texto uma carta que ficou sem resposta é reenvio; texto diferente nesse caso → 409 `CARTA_ANTERIOR_SEM_RESPOSTA` (D-4).
- Tabela `fiscal.evento_da_nota` (migração `20261213181254_fiscal_evento_da_nota`): um cancelamento por nota e uma linha por carta, "registrar antes, confirmar depois". Guarda **só o sha256** da justificativa/correção, nunca o texto (D-3).
- Códigos novos: `PRAZO_DE_CANCELAMENTO_ENCERRADO` (409; o 501 da Sefaz e o HTTP 501 da NotaBig — a plataforma nunca responde 501), `CANCELAMENTO_RECUSADO_PELA_SEFAZ` (422), `CARTA_RECUSADA_PELA_SEFAZ` (422), `CARTA_NAO_PERMITIDA_NO_CUPOM` (409), `LIMITE_DE_CARTAS_ATINGIDO` (409), `CARTA_ANTERIOR_SEM_RESPOSTA` (409), `NOTA_NAO_AUTORIZADA` (409), `EVENTO_RECUSADO_PELA_NOTABIG` (422), `EVENTO_EM_PROCESSAMENTO` (409). Tabela única `REJEICOES_DE_EVENTO` em `dominio/erros.ts` (501 e 784).
- `GET /v2/fiscal/nfe/{ref}/xml?cnpj=` e `/danfe?cnpj=` (FIS-06 parte A, só admin): a plataforma pede o arquivo à NotaBig com o token dela e devolve **os bytes sem alteração**, sem envelope `{ data }` (`@Res()` no módulo, D-3), com `Content-Type` fixo por rota, `Content-Disposition` (nome seguro), `Cache-Control: no-store` e `nosniff`. Limite de 10 MB (D-4). Códigos novos: `NOTA_SEM_ARQUIVO_AUTORIZADO` (409), `NOTABIG_ARQUIVO_CORROMPIDO` (503, o 500 do sha256), e — para a parte B — `CANCELAMENTO_NAO_ENCONTRADO`, `CARTA_NAO_ENCONTRADA` (404) e `EVENTO_SEM_COMPROVANTE` (409).

### Alterado
- Cliente HTTP da NotaBig: `statusDevolvidos` (5xx que a rota sabe ler: `[501]` no cancelamento, `[500]` nos arquivos) e método `baixar` (bytes, limite, Accept por rota). Sem a lista, um 5xx continua `INCERTO` (nada mudou nas rotas antigas). Notas de revisão na FIS-01 (Revisão 5) e na FIS-04 (Revisão 4: `CANCELADA` nasce também do cancelamento).
- OpenAPI: 4 rotas novas, com os erros documentados (401, 404, 409, 422, 429, 503 e o 403 do guard). As rotas antigas não mudaram (o `openapi.json` só ganhou linhas).
- Testes de integração rodam **um arquivo por vez** (`fileParallelism: false` no projeto `integracao`): os arquivos do fiscal dividem o mesmo banco descartável.

### Verificação (sem rede; NotaBig falsa e portas em memória)
- Unidade, contrato e rotas: integridade binária por sha256 (300 KB com os 256 valores de byte), corte do envio acima de 10 MB (com e sem `Content-Length`), tempo esgotado no meio do arquivo, 501 nos dois formatos, varredura do log (sem justificativa, correção, bytes, nome de arquivo, token, chave de teste ou CNPJ inteiro).
- Integração (PostgreSQL local descartável): repositório dos eventos, FK `RESTRICT`, corrida de dois cancelamentos simultâneos com barreira (uma linha, uma chamada).
- **Não verificado:** teste real em homologação (do usuário). A parte A da FIS-06 já dá para testar (o token tem `nfe:consultar`); a FIS-05 depende da **N3** (`nfe:cancelar` e `nfe:corrigir`). Cancelamento e carta em homologação são **irreversíveis** para aquela nota.

## 2026-12-13 — Segunda série planejada (FIS-05 a FIS-07, só documentos)

**Módulos afetados:** fiscal (só `.agent/`)
**Onde:** docs

- Escritas, em **Backlog**, a partir do OpenAPI oficial da NotaBig (cópia de referência com dados fictícios na `feat/plataforma`): [FIS-05](../../specs/fiscal/completed/SPEC-05-EVENTOS-DA-NOTA-FISCAL.md) (cancelamento e carta de correção, tabela `fiscal.evento_da_nota`), [FIS-06](../../specs/fiscal/completed/SPEC-06-ARQUIVOS-DA-NOTA-FISCAL.md) (XML e PDF por proxy autenticado, sem tabela) e [FIS-07](../../specs/fiscal/completed/SPEC-07-NUMERACAO-E-INTEGRIDADE-FISCAL.md) (contador de números, inutilização e tarefa de reconciliação).
- **Nenhum código, migração ou teste** foi criado; nenhum comportamento mudou. As migrações estão só descritas.
- A FIS-07 adota "a plataforma aloca o número" como **premissa pendente** da decisão U2 do usuário (DV-47).
- Divergências novas DV-40 a DV-54 no [README das specs](../../specs/fiscal/README.md#7-divergências-e-lacunas-encontradas); perguntas novas à NotaBig N11 a N18 (§12 de cada spec). Nenhuma spec concluída foi editada: as contradições com a FIS-04 (U2, mensagem do A2, `ConfirmarNota`) estão listadas como notas de revisão a aplicar na implementação (FIS-07 §8, DV-48).
- README das specs (mapa, FIS-08 a FIS-12 planejadas, rotas, divergências) e [roteiro](../../specs/fiscal/ROTEIRO-IMPLEMENTACAO.md) §7 (ordem 06 A → 05 → 06 B → 07 c → 07 b → 07 a e verificação final) atualizados.

## 2026-12-13 — Ajustes pós-teste em homologação (A1 a A5)

**Módulos afetados:** fiscal (e `package.json` da raiz, só no A1)
**Onde:** apps/api, docs

> Trilha leve. Ajustes que apareceram ao testar o módulo à mão no Render (só homologação). Cada um é um commit.

### A1 — Migração do sistema novo no build do Render
- `build:render` (raiz) passou a rodar `npm run prisma:migrar --workspace=apps/api` **depois** do `db:migrar` e **antes** do `db:seed-admin`. Antes, só o legado era migrado: o schema `fiscal` nunca existia no Render e `POST /v2/fiscal/nfe` dava 500 `The table fiscal.nota does not exist`.
- `npm run build` e `infra/deploy.sh` **não mudaram** (a VPS já migra o sistema novo).
- No Render, o `apps/api/prisma.config.ts` usa a `DATABASE_URL` exportada no ambiente da build (não existe `apps/api/.env` lá; a variável exportada vence). Registrado em `docs/seed-admin-render.md`.

### A2 — Rejeições 539 e 206 da Sefaz viram erro de número queimado
- Rejeição da Sefaz com `codigoSefaz` **539** (número já usado com outra chave) → **409 `NUMERO_JA_USADO`**; **206** (NF-e já inutilizada) → **409 `NUMERO_INUTILIZADO`** (código novo). Antes os dois eram 422 `NOTA_REJEITADA_PELA_SEFAZ`, que orientava "reenvie com a mesma ref e o mesmo número" (o que nunca funcionaria).
- A mensagem manda usar **outro número e uma ref nova** (a mesma ref com outro número dá `REF_JA_USADA_COM_OUTRO_NUMERO`) e diz que a nota anterior ficou registrada como rejeitada. O registro continua `REJEITADA` com código e motivo (`ConfirmarNota` não mudou).
- A regra está num só lugar: tabela `REJEICOES_COM_NUMERO_QUEIMADO` e função `traduzirRejeicaoDaSefaz` em `dominio/erros.ts`. Os outros códigos seguem 422 `NOTA_REJEITADA_PELA_SEFAZ`.
- Contrato `/v2`: **acrescenta** um código (`NUMERO_INUTILIZADO`) e muda o status/código das respostas de 539 e 206 (de 422 para 409). Nenhum cliente (ERP ou painel) consome a rota ainda; mudança aprovada pelo usuário no pedido do ajuste.
- **Ponto em aberto (não implementado):** o código **204** (duplicidade de NF-e com chave de acesso **idêntica**) pode precisar do mesmo tratamento. Falta saber como a NotaBig devolve esse caso (nota nova ou a mesma nota?) antes de decidir se vira `NUMERO_JA_USADO` ou "nota já existe".
- Spec FIS-04: Revisão 3, tabelas §4.3 e §4.4 e critério 5.

### A3 — DV-35: o guard de admin do `/v2` passa a conferir o papel
- `@RotaDoAdmin()` exige `role === 'ADMIN'` (o `tipoUsuario` do login do legado). Token válido sem esse papel → **403 `SEM_PERMISSAO`** (novo código); token inválido ou ausente segue **401 `NAO_AUTENTICADO`**. Antes, qualquer token válido do painel passava. O código mora em `plataforma/seguranca` (a PLAT-04 tinha deixado `@Roles` de fora; nota de revisão na PLAT-04).
- **Comportamento muda em TODAS as rotas que usam `@RotaDoAdmin()`** (12): as **6 do fiscal** (`GET /v2/fiscal/eu`, `POST` e `GET /v2/fiscal/certificados`, `POST /v2/fiscal/nfe/conferir`, `POST /v2/fiscal/nfe`, `GET /v2/fiscal/nfe/{ref}`), as **3 do backup no `/v2`** (`GET /v2/backups`, `.../{licencaId}/eventos`, `POST .../{licencaId}/downloads`) e as **3 rotas antigas do backup** no `legado-erp` (`GET /backups`, `.../eventos`, `POST .../url-download`). Nas antigas, o 403 sai no formato antigo, com a mesma mensagem do `RolesGuard` do legado, e o `codigo` a mais (acréscimo); o legado já exigia `ADMIN` nessas rotas, então o comportamento fica igual ao dele.
- Impacto: o painel só tem usuários `ADMIN`, então ninguém perde acesso. O ERP não chama estas rotas (usam o token da licença).
- Testes: tokens falsos do apoio (`tokenDoAdmin`) já traziam `role: 'ADMIN'` (os testes de backup e de contrato seguiram verdes sem mudança); `tokenDoAdmin` ganhou o parâmetro do papel. Novos: 403 nas 6 rotas do fiscal, nas 3 do backup, no formato antigo e no guard (papel `CLIENTE`, `admin` em minúsculas e token sem papel).
- OpenAPI: resposta `403` nas 9 rotas `/v2`. FIS-01: critério 14 "verificado" (Revisão 4), FIS-02 critério 8 e FIS-03 critério 9 também. README: DV-35 Resolvido.

### A4 — Conferência aceita `itens` como número ou lista (DV-37)
- O OpenAPI oficial da NotaBig diz que `Conferencia.itens` é um inteiro; o código tratava como lista. Agora `lerConferencia` aceita os dois: lista (como antes) ou inteiro, que vira `itens: []` na resposta (o contrato da plataforma não muda). Sem isso, uma conferência aprovada com inteiro viraria 503 `NOTABIG_RESPOSTA_INESPERADA`.
- A quantidade de itens do inteiro não é repassada. `totais`, `chave`, `xml`, `confere` e `modelo` não mudaram.
- Testes dos dois formatos (`mapper-resposta.test.ts` e `rotas-v2.test.ts`). FIS-03 Revisão 3; README: DV-37.

### A5 — Documentação com os campos reais do item
- O único exemplo de **corpo de requisição** de nota nos docs (FIS-03 §4.1) foi reescrito com os campos reais do OpenAPI da NotaBig: item completo com `ncm` (não `codigo_ncm`), emitente MEI (CRT 4: `icms_origem 0`, CSOSN `"102"`, PIS/COFINS CST `"49"` zerados, sem `ibs_cbs_*`), sem `data_emissao`, `cidade` no endereço, `indicador_ie` no destinatário, CNPJ/IE/número/CEP em texto e `ref` com prefixo `andre-`. Nota curta com a lista de campos do item no plano `09` §4.1.
- Só exemplos de documentação: nenhuma lógica, teste, fixture de resposta ou validação mudou. Dados fictícios (CNPJ `11222333000181`, "Empresa Teste Ltda"); nenhum dado real do emitente de homologação foi escrito.
- `codigo_ncm` só aparece no mapper da Focus do legado (`apps/server`, código congelado), que não foi tocado. FIS-03 Revisão 4.
- **Não verificado:** os tipos de `cfop` (texto) e `valor_unitario_comercial` (número) no exemplo vêm do pedido, não do OpenAPI oficial (fora do repositório).

## 2026-12-12 — FIS-04 Emissão, consulta e tabela `fiscal.nota`

**Módulos afetados:** fiscal (e a primeira migração do `apps/api`)
**Onde:** apps/api

### Adicionado
- `POST /v2/fiscal/nfe` (só admin): emite a NF-e na NotaBig. **201** quando cria o registro, **200** quando ele já existia; `situacao` em maiúsculas (`AUTORIZADA`, `PROCESSANDO`...), `orientacao` com `PROCESSANDO` e `registro` com `FISCAL_ANEXAR_REGISTRO=true`.
- `GET /v2/fiscal/nfe/{ref}?cnpj=` (só admin): consulta a nota e atualiza o registro (nunca cria).
- Tabela `fiscal.nota` (enum `SituacaoDaNota`, índice único `(cnpj_emitente, ref)`) e a **primeira migração** do `apps/api` (`20261212164442_fiscal_nota`): só o schema `fiscal`, nada no `public`.
- "Registrar antes, confirmar depois": `ENVIANDO` gravado antes da chamada; transições sem regressão (`dominio/nota.ts`); `ConfirmarNota` como única entrada do resultado no registro; corrida da mesma `ref` resolvida pelo banco (409 `REF_EM_PROCESSAMENTO`, sem chamar a NotaBig).
- Erros da emissão: `NOTA_REJEITADA_PELA_SEFAZ` (422), `NOTA_DENEGADA_PELA_SEFAZ`, `NUMERO_JA_USADO`, `EMITENTE_SEM_CERTIFICADO`, `AMBIENTE_NAO_LIBERADO`, `REF_EM_PROCESSAMENTO`, `REF_JA_USADA_COM_OUTRO_NUMERO` (409) e `NOTA_NAO_ENCONTRADA` (404 na consulta).
- Porta `Diario` (pino) para os avisos dos casos de uso; `RegistroDeNotasPrisma` e versões em memória.

### Alterado
- `mascararCnpj` mudou para `dominio/cnpj.ts` (o cliente HTTP importa de lá).
- O 422 `camada: "sefaz"` sem nota legível passou a ser `INCERTO` (a FIS-03 só marcava a camada).

### Decisões
- Revisão 2 da spec. Premissas a conferir no teste real: fragmentos de texto dos 422 (DV-26) e onde a nota vem no 422 da Sefaz (DV-36).

## 2026-12-12 — FIS-02 Certificado A1 (enviar e conferir)

**Módulos afetados:** fiscal
**Onde:** apps/api

### Adicionado
- `POST /v2/fiscal/certificados` (201) e `GET /v2/fiscal/certificados/{cnpj}` (200), só admin: enviam o `.pfx` ao cofre da NotaBig e conferem o certificado ativo. Resposta em `camelCase` (`validoAte`, `venceEmDias`...) com `aviso` de vencimento; o arquivo e a senha nunca voltam.
- Validação antes de chamar a NotaBig: CNPJ de 14 dígitos em texto, base64 válido, arquivo de até 51.200 bytes, senha de 1 a 256 caracteres.
- Erros próprios: 422 `CERTIFICADO_RECUSADO` (texto da NotaBig e os `errors` dela em `detalhes`) e 404 `CERTIFICADO_NAO_ENCONTRADO`. Tempo esgotado no envio manda consultar antes de reenviar.
- Classe `Segredo` (o certificado e a senha nunca aparecem em `console.log`, `JSON.stringify` nem em texto); porta `CofreDeCertificados`, adaptador `CofreNotabig` e versão em memória.

### Alterado
- Cliente HTTP da NotaBig: campo opcional `extrasDaResposta` para a linha de log levar `validoAte` no sucesso e `possivelChaveDeTeste` num 404.

### Decisões
- Revisão 2 da spec. Critério 10 (teste real) depende de N3 e N10.

## 2026-12-12 — FIS-03 Conferência da nota (`POST /v2/fiscal/nfe/conferir`)

**Módulos afetados:** fiscal
**Onde:** apps/api

### Adicionado
- `POST /v2/fiscal/nfe/conferir` (só admin, 200): a NotaBig confere a NF-e **sem emitir** (não grava, não reserva número, não vai à Sefaz). Resposta em `camelCase`, inclusive as chaves de `itens` e `totais`.
- Formato do pedido de nota (entrada no formato da NotaBig), com todos os problemas na mesma resposta 422 `ENTRADA_INVALIDA`: CNPJ, IE, CEP e número do endereço como **texto**, `ambiente` 1/2, `modelo` 55/65, `numero`/`serie` inteiros, presença dos campos obrigatórios, destinatário obrigatório na NF-e. Campos extras passam sem alteração.
- Travas antes de chamar a NotaBig: 409 `MODELO_NAO_LIBERADO` (NFC-e ainda não) e 409 `AMBIENTE_NAO_LIBERADO` (fora de `FISCAL_AMBIENTES_LIBERADOS`).
- Recusa da NotaBig em três códigos (422): `NOTA_RECUSADA_NA_CONTA`, `NOTA_RECUSADA_NAS_REGRAS` e `NOTA_RECUSADA_NA_CONFERENCIA`, com a lista de campos em `detalhes`.
- Porta `EmissorFiscal` (`conferir`), adaptador `EmissorNotabig` e versão em memória.

### Decisões
- Revisão 2 da spec: mensagens não fixadas pela §6.5, schema como função para a FIS-04, sem linha extra de `error` no log da conferência. Premissas DV-14, 20, 32 e 34 seguem abertas até o teste real.

## 2026-12-12 — FIS-01 Base do módulo fiscal (NotaBig) e base Prisma do `apps/api`

**Módulos afetados:** fiscal (nasce aqui), plataforma (config, banco), backup (divide a base Prisma)
**Onde:** apps/api, `.github/workflows/api.yml`, `infra/deploy.sh`, `CLAUDE.md`

### Adicionado
- Módulo `apps/api/src/modulos/fiscal/` com `GET /v2/fiscal/eu` (só admin): de quem é o token da NotaBig, **todas** as permissões, `tokenVenceEm` e `aviso` (texto quando faltam 30 dias ou menos; senão `null`). Resposta em `camelCase`, schema fechado.
- Configuração `NOTABIG_URL_BASE`, `NOTABIG_TOKEN`, `NOTABIG_CHAVE_TESTE`, `NOTABIG_TIMEOUT_MS` (30000), `FISCAL_AMBIENTES_LIBERADOS` (`2`), `FISCAL_AVISO_VENCIMENTO_DIAS` (30) e `FISCAL_ANEXAR_REGISTRO` (`false`). Sem URL e token, as rotas respondem 503 `NOTABIG_NAO_CONFIGURADA`; só um dos dois derruba o boot.
- Cliente HTTP da NotaBig (`fetch` do Node): cabeçalhos, `X-Request-Id` em UUID (o `$request_id` do nginx ganha os hífens), tempo máximo, 429 com `Retry-After`, **sem retentativa**, uma linha de log por chamada (sem token, chave, corpo nem CNPJ inteiro).
- Tradução comum dos erros: `NOTABIG_CREDENCIAL_RECUSADA`, `NOTABIG_SEM_PERMISSAO`, `NOTABIG_CONFIGURACAO_INVALIDA`, `NOTABIG_LIMITE_DE_PEDIDOS`, `NOTABIG_SEM_RESPOSTA` e `NOTABIG_RESPOSTA_INESPERADA`, todos com `detalhes: null`.
- Base Prisma do `apps/api`: `prisma`, `@prisma/client` e `@prisma/adapter-pg` 7.8.0; `prisma.config.ts` (só `DATABASE_URL`; tabela de migrações no schema `api_migracoes`); `schema.prisma` com o schema `fiscal` e sem model; `ClienteDoPrisma` (pool próprio de 5 conexões); scripts `prisma:gerar` e `prisma:migrar`; passo no CI; `prisma:migrar` no `deploy.sh`; migrações do `apps/api` no banco descartável dos testes; regra de fronteira `prisma-so-na-infra`.

### Decisões
- Ajustes da implementação (nenhum muda o escopo) na Revisão 3 da spec: `importFileExtension = "js"` no gerador, `requisicaoId` no `Contexto`, regra `prisma-so-na-infra` só para código de produção, client gerado fora da varredura de ciclos.
- DV-35: o guard de admin do `/v2` não confere papel; o 403 "não admin" do critério 14 ficou não verificado e é decisão do usuário (a plataforma não foi alterada).
