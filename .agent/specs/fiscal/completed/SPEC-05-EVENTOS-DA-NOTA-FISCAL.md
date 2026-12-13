# Fiscal 05 — Eventos da nota: cancelamento e carta de correção

| Campo        | Valor |
|--------------|-------|
| Status       | Concluída (2026-12-13) |
| Lugar        | Sistema novo (`apps/api/prisma/`, `apps/api/src/modulos/fiscal/`) |
| Fase         | 3 · Fiscal, construção antecipada ([ADR-001 do fiscal](../../../docs/fiscal/adr/ADR-001-CONSTRUIR-ANTES-DAS-FASES-1-E-2.md), aceita em 2026-12-12) |
| Dependências | [FIS-01](./SPEC-01-BASE-FISCAL.md) (cliente, erros comuns, base Prisma) e [FIS-04](./SPEC-04-EMISSAO-CONSULTA-FISCAL.md) (tabela `fiscal.nota`, `ConfirmarNota`, transições). Premissa: os ajustes A1 a A5 de 2026-12-13 ([CHANGELOG](../../../docs/fiscal/CHANGELOG.md)) já estão na branch. Para o teste real: **N3** (permissões `nfe:cancelar` e `nfe:corrigir` no token de teste) |
| Bloqueia     | [FIS-06](../SPEC-06-ARQUIVOS-DA-NOTA-FISCAL.md) **parte B** (arquivos de eventos), só na verificação real |
| Referência   | OpenAPI da NotaBig (cópia de referência com dados fictícios em `docs/fiscal-v2/notabig-openapi-referencia.yml` da `feat/plataforma`): `POST /nfe/{ref}/cancelamento`, `POST /nfe/{ref}/carta-correcao`, schemas `PedidoCancelamento`, `NotaCancelada`, `PedidoCartaCorrecao`, `NotaCartaCorrecao`, `Evento`, `RecusaSefaz`; plano [`09`](../../../../docs/fiscal-v2/09-plano-primeira-entrega-notabig.md) §6; [`10`](../../../../docs/fiscal-v2/10-pendencias-e-divergencias-notabig.md) §1.2 (P10) e §4 (N1, N3); regra [`api-contract`](../../../rules/api-contract.md); skill [`migration`](../../../skills/migration/SKILL.md) |

> **Revisão 1 (2026-12-13) — implementação (decisões aprovadas pelo usuário; desvios registrados aqui em vez de edição silenciosa):**
> - **Aprovadas** as decisões D-1 a D-10 (em especial **D-3**: guardar só o hash do texto; **D-6**: 200 em vez de 201).
> - **Migração:** `apps/api/prisma/migrations/20261213181254_fiscal_evento_da_nota/` (gerada com `migrate dev --create-only` em banco descartável e revisada: só os dois `CREATE TYPE`, o `CREATE TABLE`, os dois índices e a FK `ON DELETE RESTRICT`; nada no `public`, nenhum `ALTER` em `fiscal.nota`). Comentário de cabeçalho acrescentado.
> - **`hashDoTexto` em `aplicacao/hash-do-texto.ts`** (não em `dominio/evento.ts`): o dependency-cruiser **recusa** `node:crypto` no domínio (conferido com um arquivo de prova). É a alternativa que a própria §6.1 previa.
> - **Arquivo novo fora da lista da §3:** `aplicacao/resultado-do-evento.ts` (classe `ResultadoDoEvento`), a parte comum que aplica o resultado ao registro do evento (coluna "Evento" da §4.3) para o cancelamento e a carta. Arquivo de apoio do próprio módulo.
> - **`REJEICOES_DE_EVENTO`** guarda, por código, o tipo de evento e a **função** que monta o erro (em vez do nome do código), para a mensagem do 501 levar o motivo da Sefaz. Comportamento igual ao da §6.7.
> - **HTTP 501 da NotaBig:** evento `RECUSADO` com `codigoSefaz: '501'` e `motivo: 'PRAZO_DE_CANCELAMENTO_ENCERRADO'` (a §4.3 só fixava o motivo).
> - **409 "ref em mais de um CNPJ":** a §4.3 manda a linha sair em `error` e a §6.11 diz `aviso` no `Diario`. Escolhido o mais visível: `Diario.erro`.
> - **`EVENTO_EM_PROCESSAMENTO`:** a spec não trazia o texto; mensagem: "Outro pedido deste evento para esta nota está sendo processado agora. Repita em alguns segundos."
> - **OpenAPI:** as duas rotas documentam também os erros (401, 404, 409, 422, 429, 503; o 403 vem do guard) pelo atalho `http/respostas-de-erro.ts` (criado na FIS-06 parte A). O recorte `camposDaNota` em `esquemas.ts` não mudou nada da emissão nem da consulta (o `openapi.json` só ganhou linhas).
> - **Testes:** o contrato com a NotaBig (adaptador, cliente e mappers dos eventos) ficou num arquivo próprio, `eventos-notabig.test.ts`, com os corpos de `apoio/exemplos-notabig.ts`; as rotas em `rotas-v2-eventos.test.ts`, sobre o apoio novo `apoio/app-do-fiscal.ts`. O `rotas-v2.test.ts` antigo passou a trocar o registro de eventos por um em memória, e o `registro-de-notas-prisma.integracao.test.ts` apaga os eventos antes das notas (FK) e filtra o enum e os índices da própria tabela.
> - **Fora do módulo (só configuração de teste):** `apps/api/vitest.config.ts` passou a rodar os arquivos de **integração** um de cada vez (`fileParallelism: false`): dois arquivos limpando as mesmas tabelas do banco descartável ao mesmo tempo apagavam as linhas um do outro. Os testes de unidade continuam em paralelo.
> - **Não verificado:** critério 22 (teste real em homologação), que depende da N3 (`nfe:cancelar`, `nfe:corrigir` no token de teste) e da janela até 2026-12-19; roteiro no [ROTEIRO](../ROTEIRO-IMPLEMENTACAO.md) §7.7.

> **Como ler esta spec:** "evento" é o nome que a Sefaz dá a tudo o que acontece **depois** de a nota ser autorizada. Esta spec cobre dois eventos: o **cancelamento** (a nota deixa de valer) e a **carta de correção** (CC-e: corrige um texto da nota que não mexe em valor, imposto, pessoas nem datas). Os dois só existem para nota **autorizada**.

## 1. Objetivo

Deixar o admin **cancelar** uma NF-e autorizada e mandar **cartas de correção** para ela pela NotaBig, com o mesmo cuidado da emissão: o pedido fica **registrado antes** de ir à NotaBig (decisão E2 da FIS-04), o resultado é aplicado depois, um pedido repetido não estraga nada e nenhum dado sensível vai para o log. O nosso registro da nota (`fiscal.nota`) passa a `CANCELADA` quando o cancelamento é registrado na Sefaz.

## 2. Escopo

**Dentro do escopo**

- `POST /v2/fiscal/nfe/{ref}/cancelamento` e `POST /v2/fiscal/nfe/{ref}/carta-correcao`, só admin (`@RotaDoAdmin()`).
- Tabela nova `fiscal.evento_da_nota` (model Prisma e migração **descrita**, criada na implementação), porta `RegistroDeEventos`, repositório Prisma e versão em memória.
- `dominio/evento.ts`: tipos, situações e transições do evento; hash do texto.
- Casos de uso `cancelar-nota.ts` e `corrigir-nota.ts`.
- `EmissorFiscal.cancelar` e `EmissorFiscal.corrigir` no adaptador da NotaBig; leitura e tradução de `NotaCancelada` e `NotaCartaCorrecao`.
- Evolução do cliente HTTP: `statusDevolvidos` (um 5xx que o adaptador quer ler, como o 501 do cancelamento).
- Mapa de erros novo (§4.3) e textos exatos.

**Fora do escopo**

| Item | Onde fica |
|------|-----------|
| Baixar o XML do cancelamento, o XML e o PDF da carta | [FIS-06](../SPEC-06-ARQUIVOS-DA-NOTA-FISCAL.md) parte B |
| Inutilização de números | [FIS-07](../SPEC-07-NUMERACAO-E-INTEGRIDADE-FISCAL.md) parte (b) |
| Reconciliar eventos que ficaram `ENVIANDO` (tarefa agendada) | Não nesta série: a NotaBig não tem rota de consulta de evento; o admin repete o pedido (§6.4 e §6.5). A FIS-07 (c) reconcilia **notas**, não eventos |
| Cancelar NFC-e (modelo 65), cancelamento por substituição, evento de "ator interessado", manifestação do destinatário | NFC-e é a FIS-08 (planejada); os outros eventos não existem no contrato da NotaBig |
| Rotas do ERP (`/erp/fiscal/*`, `/v2/erp/fiscal/*`) | Ponte com o ERP (FIS-09, planejada). O legado continua atendendo o ERP pela Focus |
| Guardar o texto da justificativa ou da correção | **Nunca** (D-3): pode trazer dado de pessoa. Guardamos só o hash |
| Produção (`ambiente: 1`) | FIS-11 (planejada). Nesta fase as notas são todas de homologação |

## 3. Arquivos afetados

| Arquivo | Ação | O quê |
|---------|------|-------|
| `apps/api/prisma/schema.prisma` | alterar | Enums `TipoDeEvento` e `SituacaoDoEvento`, model `EventoDaNota` e a relação com `Nota` (§5.1) |
| `apps/api/prisma/migrations/<carimbo>_fiscal_evento_da_nota/migration.sql` | criar | Gerada com `migrate dev --create-only` num banco descartável e revisada (§5.2) |
| `modulos/fiscal/dominio/evento.ts` | criar | Tipos, situações, transições, limites de texto e `hashDoTexto` (§6.1) |
| `modulos/fiscal/dominio/erros.ts` | alterar | Códigos da §4.3 e a tabela `REJEICOES_DE_EVENTO` (§6.7) |
| `modulos/fiscal/aplicacao/portas/registro-de-eventos.ts` | criar | Porta `RegistroDeEventos` (§6.2) |
| `modulos/fiscal/aplicacao/portas/emissor-fiscal.ts` | alterar | `cancelar`, `corrigir`, tipos `EventoDoProvedor`, `NotaCancelada`, `NotaCorrigida` (§6.3) |
| `modulos/fiscal/aplicacao/cancelar-nota.ts` | criar | Caso de uso do cancelamento (§6.4) |
| `modulos/fiscal/aplicacao/corrigir-nota.ts` | criar | Caso de uso da carta de correção (§6.5) |
| `modulos/fiscal/infra/notabig/cliente-http.ts` | alterar | `statusDevolvidos` no `PedidoParaANotabig` (§6.6). Se a [FIS-06](../SPEC-06-ARQUIVOS-DA-NOTA-FISCAL.md) for implementada antes, ela já terá criado o campo: aqui só se usa |
| `modulos/fiscal/infra/notabig/emissor-notabig.ts` | alterar | `cancelar` e `corrigir` (§6.6) |
| `modulos/fiscal/infra/notabig/mapper-resposta.ts` | alterar | `lerNotaCancelada`, `lerNotaCorrigida`, `lerEvento` (§6.6) |
| `modulos/fiscal/infra/notabig/mapper-erros.ts` | alterar | 422 de evento (camada `sefaz` sem nota obrigatória; fragmentos de texto) e o 501 (§6.7) |
| `modulos/fiscal/infra/prisma/registro-de-eventos-prisma.ts` | criar | Implementa `RegistroDeEventos` (§6.8) |
| `modulos/fiscal/http/eventos.controller.ts` | criar | As duas rotas (§6.9). Controller separado do `nfe.controller.ts` para não misturar emissão com eventos |
| `modulos/fiscal/http/esquemas.ts` | alterar | Corpos e respostas (§4.1, §4.2) |
| `modulos/fiscal/fiscal.module.ts` | alterar | Token `REGISTRO_DE_EVENTOS`, casos de uso, controller |
| `modulos/fiscal/testes/evento.test.ts`, `cancelar-nota.test.ts`, `corrigir-nota.test.ts`, `em-memoria/registro-de-eventos-em-memoria.ts` | criar | §10.1 a §10.3 |
| `modulos/fiscal/testes/registro-de-eventos-prisma.integracao.test.ts` | criar | §10.5 (precisa do sufixo `.integracao`, como na DV-12) |
| `modulos/fiscal/testes/emissor-notabig.test.ts`, `mapper-erros.test.ts`, `mapper-resposta.test.ts`, `cliente-http.test.ts`, `erros.test.ts`, `em-memoria/emissor-em-memoria.ts`, `rotas-v2.test.ts` | alterar | §10.4 e §10.6 |
| `modulos/fiscal/testes/apoio/exemplos-notabig.ts` | criar | Corpos de resposta da NotaBig copiados dos exemplos do OpenAPI de referência, com dados **fictícios** (testes de contrato, §10.4) |
| `apps/api/openapi.json` | alterar | Regerado no mesmo commit |

Nenhum arquivo fora do módulo fiscal, além do `schema.prisma`, da migração e do `openapi.json`.

## 4. Contrato da API

As duas rotas são **ações de negócio sobre uma nota que já existe** (`api-contract` §3): respondem **200** com o estado da nota depois do evento (D-6). O corpo de entrada já está em PT-BR e `camelCase` (`cnpj`, `justificativa`, `correcao`) e é igual ao da NotaBig.

### 4.1. `POST /v2/fiscal/nfe/{ref}/cancelamento`

| Item | Valor |
|------|-------|
| Quem chama | Painel administrativo (ou teste) · `@RotaDoAdmin()` |
| NotaBig | `POST /nfe/{ref}/cancelamento` (permissão `nfe:cancelar`). Pedir de novo devolve o mesmo cancelamento (`ja_estava_cancelada: true`) sem ir à Sefaz |
| Caminho | `ref`: 1 a 60 caracteres (a mesma regra da emissão) |
| Corpo | `cnpj` (texto, 14 dígitos, **obrigatório na nossa rota**, D-1) e `justificativa` (texto de **15 a 255** caracteres, contados depois de tirar os espaços das pontas) |
| Sucesso | **200** com a nota (situação `CANCELADA`), `jaEstavaCancelada` e os dados do evento |

Exemplo de pedido (dados fictícios):

```json
{ "cnpj": "11222333000181", "justificativa": "Venda cancelada pelo cliente antes da entrega" }
```

Saída:

```json
{
  "data": {
    "ref": "andre-0001",
    "situacao": "CANCELADA",
    "codigoSefaz": "100",
    "motivo": "Autorizado o uso da NF-e",
    "chave": "<44 dígitos>",
    "serie": 1,
    "numero": 1,
    "protocolo": "<protocolo da AUTORIZAÇÃO>",
    "modelo": 55,
    "jaEstavaCancelada": false,
    "cancelamento": { "codigoSefaz": "135", "motivo": "Evento registrado e vinculado a NF-e", "protocolo": "<protocolo do EVENTO>" },
    "registro": null,
    "evento": null
  }
}
```

| Campo nosso | Campo da NotaBig | Observação |
|-------------|------------------|------------|
| `ref`, `situacao`, `codigoSefaz`, `motivo`, `chave`, `serie`, `numero`, `protocolo`, `modelo` | os mesmos da `Nota` | **Atenção:** `codigoSefaz`, `motivo` e `protocolo` de fora são os da **autorização** (o OpenAPI diz isso em `NotaCancelada`). Os do cancelamento ficam em `cancelamento` |
| `jaEstavaCancelada` | `ja_estava_cancelada` | `false` quando ausente |
| `cancelamento.codigoSefaz`, `.motivo`, `.protocolo` | `cancelamento.codigo_sefaz`, `.motivo`, `.protocolo` | `null` quando ausentes. A `justificativa` que a NotaBig devolve **não** é repassada (o admin acabou de mandá-la) |
| `registro` | — (nosso) | O registro da nota (FIS-04 §6.2) com `FISCAL_ANEXAR_REGISTRO=true` e quando ele existe; senão `null` |
| `evento` | — (nosso) | O registro do evento (§6.2) com `FISCAL_ANEXAR_REGISTRO=true`; senão `null` |

### 4.2. `POST /v2/fiscal/nfe/{ref}/carta-correcao`

| Item | Valor |
|------|-------|
| Quem chama | Admin · `@RotaDoAdmin()` |
| NotaBig | `POST /nfe/{ref}/carta-correcao` (permissão `nfe:corrigir`). Resposta **síncrona 200** (P10 do `10`, respondida) |
| Corpo | `cnpj` (obrigatório, 14 dígitos) e `correcao` (texto de **15 a 1000** caracteres, sem os espaços das pontas) |
| Sucesso | **200** com a nota e os dados da carta |
| Regras da Sefaz que a mensagem da rota lembra | Só **NF-e** (modelo 55): o cupom (65) não aceita (código 784). Sequência de **1 a 20** por nota. A carta **mais recente substitui as anteriores**: mande nela **todas** as correções. A carta **não** corrige valores, impostos, remetente/destinatário nem datas |

Exemplo de pedido:

```json
{ "cnpj": "11222333000181", "correcao": "Onde se lê Rua A, leia-se Rua B, número 100." }
```

Saída:

```json
{
  "data": {
    "ref": "andre-0001", "situacao": "AUTORIZADA", "codigoSefaz": "100", "motivo": "Autorizado o uso da NF-e",
    "chave": "<44 dígitos>", "serie": 1, "numero": 1, "protocolo": "<protocolo da autorização>", "modelo": 55,
    "cartaDeCorrecao": { "sequencia": 1, "codigoSefaz": "135", "motivo": "Evento registrado e vinculado a NF-e", "protocolo": "<protocolo do evento>" },
    "registro": null,
    "evento": null
  }
}
```

- `cartaDeCorrecao.sequencia` é `null` quando a NotaBig não a devolver (DV-41): o schema `Evento` do OpenAPI não lista esse campo. A sequência é o número que a [FIS-06](../SPEC-06-ARQUIVOS-DA-NOTA-FISCAL.md) usa para baixar o XML e o PDF da carta.

### 4.3. Erros (acrescentam à [tabela comum da FIS-01 §4.2](./SPEC-01-BASE-FISCAL.md#42-tradução-comum-dos-erros-da-notabig-vale-para-todas-as-rotas-do-módulo))

Validações locais **antes** de gravar ou chamar:

| Regra | Se falhar | `codigo` |
|-------|-----------|----------|
| `ref` de 1 a 60; `cnpj` com 14 dígitos; `justificativa` 15–255 ou `correcao` 15–1000 (depois do `trim`) | 422 com **todos** os campos | `ENTRADA_INVALIDA` |
| NotaBig configurada | 503 | `NOTABIG_NAO_CONFIGURADA` |
| Carta: o nosso registro da nota existe e tem `modelo` 65 | 409 | `CARTA_NAO_PERMITIDA_NO_CUPOM` |
| Carta: há uma carta **anterior** desta nota em `ENVIANDO` com **outro** texto (§6.5) | 409 | `CARTA_ANTERIOR_SEM_RESPOSTA` |
| Carta: já temos 20 cartas `REGISTRADO` com sequência conhecida | 409 | `LIMITE_DE_CARTAS_ATINGIDO` |
| Outra chamada criou o mesmo evento neste instante (unicidade, §5.1) | 409 | `EVENTO_EM_PROCESSAMENTO` |

Desfechos da chamada à NotaBig. "Evento" é a linha em `fiscal.evento_da_nota`; "nota" é a linha em `fiscal.nota` (quando existe). Todos com `detalhes: null`, salvo onde a coluna diz outra coisa.

| Resposta da NotaBig | Evento | Nota | Status | `codigo` | `mensagem` |
|---------------------|--------|------|:------:|----------|------------|
| 200 (cancelamento) | `REGISTRADO` + código, motivo e protocolo do evento | `ConfirmarNota.aplicar` com a nota devolvida (vira `CANCELADA`) | 200 | — | — |
| 200 (carta) | `REGISTRADO` + sequência, código, motivo e protocolo | `ConfirmarNota.aplicar` (continua `AUTORIZADA`; só atualiza) | 200 | — | — |
| 422 `camada: "sefaz"`, código da Sefaz **501** (cancelamento) | `RECUSADO` + código e motivo | **não muda** | 409 | `PRAZO_DE_CANCELAMENTO_ENCERRADO` | "A Sefaz recusou o cancelamento: o prazo para cancelar esta nota acabou (código 501: `<motivo>`). A nota continua autorizada." |
| **HTTP 501** da NotaBig (cancelamento; "fora do prazo, repassado") | `RECUSADO` (`motivo`: `PRAZO_DE_CANCELAMENTO_ENCERRADO`) | não muda | 409 | `PRAZO_DE_CANCELAMENTO_ENCERRADO` | "A Sefaz recusou o cancelamento: o prazo para cancelar esta nota acabou. A nota continua autorizada." |
| 422 `camada: "sefaz"`, outro código (cancelamento) | `RECUSADO` + código e motivo | não muda | 422 | `CANCELAMENTO_RECUSADO_PELA_SEFAZ` | "A Sefaz recusou o cancelamento (código `<codigo>`: `<motivo>`). A nota continua autorizada." |
| 422 `camada: "sefaz"`, código **784** (carta) | `RECUSADO` | não muda | 409 | `CARTA_NAO_PERMITIDA_NO_CUPOM` | "A carta de correção só vale para NF-e (modelo 55). Para corrigir um cupom (NFC-e), cancele e emita outro." |
| 422 `camada: "sefaz"`, outro código (carta) | `RECUSADO` + código e motivo (a sequência **não** é gasta, diz o OpenAPI) | não muda | 422 | `CARTA_RECUSADA_PELA_SEFAZ` | "A Sefaz recusou a carta de correção (código `<codigo>`: `<motivo>`). Corrija o texto e envie de novo." |
| 422 sem `camada`, texto de "nota não autorizada" (§6.7) | `RECUSADO` (`motivo`: texto da NotaBig) | não muda | 409 | `NOTA_NAO_AUTORIZADA` | "Só dá para cancelar ou corrigir uma nota autorizada. Consulte a situação em GET /v2/fiscal/nfe/`<ref>`?cnpj=`<cnpj>`." |
| 422 sem `camada`, texto de "certificado" | `RECUSADO` | não muda | 409 | `EMITENTE_SEM_CERTIFICADO` | a mesma da FIS-04 |
| 422 sem `camada`, texto de "20 cartas" (carta) | `RECUSADO` | não muda | 409 | `LIMITE_DE_CARTAS_ATINGIDO` | "Esta nota já tem 20 cartas de correção, o limite da Sefaz." |
| 422 sem `camada`, texto de "cupom" (carta) | `RECUSADO` | não muda | 409 | `CARTA_NAO_PERMITIDA_NO_CUPOM` | como acima |
| 422 sem `camada`, outro texto ou com `errors` | `RECUSADO` (`motivo`: texto da NotaBig) | não muda | 422 | `EVENTO_RECUSADO_PELA_NOTABIG` | "A NotaBig recusou o pedido: `<message>`" — `detalhes`: a lista dos `errors` (ou `null`) |
| 404 | `RECUSADO` (`motivo`: `NOTA_NAO_ENCONTRADA`) | não muda | 404 | `NOTA_NAO_ENCONTRADA` | a mesma da FIS-04. Log com `possivelChaveDeTeste: true` (DV-22) |
| 409 ("a `ref` existe em mais de um CNPJ") | `RECUSADO` (`motivo`: `NOTABIG_RESPOSTA_INESPERADA`) | não muda | 503 | `NOTABIG_RESPOSTA_INESPERADA` | tabela comum. Não deveria acontecer: a plataforma **sempre** manda o `cnpj` (D-1); a linha de log sai em `error` |
| 401 / 403 / 429 | `RECUSADO` só se estava `ENVIANDO` (`motivo`: o código) | não muda | tabela comum | `NOTABIG_CREDENCIAL_RECUSADA`, `NOTABIG_SEM_PERMISSAO`, `NOTABIG_LIMITE_DE_PEDIDOS` | 403 com `nfe:cancelar` ou `nfe:corrigir` na mensagem (§6.10, N3) |
| 503 da NotaBig ("Sefaz não respondeu"), outro 5xx, tempo esgotado, rede | **continua `ENVIANDO`** | não muda | 503 | `NOTABIG_SEM_RESPOSTA` | Cancelamento: "O cancelamento pode ter sido registrado na Sefaz. Repita o MESMO pedido: se ele já foi registrado, a NotaBig devolve o cancelamento." Carta: "A carta pode ter sido registrada na Sefaz. Repita o pedido com o MESMO texto para confirmar." |
| 2xx fora do formato | continua `ENVIANDO` | não muda | 503 | `NOTABIG_RESPOSTA_INESPERADA` | tabela comum |

**Por que 409 e não 422** em `PRAZO_DE_CANCELAMENTO_ENCERRADO`, `NOTA_NAO_AUTORIZADA`, `CARTA_NAO_PERMITIDA_NO_CUPOM`, `LIMITE_DE_CARTAS_ATINGIDO`, `CARTA_ANTERIOR_SEM_RESPOSTA` e `EVENTO_EM_PROCESSAMENTO`: o pedido está bem formado; o que impede é o **estado** da nota (mesmo critério da FIS-04 §4.3). Os dois "recusados pela Sefaz" ficam em 422 porque, em geral, se resolvem **mudando o texto** e mandando de novo.

**Por que não repassar o 501** (DV-40): o legado já usa o status 501 para outro assunto ("a plataforma ainda não recebe certificado", `PLATAFORMA_SEM_TOKEN_DA_CONTA`, em `apps/server/src/features/fiscal/fiscal-onboarding.service.ts`), e o 501 do HTTP quer dizer "o servidor não implementa isto", o que confundiria o painel e a ponte do ERP. A plataforma traduz para um código próprio e estável em 409.

### 4.4. Tabela de status

| Status | Cancelamento | Carta de correção |
|:------:|--------------|-------------------|
| 200 | Cancelado agora ou antes (`jaEstavaCancelada`) | Carta registrada |
| 401 / 403 | Guard (`NAO_AUTENTICADO`, `SEM_PERMISSAO`) | idem |
| 404 | `NOTA_NAO_ENCONTRADA` | idem |
| 409 | `PRAZO_DE_CANCELAMENTO_ENCERRADO`, `NOTA_NAO_AUTORIZADA`, `EMITENTE_SEM_CERTIFICADO`, `EVENTO_EM_PROCESSAMENTO` | `CARTA_NAO_PERMITIDA_NO_CUPOM`, `LIMITE_DE_CARTAS_ATINGIDO`, `CARTA_ANTERIOR_SEM_RESPOSTA`, `NOTA_NAO_AUTORIZADA`, `EMITENTE_SEM_CERTIFICADO`, `EVENTO_EM_PROCESSAMENTO` |
| 422 | `ENTRADA_INVALIDA`, `CANCELAMENTO_RECUSADO_PELA_SEFAZ`, `EVENTO_RECUSADO_PELA_NOTABIG` | `ENTRADA_INVALIDA`, `CARTA_RECUSADA_PELA_SEFAZ`, `EVENTO_RECUSADO_PELA_NOTABIG` |
| 429 | `NOTABIG_LIMITE_DE_PEDIDOS` | idem |
| 503 | `NOTABIG_*` | idem |

Tipos do `ErroDeNegocio`: 409 → `CONFLITO`; 422 → `ENTRADA_INVALIDA`; 404 → `NAO_ENCONTRADO`; 503 → `INDISPONIVEL`. Nenhum tipo novo em `plataforma/erros` (DV-27).

## 5. Dados e eventos

### 5.1. Model

```prisma
/// Qual evento da nota foi pedido.
enum TipoDeEvento {
  CANCELAMENTO        // a nota deixa de valer
  CARTA_DE_CORRECAO   // CC-e: corrige um texto (não valores, impostos, pessoas nem datas)
  @@schema("fiscal")
}

/// Situação do NOSSO registro do evento.
enum SituacaoDoEvento {
  ENVIANDO    // local: gravado ANTES de chamar a NotaBig; pode ter sido registrado lá
  REGISTRADO  // a Sefaz registrou o evento (fim)
  RECUSADO    // a NotaBig ou a Sefaz recusou; a nota não mudou; pode ser pedido de novo
  @@schema("fiscal")
}

/// Um evento pedido para uma nota. SÓ identificadores e resultado:
/// nunca o texto da justificativa ou da correção (decisão D-3).
model EventoDaNota {
  id             String           @id @default(uuid()) @db.Uuid
  notaId         String?          @map("nota_id") @db.Uuid               // null: nota emitida fora desta plataforma
  nota           Nota?            @relation(fields: [notaId], references: [id], onDelete: Restrict)
  cnpjEmitente   String           @map("cnpj_emitente") @db.VarChar(14)
  ref            String           @db.VarChar(60)
  tipo           TipoDeEvento
  ordem          Int              // local: 1 no cancelamento; 1, 2, 3... nas cartas, na ordem em que foram pedidas
  sequencia      Int?             // a da Sefaz (carta: 1 a 20), quando a NotaBig informa (DV-41)
  situacao       SituacaoDoEvento
  hashDoTexto    String           @map("hash_do_texto") @db.Char(64)     // sha256 da justificativa/correção
  codigoSefaz    String?          @map("codigo_sefaz") @db.VarChar(10)
  motivo         String?          @db.VarChar(500)                       // texto da Sefaz/NotaBig ou o nosso código (cortado em 500)
  protocolo      String?          @db.VarChar(60)                        // protocolo do EVENTO
  idDaRequisicao String?          @map("id_da_requisicao") @db.Uuid      // X-Request-Id da ÚLTIMA chamada
  criadoEm       DateTime         @default(now()) @map("criado_em")
  atualizadoEm   DateTime         @updatedAt @map("atualizado_em")

  // Idempotência e corrida: um cancelamento por nota (ordem sempre 1) e uma linha por carta pedida.
  @@unique([cnpjEmitente, ref, tipo, ordem], map: "evento_cnpj_ref_tipo_ordem_unico")
  @@index([notaId], map: "evento_nota_idx")
  @@map("evento_da_nota")
  @@schema("fiscal")
}
```

E no model `Nota` (só o lado da relação, sem coluna nova):

```prisma
model Nota {
  // ... campos da FIS-04, sem mudança ...
  eventos EventoDaNota[]   // os eventos pedidos para esta nota (lado "muitos" da relação)
}
```

Por que assim:

- **`(cnpjEmitente, ref)` e não só `notaId`:** a NotaBig identifica a nota por `ref` + CNPJ, e o admin pode cancelar uma nota que esta plataforma não emitiu (como a consulta da FIS-04 permite). Nesse caso `notaId` fica `null` (D-2).
- **`ordem`** é o nosso contador local por (nota, tipo). No cancelamento é **sempre 1**: a unicidade garante **um** registro de cancelamento por nota (o reenvio reaproveita a linha). Nas cartas, cada pedido novo ganha a próxima ordem; duas cartas simultâneas disputam a mesma ordem e só uma grava (a outra recebe 409 `EVENTO_EM_PROCESSAMENTO`, sem chamar a NotaBig).
- **`sequencia`** é a da Sefaz e pode ser diferente da `ordem` (uma carta recusada não gasta sequência). Só é conhecida se a NotaBig devolver (DV-41).
- **`hashDoTexto`** (sha256 do texto depois do `trim`, em hexadecimal minúsculo) serve para reconhecer "o mesmo pedido repetido" (§6.5) sem guardar o texto (D-3).
- `onDelete: Restrict`: a nota não pode ser apagada enquanto tiver eventos (nota fiscal tem histórico; `api-contract` §3).
- Sem unicidade em `sequencia`: ela é nula até a NotaBig informar e o OpenAPI não garante o campo.

### 5.2. Migração

- `npx prisma migrate dev --name fiscal_evento_da_nota --create-only` dentro de `apps/api/`, com `DATABASE_URL` **e** `SHADOW_DATABASE_URL` em bancos **descartáveis** (skill `migration`).
- Revisar o SQL: só `CREATE TYPE "fiscal"."TipoDeEvento"`, `CREATE TYPE "fiscal"."SituacaoDoEvento"`, `CREATE TABLE "fiscal"."evento_da_nota"`, o índice único, o índice de `nota_id` e a chave estrangeira para `"fiscal"."nota"("id")` com `ON DELETE RESTRICT`. **Nada** no `public`, nenhum `ALTER` em `fiscal.nota` (a relação não cria coluna lá).
- Comentário de cabeçalho no `migration.sql` explicando o que cria (como a da FIS-04).
- Tabela nova e vazia: sem migração de dados. Em produção roda pelo `infra/deploy.sh` (e no Render pelo `build:render`, ajuste A1).

### 5.3. Eventos do sistema (pg-boss/outbox)

Nenhum publicado nem escutado. O aviso "nota cancelada" para o ERP nasce com a ponte (FIS-09).

## 6. Especificação técnica

### 6.1. Domínio (`dominio/evento.ts`)

```ts
// ============================================================================
// Eventos da nota (fiscal FIS-05 §6.1): cancelamento e carta de correção.
// Regras puras: nada de NestJS, Prisma ou HTTP aqui.
// ============================================================================
import { createHash } from 'node:crypto' // módulo do próprio Node: calcula o sha256

export type TipoDeEvento = 'CANCELAMENTO' | 'CARTA_DE_CORRECAO'
export type SituacaoDoEvento = 'ENVIANDO' | 'REGISTRADO' | 'RECUSADO'

// Limites de texto do OpenAPI da NotaBig (PedidoCancelamento e PedidoCartaCorrecao).
export const JUSTIFICATIVA = { minimo: 15, maximo: 255 } as const
export const CORRECAO = { minimo: 15, maximo: 1000 } as const
export const MAXIMO_DE_CARTAS = 20 // a Sefaz aceita as sequências 1 a 20

// O que gravar ANTES de chamar a NotaBig. null = não mexer no registro.
// REGISTRADO nunca volta para ENVIANDO (repetir um cancelamento já registrado não "desregistra" nada).
export function situacaoAntesDeEnviarOEvento(atual: SituacaoDoEvento | null): 'ENVIANDO' | null {
  if (atual === null) return 'ENVIANDO' //        pedido novo
  return atual === 'REGISTRADO' ? null : 'ENVIANDO' // ENVIANDO ou RECUSADO: reenvio de verdade
}

// Depois da resposta: o registro só anda para frente.
const PERMITIDAS: Record<SituacaoDoEvento, ReadonlySet<SituacaoDoEvento>> = {
  ENVIANDO: new Set(['REGISTRADO', 'RECUSADO']),
  RECUSADO: new Set(['ENVIANDO', 'REGISTRADO', 'RECUSADO']),
  REGISTRADO: new Set(['REGISTRADO']), // fim: nenhuma resposta tira daqui
}

export function eventoPodeIrPara(de: SituacaoDoEvento, para: SituacaoDoEvento): boolean {
  return PERMITIDAS[de].has(para)
}

// sha256 do texto sem os espaços das pontas, em hexadecimal (64 letras).
// Serve para reconhecer "o mesmo pedido de novo" sem guardar o texto (D-3).
export function hashDoTexto(texto: string): string {
  return createHash('sha256').update(texto.trim(), 'utf8').digest('hex')
}
```

> `node:crypto` no domínio: é biblioteca padrão do Node, sem efeito colateral nem rede. A regra de fronteira do `dominio` proíbe NestJS, Prisma, HTTP e outros módulos, não a biblioteca padrão; conferir com `npm run fronteiras --workspace=apps/api` na implementação. Se a regra recusar, o hash passa para `aplicacao/` (mesma função, outro arquivo).

### 6.2. Porta `RegistroDeEventos` (`aplicacao/portas/registro-de-eventos.ts`)

```ts
// O NOSSO registro dos eventos pedidos (cancelamento e cartas). Quem sabe de Prisma é a infra.
export type RegistroDoEvento = {
  id: string
  notaId: string | null
  cnpjEmitente: string
  ref: string
  tipo: TipoDeEvento
  ordem: number
  sequencia: number | null
  situacao: SituacaoDoEvento
  hashDoTexto: string
  codigoSefaz: string | null
  motivo: string | null
  protocolo: string | null
  idDaRequisicao: string | null
  criadoEm: Date
  atualizadoEm: Date
}

// O que se informa para criar (ele nasce em ENVIANDO).
export type NovoEvento = Pick<RegistroDoEvento, 'notaId' | 'cnpjEmitente' | 'ref' | 'tipo' | 'hashDoTexto' | 'idDaRequisicao'>

export type MudancasDoEvento = Partial<Pick<RegistroDoEvento,
  'situacao' | 'sequencia' | 'hashDoTexto' | 'codigoSefaz' | 'motivo' | 'protocolo' | 'idDaRequisicao'>>

export interface RegistroDeEventos {
  // O cancelamento desta nota (há no máximo um: ordem 1).
  buscarCancelamento(nota: { cnpj: string; ref: string }): Promise<RegistroDoEvento | null>
  // As cartas desta nota, da MAIS RECENTE (maior ordem) para a mais antiga.
  listarCartas(nota: { cnpj: string; ref: string }): Promise<RegistroDoEvento[]>
  // Cria em ENVIANDO com a ordem dada. Se outra chamada criou a MESMA (cnpj, ref, tipo, ordem)
  // ao mesmo tempo, devolve null (perdeu a corrida) em vez de lançar o erro do banco.
  criarEnviando(novo: NovoEvento & { ordem: number }): Promise<RegistroDoEvento | null>
  // Uma gravação atômica; devolve o registro atualizado.
  atualizar(id: string, mudancas: MudancasDoEvento): Promise<RegistroDoEvento>
}
```

### 6.3. `EmissorFiscal` (acréscimos em `aplicacao/portas/emissor-fiscal.ts`)

```ts
// O evento como a NotaBig descreve, nos NOSSOS nomes (a infra traduz).
export type EventoDoProvedor = {
  sequencia: number | null //    só na carta, e só se a NotaBig mandar (DV-41)
  codigoSefaz: string | null
  motivo: string | null
  protocolo: string | null
}

// 200 do cancelamento: a nota (com codigo/motivo/protocolo DA AUTORIZAÇÃO) + o evento.
export type NotaCancelada = { nota: NotaDoProvedor; jaEstavaCancelada: boolean; cancelamento: EventoDoProvedor }
// 200 da carta: a nota + a carta.
export type NotaCorrigida = { nota: NotaDoProvedor; carta: EventoDoProvedor }

export interface EmissorFiscal {
  // ... conferir, emitir e consultar (FIS-03 e FIS-04) ...
  // Os dois MANDAM SEMPRE o cnpj no corpo (D-1). Lançam ErroDoProvedor quando a NotaBig não devolve 200.
  cancelar(p: Contexto & { cnpj: string; ref: string; justificativa: string }): Promise<NotaCancelada>
  corrigir(p: Contexto & { cnpj: string; ref: string; correcao: string }): Promise<NotaCorrigida>
}
```

O texto (`justificativa`, `correcao`) passa pela porta **só** para ir no corpo do pedido; nunca entra em `extrasDoLog` nem no `ErroDoProvedor`.

### 6.4. Caso de uso `cancelar-nota.ts`

Passo a passo ("registrar antes, confirmar depois", como a FIS-04 §6.4):

1. `exigirNotabigConfigurada(opcoes)`.
2. `nota = registros.buscar({ cnpj, ref })` (o registro da nota pode não existir: D-2).
3. `hash = hashDoTexto(justificativa)`; `evento = eventos.buscarCancelamento({ cnpj, ref })`.
4. Gravação **antes** da chamada (cada gravação é atômica; nenhuma transação aberta durante o HTTP):
   - não existe → `criarEnviando({ ..., ordem: 1 })`; devolveu `null` → 409 `EVENTO_EM_PROCESSAMENTO`, **sem chamar**;
   - existe e `situacaoAntesDeEnviarOEvento(evento.situacao)` é `'ENVIANDO'` → `atualizar(id, { situacao: 'ENVIANDO', hashDoTexto: hash, idDaRequisicao })`;
   - existe e é `REGISTRADO` → não grava (a NotaBig devolve o mesmo cancelamento, `jaEstavaCancelada: true`).
5. `emissor.cancelar({ ...contexto, cnpj, ref, justificativa })`.
6. Sucesso → `aplicarResultado`: evento `REGISTRADO` com `codigoSefaz`, `motivo` e `protocolo` **do cancelamento** (se a transição for permitida); nota: `confirmarNota.aplicar(nota, resultado.nota, idDaRequisicao)` (a nota vem `CANCELADA`; `AUTORIZADA → CANCELADA` é permitido pela FIS-04 §6.1). A nota guarda os campos **da autorização**, que é o que a NotaBig devolve fora do `cancelamento`.
7. `ErroDoProvedor` → aplica ao evento a coluna "Evento" da §4.3 (a nota **não** muda em nenhum erro, D-5) e lança o `ErroDeNegocio` da tabela.
8. Devolve `{ nota, jaEstavaCancelada, cancelamento, registro, evento }` (`registro` e `evento` só com `anexarRegistro`).

> **Por que a nota não muda nos erros (D-5):** no 422 `camada: "sefaz"` o OpenAPI diz que "a nota continua autorizada" e o corpo é uma `Nota` cujo `codigo_sefaz`/`motivo` podem ser os da recusa **do evento** (DV-42). Aplicar esse corpo ao registro da nota trocaria o código e o motivo da **autorização** pelos da recusa. A consulta (FIS-04) continua sendo o jeito de atualizar a nota.

### 6.5. Caso de uso `corrigir-nota.ts`

A NotaBig **não** é idempotente na carta (DV-43): cada pedido aceito gasta uma sequência, e não há `Idempotency-Key`. A regra local evita duas cartas diferentes "no escuro":

1. `exigirNotabigConfigurada(opcoes)`.
2. `nota = registros.buscar({ cnpj, ref })`. Se existe e `nota.modelo === 65` → 409 `CARTA_NAO_PERMITIDA_NO_CUPOM`, **sem gravar nem chamar**.
3. `hash = hashDoTexto(correcao)`; `cartas = eventos.listarCartas({ cnpj, ref })`; `ultima = cartas[0] ?? null`.
4. Se `cartas` tem 20 ou mais `REGISTRADO` com `sequencia` conhecida → 409 `LIMITE_DE_CARTAS_ATINGIDO`, sem chamar.
5. Escolha da linha:
   - `ultima` em `ENVIANDO` com o **mesmo** `hash` → **reenvio**: `atualizar(ultima.id, { situacao: 'ENVIANDO', idDaRequisicao })` e segue;
   - `ultima` em `ENVIANDO` com **outro** `hash` → 409 `CARTA_ANTERIOR_SEM_RESPOSTA`, sem chamar. Mensagem: "A carta de correção anterior desta nota ficou sem resposta confiável da NotaBig. Repita o pedido com o MESMO texto da carta anterior para confirmar o resultado; depois, envie a nova carta com todas as correções (a carta mais recente substitui as anteriores).";
   - nos outros casos → carta **nova**: `criarEnviando({ ..., ordem: (ultima?.ordem ?? 0) + 1 })`; `null` → 409 `EVENTO_EM_PROCESSAMENTO`.
6. `emissor.corrigir(...)`; sucesso → evento `REGISTRADO` com `sequencia`, código, motivo e protocolo; nota → `confirmarNota.aplicar` (continua `AUTORIZADA`).
7. Erro → coluna "Evento" da §4.3; a nota não muda.

> **Consequência aceita:** se a carta anterior **foi** registrada na Sefaz mas a resposta se perdeu, repetir o mesmo texto registra uma carta nova com o mesmo conteúdo (gasta mais uma sequência). Não há prejuízo fiscal, porque a carta mais recente substitui as anteriores e o texto é igual; o custo é uma das 20 sequências. A alternativa (descobrir a sequência baixando o XML da carta) depende da sequência, que pode não vir (DV-41).

### 6.6. Cliente HTTP, adaptador e mappers

**Cliente (`infra/notabig/cliente-http.ts`) — `statusDevolvidos`.** Hoje todo 5xx vira `ErroDoProvedor('INCERTO')`. O cancelamento precisa **ler** o 501 (prazo encerrado, que é uma resposta definitiva, não "não sei o que houve"). Acréscimo ao `PedidoParaANotabig`:

```ts
export interface PedidoParaANotabig {
  // ... campos atuais ...
  // 5xx que ESTA rota sabe interpretar (ex.: [501] no cancelamento). Esses voltam para o
  // adaptador como uma resposta comum (corpo JSON lido), em vez de virarem INCERTO.
  // Os outros 5xx continuam INCERTO. Padrão: nenhum.
  statusDevolvidos?: readonly number[]
}
```

```ts
// Dentro de enviar(), no lugar do "if (resposta.status >= 500)":
const devolvido = pedido.statusDevolvidos?.includes(resposta.status) ?? false
if (resposta.status >= 500 && !devolvido) {
  // 5xx que a rota não conhece: a NotaBig quebrou no meio; não dá para saber se o pedido foi atendido.
  this.registrar(pedido, resposta.status, 'INCERTO', inicio, { motivo: 'erro do servidor da NotaBig' })
  throw new ErroDoProvedor('INCERTO', 'erro do servidor da NotaBig', resposta.status, [], {}, pedido.idDaRequisicao)
}
// Um 5xx "devolvido" segue o caminho do 4xx: o corpo é lido e a linha de log sai com desfecho RECUSADO.
```

- Nível do log do 5xx devolvido: `warn` (é recusa da Sefaz, não falha nossa).
- O 503 do cancelamento e da carta **não** entra em `statusDevolvidos`: "Sefaz não respondeu" é exatamente o caso `INCERTO` (o evento pode ter sido registrado).

**Adaptador (`infra/notabig/emissor-notabig.ts`):**

| Método | Pedido | `rotaParaOLog` | `extrasDoLog` | `statusDevolvidos` |
|--------|--------|----------------|---------------|--------------------|
| `cancelar` | `POST /nfe/{encodeURIComponent(ref)}/cancelamento` com `{ justificativa, cnpj }` | `/nfe/{ref}/cancelamento` | `{ cnpj, ref }` (+ `situacao` da resposta) | `[501]` |
| `corrigir` | `POST /nfe/{encodeURIComponent(ref)}/carta-correcao` com `{ correcao, cnpj }` | `/nfe/{ref}/carta-correcao` | `{ cnpj, ref }` (+ `sequencia` da resposta, se vier) | nenhum |

- Só **200** é sucesso; outro 2xx → `INCERTO` (resposta inesperada). **Sem retentativa.**
- O 404 leva `possivelChaveDeTeste: true` no log (como na consulta).

**Mappers (`infra/notabig/mapper-resposta.ts`):**

```ts
// O "Evento" da NotaBig. Todos os campos podem faltar (o OpenAPI não marca nenhum como obrigatório).
const respostaDoEvento = z.looseObject({
  sequencia: z.number().int().min(1).max(20).optional(), // premissa DV-41: só se a NotaBig mandar
  codigo_sefaz: z.string().nullable().optional(),
  motivo: z.string().nullable().optional(),
  protocolo: z.string().nullable().optional(),
})

function lerEvento(evento: z.infer<typeof respostaDoEvento> | undefined): EventoDoProvedor {
  // Ausente vira null (api-contract §4). A justificativa devolvida é ignorada de propósito.
  return {
    sequencia: evento?.sequencia ?? null,
    codigoSefaz: evento?.codigo_sefaz ?? null,
    motivo: evento?.motivo ?? null,
    protocolo: evento?.protocolo ?? null,
  }
}

// 200 do cancelamento: a Nota + ja_estava_cancelada + cancelamento.
export function lerNotaCancelada(status: number, corpo: unknown, id: string): NotaCancelada {
  const nota = lerNota(status, corpo, id) // reaproveita a leitura da FIS-04 (lança INCERTO se fora do formato)
  const extra = z.looseObject({ ja_estava_cancelada: z.boolean().optional(), cancelamento: respostaDoEvento.optional() }).safeParse(corpo)
  if (!extra.success) throw new ErroDoProvedor('INCERTO', 'resposta fora do formato', status, [], {}, id)
  return { nota, jaEstavaCancelada: extra.data.ja_estava_cancelada ?? false, cancelamento: lerEvento(extra.data.cancelamento) }
}
// lerNotaCorrigida: igual, com "carta_correcao" no lugar de "cancelamento".
```

> **Sequência da carta (DV-41):** o schema `Evento` do OpenAPI tem `additionalProperties: true` e lista `codigo_sefaz`, `motivo`, `protocolo` e `justificativa`, mas **não** `sequencia`. A leitura acima aceita `carta_correcao.sequencia` se vier (inteiro de 1 a 20). Se a NotaBig usar outro nome (ex.: `numero_sequencial`), muda **só** esta linha. Pergunta **N12** à NotaBig (§12).

### 6.7. Erros (`dominio/erros.ts` e `infra/notabig/mapper-erros.ts`)

**Leitura do 422 de evento.** O `erroDo422` atual trata `camada: "sefaz"` lendo **uma nota** do corpo e, sem nota legível, devolve `INCERTO` (FIS-04, DV-36). Nos eventos a nota no corpo é dispensável (a nota não muda, D-5). Acréscimo: `erroDaNotabig(resposta, id, { evento: true })` faz o 422 `sefaz` devolver `RECUSADO_PELA_SEFAZ` com `extras: { camada: 'sefaz', codigoSefaz, motivo }`, lidos assim (premissa DV-42):

1. do objeto `cancelamento` ou `carta_correcao` do corpo, se existir;
2. senão, de `codigo_sefaz` e `motivo` do próprio corpo.

O `message` da NotaBig fica em `erro.message`, como hoje.

**Fragmentos de texto dos 422 sem `camada`** (premissa como a DV-26: a NotaBig não manda código por causa, N1). Comparação sem acento e sem maiúsculas, a mesma função `semAcento` do `mapper-erros.ts`:

| Fragmentos (todos presentes) | `motivoLocal` |
|------------------------------|---------------|
| `nao` e `autorizad` | `NOTA_NAO_AUTORIZADA` |
| `certificado` | `EMITENTE_SEM_CERTIFICADO` |
| `20` e `carta` | `LIMITE_DE_CARTAS_ATINGIDO` |
| `cupom` (ou `784`) | `CARTA_NAO_PERMITIDA_NO_CUPOM` |

Texto desconhecido → sem `motivoLocal` → `EVENTO_RECUSADO_PELA_NOTABIG` (422) com a mensagem da NotaBig e os `errors` em `detalhes`: nada se perde, o código só fica menos específico.

**501.** Com `statusDevolvidos: [501]`, o 501 chega ao `erroDaNotabig`, que devolve `ErroDoProvedor('RECUSADO_PELA_SEFAZ', message, 501, [], { camada: 'sefaz', codigoSefaz: '501', motivo: null, prazoEncerrado: true })`.

**Tradução (`dominio/erros.ts`).** Uma tabela única, no mesmo estilo da `REJEICOES_COM_NUMERO_QUEIMADO` (ajuste A2):

```ts
// Códigos da Sefaz que, num EVENTO, têm tradução própria. Para tratar um código novo,
// acrescente uma linha e o teste dela. O resto vira a recusa comum do evento (422).
const REJEICOES_DE_EVENTO: Record<string, { tipo: TipoDeEvento; codigo: string }> = {
  '501': { tipo: 'CANCELAMENTO', codigo: 'PRAZO_DE_CANCELAMENTO_ENCERRADO' },     // cancelamento fora do prazo
  '784': { tipo: 'CARTA_DE_CORRECAO', codigo: 'CARTA_NAO_PERMITIDA_NO_CUPOM' },   // NFC-e não aceita carta
}

// Porta de entrada da recusa da Sefaz num evento: 409 quando a tabela conhece o código
// (e ele vale para este tipo de evento); 422 comum nos outros casos.
export function traduzirRecusaDoEvento(tipo: TipoDeEvento, sefaz: { codigoSefaz: string | null; motivo: string | null }): ErroDeNegocio {
  const codigo = (sefaz.codigoSefaz ?? '').trim()
  const regra = Object.hasOwn(REJEICOES_DE_EVENTO, codigo) ? REJEICOES_DE_EVENTO[codigo] : undefined
  if (regra && regra.tipo === tipo) return erroDaRegra(regra.codigo, sefaz) // mensagens exatas da §4.3
  return tipo === 'CANCELAMENTO' ? cancelamentoRecusadoPelaSefaz(sefaz) : cartaRecusadaPelaSefaz(sefaz)
}
```

Funções novas, uma por código, com as mensagens **exatas** da §4.3: `prazoDeCancelamentoEncerrado`, `cancelamentoRecusadoPelaSefaz`, `cartaRecusadaPelaSefaz`, `cartaNaoPermitidaNoCupom`, `limiteDeCartasAtingido`, `cartaAnteriorSemResposta`, `notaNaoAutorizada`, `eventoRecusadoPelaNotabig`, `eventoEmProcessamento`. `EMITENTE_SEM_CERTIFICADO` e `NOTA_NAO_ENCONTRADA` reaproveitam as da FIS-04.

### 6.8. Repositório Prisma (`infra/prisma/registro-de-eventos-prisma.ts`)

- `@Injectable()`, recebe o `ClienteDoPrisma` (mesmo padrão do `RegistroDeNotasPrisma`; registrado com `useClass` no `fiscal.module.ts`). Só toca `fiscal.evento_da_nota`.
- `criarEnviando`: `create`; erro `P2002` na constraint `evento_cnpj_ref_tipo_ordem_unico` → `null`. Outro erro sobe.
- `listarCartas`: `findMany` com `tipo: 'CARTA_DE_CORRECAO'`, `orderBy: { ordem: 'desc' }`.
- `atualizar`: `update` por `id`; corta `motivo` em 500 caracteres.

### 6.9. HTTP (`http/eventos.controller.ts`)

```ts
// Rotas dos EVENTOS da nota (fiscal FIS-05): cancelar e corrigir. Só o admin chama.
@ApiTags('fiscal (painel)')
@Controller('v2/fiscal/nfe')
export class EventosController {
  constructor(
    private readonly cancelarNota: CancelarNota,
    private readonly corrigirNota: CorrigirNota,
  ) {}

  // Cancela a NF-e autorizada. Ação sobre a nota que já existe: 200 (D-6), não 201.
  @Post(':ref/cancelamento')
  @HttpCode(200) // POST responde 201 por padrão no Nest; aqui não criamos a nota
  @RotaDoAdmin()
  @RespostaV2(respostaDoCancelamento, 'NotaCancelada')
  async cancelar(@Req() req: Request, @Param() parametros: ParametroDaRefDto, @Body() corpo: PedidoDeCancelamentoDto) {
    // O pipe global já conferiu o cnpj e a justificativa (15 a 255 caracteres).
    return this.cancelarNota.executar({ ...contextoDaRequisicao(req), ref: parametros.ref, cnpj: corpo.cnpj, justificativa: corpo.justificativa })
  }

  // Carta de correção (só NF-e). Também 200.
  @Post(':ref/carta-correcao')
  @HttpCode(200)
  @RotaDoAdmin()
  @RespostaV2(respostaDaCarta, 'NotaCorrigida')
  async corrigir(@Req() req: Request, @Param() parametros: ParametroDaRefDto, @Body() corpo: PedidoDeCartaDto) {
    return this.corrigirNota.executar({ ...contextoDaRequisicao(req), ref: parametros.ref, cnpj: corpo.cnpj, correcao: corpo.correcao })
  }
}
```

Esquemas (`http/esquemas.ts`):

```ts
// Texto com limite contado DEPOIS de tirar os espaços das pontas ("trim").
const textoEntre = (minimo: number, maximo: number, nome: string) => {
  const mensagem = `${nome} deve ter de ${minimo} a ${maximo} caracteres.`
  return z.string({ error: mensagem }).trim().min(minimo, mensagem).max(maximo, mensagem)
}

export class PedidoDeCancelamentoDto extends createZodDto(z.object({
  cnpj: z.string({ error: MENSAGEM_DO_CNPJ }).regex(PADRAO_DO_CNPJ, MENSAGEM_DO_CNPJ),
  justificativa: textoEntre(JUSTIFICATIVA.minimo, JUSTIFICATIVA.maximo, 'A justificativa'),
})) {}

export class PedidoDeCartaDto extends createZodDto(z.object({
  cnpj: z.string({ error: MENSAGEM_DO_CNPJ }).regex(PADRAO_DO_CNPJ, MENSAGEM_DO_CNPJ),
  correcao: textoEntre(CORRECAO.minimo, CORRECAO.maximo, 'A correção'),
})) {}

// Saída: a nota (nossos nomes) + os dados do evento. Fechados (api-contract §8).
const dadosDoEvento = z.object({ codigoSefaz: z.string().nullable(), motivo: z.string().nullable(), protocolo: z.string().nullable() })
const registroDoEvento = z.object({
  id: z.string(), notaId: z.string().nullable(), cnpjEmitente: z.string(), ref: z.string(),
  tipo: z.enum(['CANCELAMENTO', 'CARTA_DE_CORRECAO']), ordem: z.number().int(), sequencia: z.number().int().nullable(),
  situacao: z.enum(['ENVIANDO', 'REGISTRADO', 'RECUSADO']), codigoSefaz: z.string().nullable(), motivo: z.string().nullable(),
  protocolo: z.string().nullable(), idDaRequisicao: z.string().nullable(), criadoEm: z.string(), atualizadoEm: z.string(),
}) // o hashDoTexto NÃO sai na resposta (não serve ao admin)

export const respostaDoCancelamento = camposDaNota.extend({ // camposDaNota: os 9 campos da nota da FIS-04, sem jaExistia/orientacao
  jaEstavaCancelada: z.boolean(),
  cancelamento: dadosDoEvento,
  registro: registroDaNota.nullable(),
  evento: registroDoEvento.nullable(),
})
export const respostaDaCarta = camposDaNota.extend({
  cartaDeCorrecao: dadosDoEvento.extend({ sequencia: z.number().int().nullable() }),
  registro: registroDaNota.nullable(),
  evento: registroDoEvento.nullable(),
})
```

> `camposDaNota` é um recorte do `respostaDaNota` da FIS-04 (os mesmos 9 campos). Extrair esse recorte para reaproveitar não muda a resposta da emissão nem da consulta: conferir com o `openapi:conferir` e os testes de rota existentes.

### 6.10. Permissões ainda não liberadas (N3) e o 403

- Hoje o token de teste pode **não** ter `nfe:cancelar` nem `nfe:corrigir` (N3 do `10`). Nesse caso a NotaBig responde 403 e a plataforma responde **503 `NOTABIG_SEM_PERMISSAO`** com a permissão na mensagem: "O token da plataforma não tem a permissão nfe:cancelar na NotaBig. Avise o suporte técnico." (tabela comum da FIS-01; o `permissao` vai no `ComoTraduzir`).
- O evento fica `RECUSADO` com `motivo: 'NOTABIG_SEM_PERMISSAO'` (nada chegou à Sefaz) e pode ser pedido de novo depois que a NotaBig liberar.
- **Nada é conferido antes** (por exemplo, chamando `/eu` a cada cancelamento): seria uma chamada a mais por pedido, contra o limite de 60/min. O roteiro de verificação real (§11) começa por `GET /v2/fiscal/eu` para ver as permissões.
- Os testes sem rede cobrem o 403 com a NotaBig falsa; o teste real fica **não verificado** até a N3.

### 6.11. Logs e segurança

- **Rotas só do admin** (`@RotaDoAdmin()`): 401 sem token ou token inválido; 403 `SEM_PERMISSAO` com token sem papel `ADMIN` (DV-35, ajuste A3).
- Linha da chamada (FIS-01 §6.11): `rota` (padrão, sem dados), `status`, `desfecho`, `requisicaoId`, `idNaNotabig`, `quem`, CNPJ **mascarado**, `ref`, `situacao` e (carta) `sequencia`.
- `Diario`: `erro` quando um evento fica `ENVIANDO` sem resposta confiável (com `ref`, CNPJ mascarado, `tipo`, `ordem` e `idDaRequisicao`); `aviso` quando uma transição de evento é recusada ou quando a NotaBig devolve 409 "ref em mais de um CNPJ".
- **Nunca no log nem no banco:** a `justificativa`, a `correcao` (só o hash, e o hash só no banco), o corpo da resposta, o XML, o token, a chave de teste, o CNPJ inteiro.
- O `cnpj` vai no **corpo** do pedido à NotaBig (como o OpenAPI pede), nunca na URL.

## 7. Decisões desta spec

| # | Decisão | Motivo | Alternativa descartada |
|---|---------|--------|------------------------|
| D-1 | `cnpj` **obrigatório** nas duas rotas e **sempre** enviado à NotaBig; o 409 "ref em mais de um CNPJ" vira 503 `NOTABIG_RESPOSTA_INESPERADA` | Mesmo critério da consulta (FIS-04 §4.2): a plataforma já exige `cnpj`; mandando sempre, o 409 não acontece | `cnpj` opcional e repassar o 409 ao admin |
| D-2 | O evento é ligado por (`cnpjEmitente`, `ref`); `notaId` opcional | Permite cancelar uma nota que esta plataforma não emitiu, como a consulta permite | Exigir o registro local da nota (bloquearia notas de testes manuais) |
| D-3 | Guardar só o **sha256** do texto, nunca o texto | A correção e a justificativa são texto livre e podem trazer dados do destinatário (endereço, nome); a regra da FIS-04 é "só situação e identificadores". O texto continua no XML do evento (FIS-06) | Guardar o texto (auditoria mais fácil, mas dado pessoal no banco) |
| D-4 | Carta: repetir com o **mesmo texto** é reenvio; texto diferente com a anterior `ENVIANDO` → 409 `CARTA_ANTERIOR_SEM_RESPOSTA` | A NotaBig não é idempotente na carta (DV-43) | Deixar mandar qualquer carta (duas cartas diferentes "no escuro", a ordem final fica incerta) |
| D-5 | Nenhum **erro** de evento muda o registro da nota | O OpenAPI diz que a nota continua autorizada; o corpo do 422 pode trazer código/motivo da recusa do evento (DV-42) | Aplicar o corpo do 422 com o `ConfirmarNota` |
| D-6 | Sucesso sempre **200** (cancelamento e carta) | Ação de negócio sobre a nota que já existe (`api-contract` §3); a linha do evento é interna | 201 quando a linha do evento é criada (o admin não lê o evento como recurso) |
| D-7 | 501 (HTTP) e código da Sefaz 501 viram **409 `PRAZO_DE_CANCELAMENTO_ENCERRADO`** | O legado usa o 501 para outro assunto; o significado no contrato é ambíguo (DV-40) | Repassar o 501 |
| D-8 | `statusDevolvidos` no cliente HTTP, por pedido | O 501 é uma resposta definitiva; o resto dos 5xx continua `INCERTO` (FIS-01). Reaproveitado pela FIS-06 (500 do sha256) | Tratar todo 5xx como resposta (perderia o "pode ter dado certo") |
| D-9 | Fragmentos de texto para os 422 sem `camada` (§6.7) | Sem código estável (N1); premissa no padrão da DV-26 | Sempre `EVENTO_RECUSADO_PELA_NOTABIG` |
| D-10 | Sem tarefa de reconciliação de eventos nesta série | Não há rota de consulta de evento na NotaBig; repetir o pedido resolve (cancelamento idempotente; carta pela D-4) | Reconciliar baixando o XML do evento (depende da sequência, DV-41) |

## 8. Ajustes em outras specs

- **[FIS-04](./SPEC-04-EMISSAO-CONSULTA-FISCAL.md)** — sem mudança de comportamento. O comentário do enum `CANCELADA` no `schema.prisma` ("o cancelamento é de outro plano") passa a citar a FIS-05. Ao implementar, acrescentar na FIS-04 a nota de revisão: "a situação `CANCELADA` passa a nascer também do cancelamento da FIS-05 (`ConfirmarNota.aplicar` com a nota devolvida pela NotaBig)".
- **[FIS-01](./SPEC-01-BASE-FISCAL.md)** — o cliente HTTP ganha `statusDevolvidos` (§6.6). Nota de revisão na FIS-01 §6.4 ao implementar: "5xx listados em `statusDevolvidos` voltam ao adaptador".
- **[FIS-06](../SPEC-06-ARQUIVOS-DA-NOTA-FISCAL.md)** — usa `statusDevolvidos` com o 500 do sha256. Quem for implementada primeiro cria o campo.

## 9. Critérios de aceite

**Cancelamento**

- [x] 1. NotaBig 200: resposta **200** com `situacao: "CANCELADA"`, `jaEstavaCancelada: false`, `cancelamento` com o código, o motivo e o protocolo **do evento** e os campos de fora iguais aos **da autorização**; evento `REGISTRADO` (ordem 1); registro da nota `CANCELADA` com o protocolo da autorização preservado. _(verificado: `cancelar-nota.test.ts` 1 e `rotas-v2-eventos.test.ts` 1)_
- [x] 2. Repetir o mesmo cancelamento: 200, `jaEstavaCancelada: true`, **a mesma** linha de evento (sem linha nova), que continua `REGISTRADO`. _(verificado: `cancelar-nota.test.ts` 2)_
- [x] 3. Nota que esta plataforma não emitiu: 200, evento com `notaId: null`, nenhum registro de nota criado. _(verificado: `cancelar-nota.test.ts` 3)_
- [x] 4. 422 `camada: "sefaz"` comum: 422 `CANCELAMENTO_RECUSADO_PELA_SEFAZ` com código e motivo na mensagem; evento `RECUSADO`; registro da nota **igual** ao de antes (inclusive `codigoSefaz` e `motivo`). _(verificado: `cancelar-nota.test.ts` 4/6)_
- [x] 5. HTTP 501 **e** 422 `sefaz` com código 501: os dois dão **409 `PRAZO_DE_CANCELAMENTO_ENCERRADO`**; nenhum dos dois responde 501. _(verificado: `cancelar-nota.test.ts` 5, `eventos-notabig.test.ts` 5 e `rotas-v2-eventos.test.ts` 5/17)_
- [x] 6. Reenvio depois de `RECUSADO`: o mesmo evento passa por `ENVIANDO` e termina `REGISTRADO`. _(verificado: `cancelar-nota.test.ts` 6)_
- [x] 7. Tempo esgotado e 503 da NotaBig: evento **continua `ENVIANDO`**, 503 `NOTABIG_SEM_RESPOSTA` com a orientação de repetir; `erro` no `Diario`; a repetição atualiza a mesma linha. _(verificado: `cancelar-nota.test.ts` 7, `eventos-notabig.test.ts` 6 e 9)_
- [x] 8. Duas chamadas simultâneas na mesma nota sem evento: **uma** linha; uma chama a NotaBig e a outra recebe 409 `EVENTO_EM_PROCESSAMENTO` sem chamar (integração com banco descartável). _(verificado: `registro-de-eventos-prisma.integracao.test.ts` 8, com barreira e banco descartável)_

**Carta de correção**

- [x] 9. NotaBig 200: resposta 200 com `cartaDeCorrecao` (com `sequencia` quando a NotaBig mandar, `null` quando não); evento `REGISTRADO` com ordem 1; a nota continua `AUTORIZADA`. _(verificado: `corrigir-nota.test.ts` 9 e 6(§10.3), `rotas-v2-eventos.test.ts` 2)_
- [x] 10. Segunda carta (texto diferente, anterior `REGISTRADO`): nova linha com ordem 2. _(verificado: `corrigir-nota.test.ts` 10)_
- [x] 11. Carta anterior `ENVIANDO`: com o **mesmo** texto → reenvio na mesma linha; com **outro** texto → 409 `CARTA_ANTERIOR_SEM_RESPOSTA` sem chamar. _(verificado: `corrigir-nota.test.ts` 11)_
- [x] 12. Registro local com `modelo: 65` → 409 `CARTA_NAO_PERMITIDA_NO_CUPOM` sem chamar; 422 `sefaz` 784 → o mesmo código. _(verificado: `corrigir-nota.test.ts` 12 e `rotas-v2-eventos.test.ts` 5/17)_
- [x] 13. 20 cartas `REGISTRADO` com sequência conhecida → 409 `LIMITE_DE_CARTAS_ATINGIDO` sem chamar; o texto "20 cartas" da NotaBig dá o mesmo código. _(verificado: `corrigir-nota.test.ts` 13 e `eventos-notabig.test.ts` 8)_
- [x] 14. 422 `sefaz` comum na carta: 422 `CARTA_RECUSADA_PELA_SEFAZ`; evento `RECUSADO`; a próxima carta aproveita a próxima ordem (a sequência da Sefaz não foi gasta). _(verificado: `corrigir-nota.test.ts` 14)_

**Gerais**

- [x] 15. Validação: `justificativa` com 14 caracteres (ou 256), `correcao` com 14 (ou 1001), `cnpj` com 13 dígitos ou ausente, `ref` com 61 caracteres → 422 `ENTRADA_INVALIDA` com **todos** os campos, sem gravar nem chamar. Espaços nas pontas não contam. _(verificado: `rotas-v2-eventos.test.ts` 15/3)_
- [x] 16. 403 da NotaBig → 503 `NOTABIG_SEM_PERMISSAO` com `nfe:cancelar` (ou `nfe:corrigir`) na mensagem; evento `RECUSADO` com esse `motivo`. _(verificado: `cancelar-nota.test.ts` 16, `corrigir-nota.test.ts` 16 e `rotas-v2-eventos.test.ts` 5/17)_
- [x] 17. 401, 404, 429, 409 ("mais de um CNPJ") e 2xx fora do formato: códigos, status e situação do evento da §4.3, com `detalhes: null`. _(verificado: `cancelar-nota.test.ts` 17 e `rotas-v2-eventos.test.ts` 5/17)_
- [x] 18. Nenhum log contém a justificativa, a correção, o token, a chave de teste, o corpo da resposta ou o CNPJ inteiro (varredura do log); a tabela guarda só o hash. _(verificado: `eventos-notabig.test.ts` 18, `rotas-v2-eventos.test.ts` 18/6 e `cancelar-nota.test.ts` 1: a tabela só tem o hash)_
- [x] 19. Sem token 401; token sem papel `ADMIN` 403 `SEM_PERMISSAO`, nas duas rotas. _(verificado: `rotas-v2-eventos.test.ts` 19/4)_
- [x] 20. A migração aplica num banco descartável, cria só o que a §5.2 lista no schema `fiscal` e não toca o `public`; `prisma migrate status` em dia; `registro-de-eventos-prisma.integracao.test.ts` verde. _(verificado: migração aplicada em banco descartável com `prisma migrate status` em dia; `registro-de-eventos-prisma.integracao.test.ts` 6/20)_
- [x] 21. `openapi.json` com as duas rotas (200, 401, 403, 404, 409, 422, 429, 503); `typecheck`, `fronteiras`, `openapi:conferir` e a suíte inteira verdes. _(verificado: `npm run openapi:conferir`, `typecheck`, `fronteiras` e a suíte inteira verdes — ver o CHANGELOG)_
- [ ] 22. **Teste real em homologação** (§11), com o usuário. **Não verificável** sem a N3. _(**não verificado**: teste real é do usuário; depende da N3, do `.env` e da janela até 2026-12-19)_

## 10. Casos de teste

Sem banco e sem rede, exceto a §10.5.

### 10.1. `testes/evento.test.ts`

1. `situacaoAntesDeEnviarOEvento`: `null` → `ENVIANDO`; `ENVIANDO`, `RECUSADO` → `ENVIANDO`; `REGISTRADO` → `null`.
2. `eventoPodeIrPara`: as 9 combinações (teste em tabela).
3. `hashDoTexto`: 64 caracteres hexadecimais; `"  abc  "` e `"abc"` dão o mesmo hash; textos diferentes dão hashes diferentes.

### 10.2. `testes/cancelar-nota.test.ts` (portas em memória)

1. Cada linha da tabela §4.3 do cancelamento: situação do evento, situação da nota, código e status.
2. Repetição sobre `REGISTRADO`: não grava `ENVIANDO`, chama a NotaBig, devolve `jaEstavaCancelada: true`.
3. Sem registro local da nota: evento com `notaId: null`; `ConfirmarNota` não cria nota.
4. `criarEnviando` devolve `null` → 409 `EVENTO_EM_PROCESSAMENTO`, zero chamadas.
5. NotaBig não configurada → zero gravações e zero chamadas.
6. 422 `sefaz` com corpo de nota cujo `codigo_sefaz` é diferente do registro → registro da nota **inalterado** (D-5).
7. `anexarRegistro` `true` e `false`: `registro` e `evento` preenchidos ou `null`.

### 10.3. `testes/corrigir-nota.test.ts` (portas em memória)

1. Cada linha da tabela §4.3 da carta.
2. Ordem: primeira carta 1, segunda 2; carta recusada pela Sefaz ocupa a ordem e a próxima recebe a seguinte.
3. Pendente com o mesmo hash → mesma linha; com outro hash → 409 sem chamada.
4. Registro local `modelo: 65` → 409 sem chamada.
5. 20 cartas `REGISTRADO` com sequência → 409 sem chamada; 19 → chama.
6. `sequencia` ausente na resposta → evento com `sequencia: null`, resposta com `sequencia: null`.

### 10.4. Adaptador, mappers e cliente (servidor HTTP falso; testes de contrato com a NotaBig)

Os corpos de resposta vêm de `testes/apoio/exemplos-notabig.ts`, copiados dos schemas e exemplos do OpenAPI de referência com dados **fictícios** (CNPJ `11222333000181`, ref `andre-0001`).

1. `cancelar`: `POST /nfe/andre-0001/cancelamento`, corpo `{ "justificativa": ..., "cnpj": "11222333000181" }`, cabeçalhos `Authorization`, `X-Request-Id`, `X-Chave-Teste` (quando configurada) e `Content-Type: application/json`; ref com `/` vai codificada.
2. `corrigir`: `POST /nfe/andre-0001/carta-correcao`, corpo `{ "correcao": ..., "cnpj": ... }`.
3. `lerNotaCancelada`: `ja_estava_cancelada` ausente → `false`; `cancelamento.codigo_sefaz` → `codigoSefaz`; `justificativa` descartada; campo extra descartado.
4. `lerNotaCorrigida`: com e sem `carta_correcao.sequencia`; sequência 0 ou 21 → `INCERTO` (fora do formato).
5. 501 com `statusDevolvidos: [501]` → `RECUSADO_PELA_SEFAZ` com `prazoEncerrado`; o mesmo 501 **sem** a lista (outra rota) → `INCERTO` (comportamento atual preservado).
6. 503 no cancelamento → `INCERTO` (não está na lista).
7. 422 `sefaz` sem nota legível no corpo, num evento → `RECUSADO_PELA_SEFAZ` com código e motivo (não `INCERTO`, diferente da emissão).
8. Fragmentos de texto (com e sem acento, maiúsculas) → `motivoLocal` certo; texto desconhecido → sem `motivoLocal`.
9. Uma chamada por pedido, inclusive no tempo esgotado (sem retentativa).
10. `erros.test.ts`: `traduzirRecusaDoEvento` com 501 no cancelamento (409), 501 na carta (422 comum: a regra é só do cancelamento), 784 na carta (409), outro código (422); `Object.hasOwn` (código `"constructor"` não acha nada).

### 10.5. `testes/registro-de-eventos-prisma.integracao.test.ts` (PostgreSQL descartável)

1. `criarEnviando` + `buscarCancelamento`; segunda criação com a mesma (cnpj, ref, tipo, ordem) → `null`.
2. Duas criações simultâneas (`Promise.all`) → uma linha.
3. `listarCartas` em ordem decrescente de `ordem`.
4. `atualizar` com `motivo` de 600 caracteres → 500 gravados.
5. Relação: evento com `notaId` de uma nota existente; apagar a nota com evento falha (`Restrict`); `notaId: null` aceito.
6. A tabela está em `fiscal.evento_da_nota`; nada no `public`.

### 10.6. `testes/rotas-v2.test.ts` (acréscimos; porta em memória no lugar do banco)

1. `POST .../cancelamento` → 200 com o envelope `{ data }` e os campos em `camelCase`; sem `snake_case` na resposta.
2. `POST .../carta-correcao` → 200.
3. Corpo inválido → 422 com a lista de campos.
4. Sem token 401; não admin 403.
5. 409 e 503 no formato `{ erro: { codigo, mensagem, detalhes } }`.
6. Varredura do log da rota: nem a justificativa nem a correção aparecem.

## 11. Verificação real em homologação (skill `verify`, com o usuário)

Pré-requisitos: N3 liberada (o `GET /v2/fiscal/eu` mostra `nfe:cancelar` e `nfe:corrigir`), `apps/api/.env` preenchido pelo usuário (o agente não lê), `FISCAL_AMBIENTES_LIBERADOS=2`, `FISCAL_ANEXAR_REGISTRO=true`, janela de teste da NotaBig aberta (até **2026-12-19**, ou renovada pela N10). **Toda chamada real com a confirmação do usuário na hora.** Refs com o prefixo `andre-`; números combinados com o usuário.

| # | Passo | Esperado |
|---|-------|----------|
| 1 | `GET /v2/fiscal/eu` | 200 com `nfe:cancelar` e `nfe:corrigir` em `permissoes`. Sem elas: parar aqui (o resto daria 503 `NOTABIG_SEM_PERMISSAO`) |
| 2 | Emitir uma NF-e nova (`POST /v2/fiscal/nfe`, FIS-04) e consultar até `AUTORIZADA` | 201 e depois 200 `AUTORIZADA` |
| 3 | `POST .../carta-correcao` com uma correção de 15 a 1000 caracteres | 200; anotar se `cartaDeCorrecao.sequencia` veio (responde a DV-41/N12) |
| 4 | Repetir a carta com **outro** texto | 200 com a próxima sequência (a carta nova substitui a anterior) |
| 5 | `POST .../cancelamento` com justificativa de 15 a 255 caracteres | 200 `CANCELADA`, `jaEstavaCancelada: false`; `GET /v2/fiscal/nfe/{ref}` mostra `CANCELADA` |
| 6 | Repetir o cancelamento | 200 `jaEstavaCancelada: true`, a mesma linha de evento |
| 7 | Carta numa nota cancelada | 409 `NOTA_NAO_AUTORIZADA` ou 422 da Sefaz: **anotar** o texto e o status reais (confere os fragmentos da §6.7) |
| 8 | Cancelar uma nota que não existe (`andre-inexistente`) | 404 `NOTA_NAO_ENCONTRADA` |
| 9 | Log da sessão | Sem justificativa, correção, token, chave de teste ou CNPJ inteiro |

O prazo de cancelamento (501) **não** dá para provocar em homologação sem esperar o prazo da Sefaz: fica coberto só pelos testes sem rede.

## 12. O que depende do usuário ou da NotaBig

| # | Quem | O quê | Bloqueia |
|---|------|-------|----------|
| 1 | Usuário → NotaBig | **N3:** liberar `nfe:cancelar` e `nfe:corrigir` no token de teste | Teste real (§11) |
| 2 | Usuário → NotaBig | **N10:** renovar o acesso de teste (vale até 2026-12-19) | Teste real depois de 19/12 |
| 3 | Usuário → NotaBig | **N11 (nova):** o "fora do prazo → 501" do cancelamento é o **status HTTP 501** ou o **código da Sefaz 501** dentro de um 422 `camada: "sefaz"`? Qual o corpo? (DV-40) | Não (a spec trata os dois) |
| 4 | Usuário → NotaBig | **N12 (nova):** a resposta da carta (`carta_correcao`) traz a **sequência**? Com que nome? (DV-41) | Não; sem ela a FIS-06 parte B depende de o admin saber a sequência |
| 5 | Usuário → NotaBig | **N13 (nova):** no 422 `camada: "sefaz"` de um evento, `codigo_sefaz` e `motivo` são os da **recusa do evento** ou os da autorização? Vem um objeto `cancelamento`/`carta_correcao`? (DV-42) | Não |
| 6 | Usuário → NotaBig | **N14 (nova):** repetir a mesma carta (mesmo texto) depois de um 503 gasta outra sequência? Há como consultar as cartas de uma nota? (DV-43) | Não |
| 7 | Usuário | Aprovar as decisões D-1 a D-10, em especial **D-3** (não guardar o texto) e **D-6** (200 em vez de 201) | Ativar a spec |
