# Fiscal 07 — Numeração, inutilização e reconciliação de notas pendentes

| Campo        | Valor |
|--------------|-------|
| Status       | Concluída (2026-12-14) |
| Lugar        | Sistema novo (`apps/api/prisma/`, `apps/api/src/plataforma/config/`, `apps/api/src/modulos/fiscal/`) |
| Fase         | 3 · Fiscal, construção antecipada ([ADR-001 do fiscal](../../../docs/fiscal/adr/ADR-001-CONSTRUIR-ANTES-DAS-FASES-1-E-2.md), aceita em 2026-12-12) |
| Dependências | [FIS-01](./SPEC-01-BASE-FISCAL.md), [FIS-03](./SPEC-03-CONFERENCIA-FISCAL.md), [FIS-04](./SPEC-04-EMISSAO-CONSULTA-FISCAL.md); premissa: ajustes A1 a A5 de 2026-12-13 (em especial o **A2**: rejeições 539 e 206 viram `NUMERO_JA_USADO` e `NUMERO_INUTILIZADO`). Independente da FIS-05 e da FIS-06. **Decisão U2 pendente** (quadro abaixo). Para o teste real da parte (b): **N3** (`nfe:inutilizar` no token de teste) |
| Bloqueia     | Ponte com o ERP (FIS-09, planejada): o ERP não manda mais o número se a U2 confirmar "a plataforma aloca" |
| Referência   | OpenAPI da NotaBig (cópia de referência em `docs/fiscal-v2/notabig-openapi-referencia.yml` da `feat/plataforma`): `POST /nfe/inutilizacao`, schemas `PedidoInutilizacao`, `Inutilizacao`, `ErroInutilizacao`, `PedidoNota` (`numero`, `serie` 0 a 889), `GET /nfe/{ref}`, limites de pedidos; plano [`09`](../../../../docs/fiscal-v2/09-plano-primeira-entrega-notabig.md) §4.6 e §6; [`10`](../../../../docs/fiscal-v2/10-pendencias-e-divergencias-notabig.md) §3, §4 (N5, N6, N7) e §5 (U2); [`08`](../../../../docs/fiscal-v2/08-emissao-nfe.md) §4 (tarefa `conferir-pendentes`); agendador `apps/api/src/plataforma/agendador/agendador.ts`; tarefas do backup `apps/api/src/modulos/backup/infra/tarefas-agendadas.ts` |

> **Revisão 1 (2026-12-14) — implementação (decisões aprovadas pelo usuário; desvios registrados aqui em vez de edição silenciosa):**
> - **U2 decidida pelo usuário: a plataforma aloca o número** (D-1, DV-47). O quadro "decisão pendente" abaixo fica como histórico. Aprovadas também D-2 (semente manual por série), D-8 (até 1000 números por faixa), D-9 (guardar a justificativa da inutilização) e D-12 (gravação condicional no `ConfirmarNota`), e as demais D-x.
> - **Ordem e commits:** parte (c) primeiro, com a migração **inteira** e as variáveis (commit próprio), depois (b) e (a), como no roteiro §7.2. Migração: `apps/api/prisma/migrations/20261213182910_fiscal_numeracao_inutilizacao/` (gerada com `migrate dev --create-only` em banco descartável e revisada: só o que a §5.2 lista; nada no `public`, nenhuma coluna mudada em `fiscal.nota`).
> - **Prova de biblioteca (roteiro passo 12):** transação interativa do Prisma 7 com o `@prisma/adapter-pg`, `SELECT ... FOR UPDATE` dentro dela e o nome da chave composta (`cnpjEmitente_ambiente_modelo_serie`) conferidos num teste descartável (20 alocações simultâneas deixaram o contador em 21; um erro dentro da transação desfez o avanço). Depois apagado; a mesma prova ficou nos testes de integração.
> - **Lista de números para inutilizar (§6.1.5):** em vez do `generate_series` no SQL, a infra busca só o que está **ocupado** (notas vivas, números queimados por 539/206 e faixas `ENVIANDO`/`INUTILIZADA`) e a função pura `numerosSemNota` (`dominio/numeracao.ts`) anda pelos buracos. Mesma regra, mas o custo não depende do tamanho do intervalo: um `PUT` que pule centenas de milhões de números não trava a consulta (teste de integração com salto até 900 milhões).
> - **Porta `RegistroDeNotas`:** o `criarEnviando` da FIS-04 **saiu** (substituído por `reservarNumeroECriar`, como pede a §8); os testes antigos usam o atalho `testes/apoio/criar-nota.ts`. Ganhou também `numerosComNotaViva` (a conferência local da inutilização) e o tipo `Serie`.
> - **`EmitirNota`** recebe o `Diario` (avisos de números pulados e de contador atrás da Sefaz). O aviso do 539/206 só sai quando o pedido veio **sem** `numero` (número alocado pela plataforma).
> - **Mensagem do 539/206 (§8):** para não ficar com dois parênteses seguidos, o trecho virou "Envie a nota com uma ref nova e OUTRO número (ou sem o campo numero, para a plataforma escolher o próximo); a plataforma recusa a mesma ref com outro número: REF_JA_USADA_COM_OUTRO_NUMERO." O código e o resto não mudaram.
> - **`NUMERO_JA_USADO` local:** sem nota que use o número (ele está numa faixa inutilizada), a mensagem não traz a ref: "O número N da série S já foi dado a outra nota ou está numa faixa inutilizada. Envie sem o campo numero para usar o próximo."
> - **Inutilização:** o `ano` é conferido no pipe (contra o relógio real, para voltar com os outros campos) e de novo no caso de uso (contra o `Relogio`). No 563/206 a NotaBig não manda corpo de inutilização: a resposta 200 é montada com a faixa pedida (`protocolo: null`). Um 409 da NotaBig (fora do contrato) deixa a faixa como está e responde 503 `NOTABIG_RESPOSTA_INESPERADA`. A justificativa é guardada (D-9), mas **não** volta no `registro` da resposta.
> - **Reconciliação:** a execução conta `ATUALIZADA` só quando **ela** gravou (o `idDaRequisicao` do registro é o da chamada); se a consulta manual gravou antes, conta `SEM_MUDANCA` (critério 24). O resumo ganhou `inesperadas` (409 e falhas nossas, que nunca derrubam a execução). O token do `Diario` passou a morar em `infra/tarefas-agendadas.ts` (o `fiscal.module.ts` reexporta), para a tarefa não importar o módulo.
> - **`ConfirmarNota`:** além das mudanças de situação, as gravações "só o id da última chamada" (INCERTO, EM_ANDAMENTO) também são condicionais; perdendo a corrida, devolve o registro relido.
> - **Configuração:** a linha vazia do `.env` (`FISCAL_RECONCILIACAO_ATIVA=`) vale o padrão (`false` e `15`). No `.env.example` ficaram só os nomes, sem valor.
> - **Fora do módulo (só testes):** os arquivos de integração rodam um por vez (`fileParallelism: false`, desde a FIS-05).
> - **Não verificado:** critério 29 (teste real em homologação), que depende do `.env` do usuário, da N3 (`nfe:inutilizar`) e da janela até 2026-12-19. Roteiro no [ROTEIRO](../ROTEIRO-IMPLEMENTACAO.md) §7.7.

> ### ⚠️ Decisão do usuário pendente (U2) — quem aloca o número da nota
>
> O `10` §3 e §5 deixam em aberto **quem escolhe** o `numero` da nota: a **plataforma** (um contador no schema `fiscal`) ou o **ERP** (como a Focus faz hoje, a confirmar). **A decisão ainda NÃO foi tomada.** Esta spec adota a **recomendação** do `10` (U2: "a plataforma aloca, porque o ERP pode estar offline ou duplicado") como **PREMISSA**.
>
> - **O que a premissa muda:** `numero` passa a **opcional** na emissão; sem ele, a plataforma dá o próximo número da série (parte a).
> - **Alternativa (o ERP aloca):** `numero` continua obrigatório; o contador vira só "o maior número visto" (para listar buracos); as rotas `PUT`/`GET` de numeração ficam só de consulta. A parte (b) e a parte (c) **não mudam**.
> - **Impacto de trocar depois:** se a U2 decidir pelo ERP **depois** de implementada a parte (a), remove-se o caminho "sem número" do `emitir-nota.ts` e do schema da rota (o resto continua valendo). Por isso a parte (a) é a **última** do roteiro desta spec: dá para implementar (b) e (c) antes da decisão.
> - Divergência registrada: **DV-47**.

## 1. Objetivo

Três partes ligadas ao mesmo problema: **cada número de nota tem de ser usado uma vez só, e o nosso registro tem de dizer a verdade sobre ele.**

- **(a) Numeração:** um contador **atômico** por (CNPJ, ambiente, modelo, série) no schema `fiscal`, para a plataforma dar o próximo número sem repetir, mesmo com duas emissões ao mesmo tempo; regras para número informado × alocado; e a lista dos números que ficaram sem nota (buracos), que a lei manda **inutilizar**.
- **(b) Inutilização:** declarar à Sefaz, pela NotaBig, que uma faixa de números **não** será usada, com registro local da faixa e ligação com o contador.
- **(c) Reconciliação:** uma tarefa agendada que fecha notas antigas em `ENVIANDO` e `PROCESSANDO` consultando a NotaBig, sem estourar o limite de pedidos e sem brigar com a consulta manual.

## 2. Escopo

**Dentro do escopo**

- (a) Tabela `fiscal.numeracao`; `GET` e `PUT /v2/fiscal/numeracao/{cnpj}`; `numero` opcional em `POST /v2/fiscal/nfe`; alocação na mesma transação que cria o registro da nota; lista de números para inutilizar.
- (b) Tabela `fiscal.inutilizacao`; `POST /v2/fiscal/nfe/inutilizacao`; avanço do contador quando a faixa passa do próximo número.
- (c) Caso de uso `reconciliar-notas-pendentes.ts`, tarefa `fiscal.reconciliar-notas-pendentes` no `Agendador` (pg-boss), variáveis `FISCAL_RECONCILIACAO_ATIVA` e `FISCAL_RECONCILIACAO_IDADE_MINIMA_MINUTOS`, gravação **condicional** no registro da nota (vale também para a emissão e a consulta).
- Uma migração para as duas tabelas e o índice novo de `fiscal.nota` (descrita; criada na implementação).

**Fora do escopo**

| Item | Onde fica |
|------|-----------|
| Importar a numeração atual das lojas (Focus/legado) para o contador | Ponte com o ERP (FIS-09) e virada da Focus (FIS-12). Nesta fase a semente é manual (`PUT`), por série |
| Inutilizar automaticamente os buracos | Não: inutilizar é irreversível e tem prazo legal (até o dia 10 do mês seguinte). A plataforma **lista**; o admin decide. Lembrete automático: FIS-11 (operação), planejada |
| Unicidade de número no banco (DV-11) | Continua **sem** (FIS-04 D-1): a garantia passa a ser a alocação com bloqueio de linha (D-3) |
| Reconciliar **eventos** (cancelamento, carta) | Não há rota de consulta de evento na NotaBig (FIS-05 D-10) |
| NFC-e (modelo 65) e produção | FIS-08 e FIS-11 (planejadas). As travas de modelo e ambiente da FIS-03 valem para as rotas novas |
| Painel (telas) | Nenhuma tela nesta série |

## 3. Arquivos afetados

| Arquivo | Ação | O quê | Parte |
|---------|------|-------|:-----:|
| `apps/api/prisma/schema.prisma` | alterar | Models `Numeracao`, `Inutilizacao`, enum `SituacaoDaInutilizacao`; índice novo em `Nota` (§5.1) | a, b, c |
| `apps/api/prisma/migrations/<carimbo>_fiscal_numeracao_inutilizacao/migration.sql` | criar | Gerada num banco descartável e revisada (§5.2) | a, b, c |
| `apps/api/src/plataforma/config/configuracao.ts`, `apps/api/.env.example` | alterar | `FISCAL_RECONCILIACAO_ATIVA` e `FISCAL_RECONCILIACAO_IDADE_MINIMA_MINUTOS` (§6.3.2). **Fora do módulo**: no mesmo molde das variáveis `FISCAL_*` da FIS-01, que já moram ali | c |
| `modulos/fiscal/dominio/numeracao.ts` | criar | Regras puras da numeração: `decidirNumero`, faixa, números para inutilizar (§6.1.2) | a |
| `modulos/fiscal/dominio/inutilizacao.ts` | criar | UFs, limites da faixa, ano, situações e transições (§6.2.1) | b |
| `modulos/fiscal/dominio/erros.ts` | alterar | Códigos da §4.5; mensagem do `NUMERO_JA_USADO` da Sefaz (§8) | a, b |
| `modulos/fiscal/aplicacao/portas/registro-de-notas.ts` | alterar | `reservarNumeroECriar`, `buscarPorId`, `listarPendentes`, `atualizarSeNaoMudou` (§6.1.3 e §6.3.4) | a, c |
| `modulos/fiscal/aplicacao/portas/numeracao.ts` | criar | Porta `Numeracao` (semear, consultar, números para inutilizar) | a |
| `modulos/fiscal/aplicacao/portas/registro-de-inutilizacoes.ts` | criar | Porta `RegistroDeInutilizacoes` | b |
| `modulos/fiscal/aplicacao/portas/emissor-fiscal.ts` | alterar | `inutilizar` e tipos (§6.2.3); `numero` opcional no `PedidoDeNota` | a, b |
| `modulos/fiscal/aplicacao/portas/relogio.ts` | alterar | `esperar(ms)` para a pausa da tarefa (testável) | c |
| `modulos/fiscal/aplicacao/portas/diario.ts` | alterar | `info(mensagem, dados?)` para o resumo da tarefa | c |
| `modulos/fiscal/aplicacao/emitir-nota.ts` | alterar | Alocação do número (§6.1.4) | a |
| `modulos/fiscal/aplicacao/confirmar-nota.ts` | alterar | Gravação condicional (§6.3.4) | c |
| `modulos/fiscal/aplicacao/numeracao/consultar-numeracao.ts`, `numeracao/semear-numeracao.ts` | criar | Casos de uso das rotas de numeração | a |
| `modulos/fiscal/aplicacao/inutilizar-numeros.ts` | criar | Caso de uso da inutilização (§6.2.2) | b |
| `modulos/fiscal/aplicacao/tarefas/reconciliar-notas-pendentes.ts` | criar | Caso de uso da tarefa (§6.3.3) | c |
| `modulos/fiscal/infra/prisma/registro-de-notas-prisma.ts` | alterar | Alocação com `SELECT ... FOR UPDATE`, pendentes, gravação condicional | a, c |
| `modulos/fiscal/infra/prisma/numeracao-prisma.ts`, `registro-de-inutilizacoes-prisma.ts` | criar | Implementações Prisma | a, b |
| `modulos/fiscal/infra/notabig/emissor-notabig.ts`, `mapper-erros.ts`, `mapper-resposta.ts` | alterar | `inutilizar`, leitura do 422 da inutilização (`numeros_usados`) | b |
| `modulos/fiscal/infra/tarefas-agendadas.ts` | criar | Liga ou desliga a tarefa no boot (mesmo molde do backup) | c |
| `modulos/fiscal/infra/relogio-do-sistema.ts`, `infra/diario-pino.ts` | alterar | `esperar` e `info` | c |
| `modulos/fiscal/http/numeracao.controller.ts`, `http/inutilizacao.controller.ts` | criar | Rotas das partes (a) e (b) | a, b |
| `modulos/fiscal/http/esquemas.ts` | alterar | `numero` opcional na emissão; corpos e respostas novos | a, b |
| `modulos/fiscal/fiscal.module.ts` | alterar | Tokens, casos de uso, controllers e a tarefa | a, b, c |
| `modulos/fiscal/testes/...` | criar/alterar | §10 | a, b, c |
| `apps/api/openapi.json` | alterar | Regerado | a, b |

## 4. Contrato da API

### 4.1. `POST /v2/fiscal/nfe` — `numero` opcional (parte a)

Só muda o campo `numero` do corpo (FIS-03 §6.5 e FIS-04 §4.1). O resto da rota é o da FIS-04.

| `numero` no pedido | Registro da `ref` | Contador da série | O que acontece |
|--------------------|-------------------|-------------------|----------------|
| ausente | já existe | — | Usa o número do registro (repetição ou reenvio da mesma nota) |
| ausente | não existe | existe | **Aloca** o próximo número (§6.1.3) |
| ausente | não existe | não existe | 409 `NUMERACAO_NAO_INICIADA`, sem gravar nem chamar |
| informado | já existe com outro número | — | 409 `REF_JA_USADA_COM_OUTRO_NUMERO` (como hoje) |
| informado | não existe | não existe | Aceita sem contador (comportamento atual da FIS-04: a NotaBig garante) |
| informado ≥ próximo | não existe | existe | Aceita; o contador vai para `numero + 1`; os números pulados viram buraco (aviso no `Diario`) |
| informado < próximo | não existe | existe | Aceita **só** se o número estiver **livre** (§6.1.2); senão 409 `NUMERO_JA_USADO` local |

A **conferência** (`POST /v2/fiscal/nfe/conferir`) continua exigindo `numero` (DV-54): ela não grava nem aloca.

### 4.2. `GET /v2/fiscal/numeracao/{cnpj}?ambiente=2&modelo=55&serie=1` (parte a)

| Item | Valor |
|------|-------|
| Quem chama | Admin · `@RotaDoAdmin()`. Não chama a NotaBig |
| Entrada | `cnpj` (14 dígitos) no caminho; `ambiente` (1 ou 2), `modelo` (55 ou 65) e `serie` (1 a 889) na query, os três obrigatórios |
| Sucesso | 200 |
| Erros | 422 `ENTRADA_INVALIDA`; 404 `NUMERACAO_NAO_INICIADA` (não há contador para esta série) |

```json
{
  "data": {
    "cnpjEmitente": "11222333000181", "ambiente": 2, "modelo": 55, "serie": 1,
    "numeroInicial": 1,
    "proximoNumero": 42,
    "numerosParaInutilizar": [
      { "numero": 7, "situacao": "SEM_REGISTRO", "ref": null },
      { "numero": 9, "situacao": "RECUSADA", "ref": "andre-0009" },
      { "numero": 12, "situacao": "REJEITADA", "ref": "andre-0012" }
    ],
    "haMaisNumeros": false,
    "atualizadaEm": "2026-12-13T18:00:00.000Z"
  }
}
```

- `numerosParaInutilizar`: números entre `numeroInicial` e `proximoNumero - 1` que **não viraram nota** (§6.1.5), em ordem crescente, **até 200**; `haMaisNumeros: true` quando há mais.
- `situacao`: `SEM_REGISTRO` (o número foi pulado ou dado e a gravação não aconteceu), `RECUSADA` (a nota nunca chegou à Sefaz) ou `REJEITADA` (a Sefaz rejeitou e ninguém reenviou; **atenção**: reenviar a mesma `ref` ainda é possível, então o admin decide entre reenviar e inutilizar).

### 4.3. `PUT /v2/fiscal/numeracao/{cnpj}` (parte a): semear ou avançar o contador

| Item | Valor |
|------|-------|
| Quem chama | Admin · `@RotaDoAdmin()`. Não chama a NotaBig |
| Corpo | `{ "ambiente": 2, "modelo": 55, "serie": 1, "proximoNumero": 1 }` (`proximoNumero` de 1 a 999.999.999) |
| Sucesso | **201** quando cria o contador (`numeroInicial` = `proximoNumero`); **200** quando avança ou quando o valor é o mesmo |
| Travas | `modelo` e `ambiente` liberados (409 `MODELO_NAO_LIBERADO`, `AMBIENTE_NAO_LIBERADO`, como na emissão) |
| Erro | `proximoNumero` **menor** que o atual → 409 `NUMERACAO_NAO_VOLTA` |

Resposta: o mesmo corpo do `GET`. Avançar o contador **pula** números, que passam a aparecer em `numerosParaInutilizar` (é a lei: número pulado se inutiliza).

> **Por que a semente é manual:** um CNPJ que já emitiu notas em outro sistema (a Focus, no legado) tem números usados que a plataforma não conhece. Começar em 1 queimaria números com a rejeição 539. O admin informa de onde começar (D-2).

### 4.4. `POST /v2/fiscal/nfe/inutilizacao` (parte b)

| Item | Valor |
|------|-------|
| Quem chama | Admin · `@RotaDoAdmin()` |
| NotaBig | `POST /nfe/inutilizacao` (permissão `nfe:inutilizar`). Sem `Idempotency-Key`. Pedir de novo a mesma faixa devolve a mesma inutilização. Número que já virou nota na NotaBig é recusado antes da Sefaz (número de nota **rejeitada** pode) |
| Corpo | Nossos nomes (`camelCase`, D-7); a infra traduz para os da NotaBig (`numero_inicial`...) |
| Sucesso | **201** quando esta chamada criou o registro da faixa; **200** quando ele já existia (mesmo padrão da emissão, FIS-04 D-7) |

| Campo | Regra | NotaBig |
|-------|-------|---------|
| `cnpj` | texto, 14 dígitos | `cnpj` |
| `uf` | 2 letras maiúsculas, uma das 27 UFs | `uf` |
| `ambiente` | 1 ou 2, liberado (409 senão) | `ambiente` |
| `modelo` | 55 ou 65, padrão **55**; liberado (409 senão) | `modelo` (sempre enviado) |
| `serie` | inteiro de **0 a 889** (o contrato aceita 0; a emissão desta plataforma usa 1 a 889: DV-54) | `serie` |
| `numeroInicial`, `numeroFinal` | inteiros de 1 a 999.999.999, `numeroFinal ≥ numeroInicial`, faixa com **no máximo 1000 números** (D-8, DV-50) | `numero_inicial`, `numero_final` |
| `ano` | inteiro de 2006 até o ano atual (fuso de São Paulo); **padrão: o ano atual** | `ano` (sempre enviado) |
| `justificativa` | texto de 15 a 255 caracteres (depois do `trim`) | `justificativa` |

Exemplo (dados fictícios):

```json
{ "cnpj": "11222333000181", "uf": "CE", "ambiente": 2, "modelo": 55, "serie": 1,
  "numeroInicial": 20, "numeroFinal": 25, "ano": 2026, "justificativa": "Numeros pulados por falha no sistema" }
```

Saída:

```json
{
  "data": {
    "cnpjEmitente": "11222333000181", "ambiente": 2, "modelo": 55, "serie": 1, "ano": 2026,
    "numeroInicial": 20, "numeroFinal": 25,
    "jaEstavaInutilizada": false,
    "codigoSefaz": "102", "motivo": "Inutilizacao de numero homologado", "protocolo": "323260000500001",
    "registro": null
  }
}
```

`registro` é o nosso registro da faixa com `FISCAL_ANEXAR_REGISTRO=true`; senão `null`. A `justificativa` não volta (o admin acabou de mandá-la).

### 4.5. Erros (acrescentam à tabela comum da FIS-01 §4.2)

**Numeração (parte a)** — todos com `detalhes: null`, sem chamar a NotaBig:

| Situação | Status | `codigo` | `mensagem` |
|----------|:------:|----------|------------|
| Emissão sem `numero` e série sem contador | 409 | `NUMERACAO_NAO_INICIADA` | "A numeração da série `<serie>` (modelo `<modelo>`, ambiente `<ambiente>`) deste CNPJ ainda não foi iniciada. Defina o próximo número com PUT /v2/fiscal/numeracao/`<cnpj>` ou informe o campo numero." |
| `GET` de série sem contador | 404 | `NUMERACAO_NAO_INICIADA` | a mesma |
| Número informado menor que o próximo e **não livre** | 409 | `NUMERO_JA_USADO` | "O número `<n>` da série `<serie>` já foi dado a outra nota (ref `<ref>`) ou está numa faixa inutilizada. Envie sem o campo numero para usar o próximo." (o código já existe; a mensagem é desta origem) |
| Contador chegou a 999.999.999 | 409 | `NUMERACAO_ESGOTADA` | "A série `<serie>` chegou ao último número permitido. Use outra série." |
| `PUT` com `proximoNumero` menor que o atual | 409 | `NUMERACAO_NAO_VOLTA` | "O próximo número desta série já é `<atual>`. A numeração não volta para trás: números já dados podem ter virado nota. Para usar um número sem nota, informe-o no campo numero da emissão." |

**Inutilização (parte b):**

| Situação | Registro da faixa | Status | `codigo` | `mensagem` |
|----------|-------------------|:------:|----------|------------|
| Corpo inválido (inclui faixa invertida, maior que 1000, ano fora) | — | 422 | `ENTRADA_INVALIDA` | lista de campos |
| Local: número da faixa com nota **viva** no nosso registro (`ENVIANDO`, `PROCESSANDO`, `AUTORIZADA`, `CANCELADA`, `DENEGADA`) | não cria | 409 | `FAIXA_COM_NOTA_EMITIDA` | "Os números `<lista>` desta faixa já viraram nota (ou podem ter virado) e não podem ser inutilizados. Peça a inutilização sem esses números." (lista com até 20 números e "e mais N") |
| Local: faixa **cruza** outra faixa nossa `ENVIANDO` | não cria | 409 | `INUTILIZACAO_EM_PROCESSAMENTO` | "Há um pedido de inutilização desta série que cruza esta faixa e ainda não terminou. Repita aquele pedido (mesma faixa) antes." |
| Local: faixa **cruza** outra faixa nossa `INUTILIZADA` (sem ser idêntica) | não cria | 409 | `FAIXA_JA_INUTILIZADA_EM_PARTE` | "Os números `<inicio>` a `<fim>` desta série já foram inutilizados. Peça só os números que faltam." |
| Corrida: outra chamada criou a mesma faixa neste instante | o da outra | 409 | `INUTILIZACAO_EM_PROCESSAMENTO` | a mesma |
| NotaBig 200 | `INUTILIZADA` + código, motivo, protocolo | 201 ou 200 | — | — |
| NotaBig 422 com `numeros_usados` não vazio | `RECUSADA` (`motivo`: `FAIXA_COM_NOTA_EMITIDA`) | 409 | `FAIXA_COM_NOTA_EMITIDA` | a mesma, com os números da NotaBig (DV-52) |
| NotaBig 422 `camada: "sefaz"`, código **563** (já existe pedido com a mesma faixa) ou **206** (já inutilizada) | `INUTILIZADA` (`protocolo` nulo, código e motivo da Sefaz) | 200 | — | `jaEstavaInutilizada: true` (premissa DV-53) |
| NotaBig 422 `camada: "sefaz"`, código **256** (uma parte da faixa já está inutilizada) | `RECUSADA` + código e motivo | 409 | `FAIXA_JA_INUTILIZADA_EM_PARTE` | "A Sefaz diz que uma parte desta faixa já está inutilizada (código 256: `<motivo>`). Peça só os números que faltam." |
| NotaBig 422 `camada: "sefaz"`, outro código | `RECUSADA` + código e motivo | 422 | `INUTILIZACAO_RECUSADA_PELA_SEFAZ` | "A Sefaz recusou a inutilização (código `<codigo>`: `<motivo>`)." |
| NotaBig 422 sem camada, "certificado" / "produção" (texto) | `RECUSADA` | 409 | `EMITENTE_SEM_CERTIFICADO` / `AMBIENTE_NAO_LIBERADO` | as da FIS-04 |
| NotaBig 422 sem camada, outro | `RECUSADA` (`motivo`: texto da NotaBig) | 422 | `INUTILIZACAO_RECUSADA_PELA_NOTABIG` | "A NotaBig recusou a inutilização: `<message>`" — `detalhes`: lista dos `errors` ou `null` |
| 404 | `RECUSADA` | 503 | `NOTABIG_CONFIGURACAO_INVALIDA` | tabela comum (todo `POST` sem recurso) |
| 401 / 403 / 429 | `RECUSADA` só se estava `ENVIANDO` | tabela comum | | 403 com `nfe:inutilizar` na mensagem |
| 503 ("Sefaz não respondeu"), outro 5xx, tempo esgotado | **continua `ENVIANDO`** | 503 | `NOTABIG_SEM_RESPOSTA` | "A inutilização pode ter sido registrada na Sefaz. Repita o MESMO pedido (mesma faixa): se ela já foi feita, a NotaBig devolve a mesma inutilização." |

### 4.6. Tabela de status

| Status | `GET` numeração | `PUT` numeração | `POST` emissão (acréscimos) | `POST` inutilização |
|:------:|-----------------|-----------------|-----------------------------|---------------------|
| 200 | Contador | Avançou ou igual | — | Faixa já registrada |
| 201 | — | Criou | — | Faixa criada |
| 401 / 403 | Guard | Guard | Guard | Guard |
| 404 | `NUMERACAO_NAO_INICIADA` | — | — | — |
| 409 | — | `NUMERACAO_NAO_VOLTA`, `MODELO_NAO_LIBERADO`, `AMBIENTE_NAO_LIBERADO` | `NUMERACAO_NAO_INICIADA`, `NUMERO_JA_USADO`, `NUMERACAO_ESGOTADA` | `FAIXA_COM_NOTA_EMITIDA`, `FAIXA_JA_INUTILIZADA_EM_PARTE`, `INUTILIZACAO_EM_PROCESSAMENTO`, `EMITENTE_SEM_CERTIFICADO`, `AMBIENTE_NAO_LIBERADO`, `MODELO_NAO_LIBERADO` |
| 422 | `ENTRADA_INVALIDA` | `ENTRADA_INVALIDA` | — | `ENTRADA_INVALIDA`, `INUTILIZACAO_RECUSADA_PELA_SEFAZ`, `INUTILIZACAO_RECUSADA_PELA_NOTABIG` |
| 429 / 503 | — | — | — | `NOTABIG_*` |

## 5. Dados e eventos

### 5.1. Models

```prisma
/// O contador de números de uma série (parte a). Uma linha por (CNPJ, ambiente, modelo, série).
model Numeracao {
  cnpjEmitente  String   @map("cnpj_emitente") @db.VarChar(14)
  ambiente      Int
  modelo        Int
  serie         Int
  numeroInicial Int      @map("numero_inicial")  // a semente: daqui para baixo a plataforma não sabe nada
  proximoNumero Int      @map("proximo_numero")  // o próximo número que a plataforma vai dar
  criadaEm      DateTime @default(now()) @map("criada_em")
  atualizadaEm  DateTime @updatedAt @map("atualizada_em")

  // A chave É a série: dois contadores para a mesma série são impossíveis.
  @@id([cnpjEmitente, ambiente, modelo, serie], map: "numeracao_pk")
  @@map("numeracao")
  @@schema("fiscal")
}

/// Situação do NOSSO registro de uma faixa inutilizada (parte b).
enum SituacaoDaInutilizacao {
  ENVIANDO     // local: gravado ANTES de chamar a NotaBig; pode ter sido registrada lá
  INUTILIZADA  // a Sefaz registrou (fim)
  RECUSADA     // a NotaBig ou a Sefaz recusou; pode ser pedida de novo
  @@schema("fiscal")
}

/// Uma faixa de números declarada à Sefaz como "não será usada".
model Inutilizacao {
  id             String                 @id @default(uuid()) @db.Uuid
  cnpjEmitente   String                 @map("cnpj_emitente") @db.VarChar(14)
  uf             String                 @db.Char(2)
  ambiente       Int
  modelo         Int
  serie          Int
  ano            Int
  numeroInicial  Int                    @map("numero_inicial")
  numeroFinal    Int                    @map("numero_final")
  justificativa  String                 @db.VarChar(255) // texto sobre a numeração, sem dado de pessoa (D-9)
  situacao       SituacaoDaInutilizacao
  codigoSefaz    String?                @map("codigo_sefaz") @db.VarChar(10)
  motivo         String?                @db.VarChar(500)
  protocolo      String?                @db.VarChar(60)
  idDaRequisicao String?                @map("id_da_requisicao") @db.Uuid
  criadaEm       DateTime               @default(now()) @map("criada_em")
  atualizadaEm   DateTime               @updatedAt @map("atualizada_em")

  // Idempotência: a MESMA faixa é a mesma inutilização (como na NotaBig).
  @@unique([cnpjEmitente, ambiente, modelo, serie, ano, numeroInicial, numeroFinal], map: "inutilizacao_faixa_unica")
  // Para achar as faixas de uma série (cruzamento e lista de números para inutilizar).
  @@index([cnpjEmitente, ambiente, modelo, serie], map: "inutilizacao_serie_idx")
  @@map("inutilizacao")
  @@schema("fiscal")
}
```

E no model `Nota` (FIS-04), **só índices novos**, sem coluna nova:

```prisma
  // Parte c: a tarefa busca as notas pendentes mais antigas.
  @@index([situacao, atualizadaEm], map: "nota_situacao_atualizada_idx")
  // Parte a e b: "este número desta série já tem nota?".
  @@index([cnpjEmitente, ambiente, modelo, serie, numero], map: "nota_serie_numero_idx")
```

O segundo índice **não** é único (DV-11 continua: números de notas `RECUSADA` podem se repetir em `ref`s diferentes).

### 5.2. Migração

- `npx prisma migrate dev --name fiscal_numeracao_inutilizacao --create-only` dentro de `apps/api/`, em bancos **descartáveis** (`DATABASE_URL` e `SHADOW_DATABASE_URL`).
- Revisar o SQL: `CREATE TABLE "fiscal"."numeracao"` (com a chave composta), `CREATE TYPE "fiscal"."SituacaoDaInutilizacao"`, `CREATE TABLE "fiscal"."inutilizacao"`, o índice único e o índice da série, e os **dois** `CREATE INDEX` em `"fiscal"."nota"`. Nada no `public`, nenhum `ALTER TABLE` que mude coluna de `fiscal.nota`.
- `CREATE INDEX` em `fiscal.nota` trava escrita na tabela enquanto roda: com poucas linhas (homologação) é instantâneo. Se a tabela crescer antes da implementação, avaliar `CREATE INDEX CONCURRENTLY` (que não roda dentro de transação: migração separada). Registrado em vez de decidido agora.
- Comentário de cabeçalho no `migration.sql`. Tabelas novas e vazias: sem migração de dados.

### 5.3. Eventos do sistema

Nenhum publicado nem escutado.

## 6. Especificação técnica

### 6.1. Parte (a): numeração

#### 6.1.1. Onde o número nasce

O número é dado **na mesma transação** que cria o registro `ENVIANDO` da nota (FIS-04 §6.4 passo 5). Assim:

- **não existe número dado sem registro**: se a criação do registro falhar (por exemplo, outra chamada criou a mesma `ref` neste instante), a transação desfaz também o avanço do contador, e o número **não** vira buraco;
- a transação é **curta** e termina **antes** da chamada HTTP à NotaBig (regra E2: nunca segurar transação durante a rede).

Buracos, então, só nascem de três jeitos, todos visíveis na lista do `GET` (§6.1.5):

1. a NotaBig recusou a nota **antes** da Sefaz (registro `RECUSADA`) e ninguém reenviou a mesma `ref`;
2. a Sefaz rejeitou (registro `REJEITADA`, exceto 539 e 206) e ninguém reenviou;
3. o admin pulou números (número informado maior que o próximo, ou `PUT` para a frente).

E a ligação com a inutilização: **todo buraco tem de ser inutilizado** (prazo legal: até o dia 10 do mês seguinte), ou **reaproveitado** (reenvio da mesma `ref`, ou número informado numa emissão nova, §6.1.2).

#### 6.1.2. Regras puras (`dominio/numeracao.ts`)

```ts
// ============================================================================
// Numeração das notas (fiscal FIS-07 parte a). Regras puras: quem trava a
// linha e grava é a infra; aqui só se DECIDE o número.
// ============================================================================

export const NUMERO_MAXIMO = 999_999_999 // o maior número de nota que a Sefaz aceita

// O contador da série, como a infra leu (já travado com FOR UPDATE), ou null se não existe.
export type Contador = { numeroInicial: number; proximoNumero: number }

// O que a decisão precisa saber sobre um número informado abaixo do próximo.
// (A infra pergunta ao banco e entrega a resposta pronta: a regra fica aqui, a consulta lá.)
export type SituacaoDoNumero = { livre: true } | { livre: false; refQueUsa: string | null }

// O resultado: o número a usar e o novo "próximo" do contador (null = não mexer no contador).
export type DecisaoDoNumero =
  | { tipo: 'USAR'; numero: number; novoProximo: number | null; pulados: number }
  | { tipo: 'NUMERACAO_NAO_INICIADA' }
  | { tipo: 'NUMERACAO_ESGOTADA' }
  | { tipo: 'NUMERO_OCUPADO'; numero: number; refQueUsa: string | null }

export function decidirNumero(contador: Contador | null, informado: number | null, situacao: SituacaoDoNumero | null): DecisaoDoNumero {
  // Sem contador: só dá para seguir com o número informado (comportamento da FIS-04).
  if (contador === null)
    return informado === null ? { tipo: 'NUMERACAO_NAO_INICIADA' } : { tipo: 'USAR', numero: informado, novoProximo: null, pulados: 0 }

  // Sem número informado: o próximo da série.
  if (informado === null) {
    if (contador.proximoNumero > NUMERO_MAXIMO) return { tipo: 'NUMERACAO_ESGOTADA' }
    return { tipo: 'USAR', numero: contador.proximoNumero, novoProximo: contador.proximoNumero + 1, pulados: 0 }
  }

  // Informado no próximo ou depois: aceita e o contador pula para depois dele.
  if (informado >= contador.proximoNumero)
    return { tipo: 'USAR', numero: informado, novoProximo: informado + 1, pulados: informado - contador.proximoNumero }

  // Informado ANTES do próximo: só se o número estiver livre (reaproveitar um buraco).
  if (situacao?.livre) return { tipo: 'USAR', numero: informado, novoProximo: null, pulados: 0 }
  return { tipo: 'NUMERO_OCUPADO', numero: informado, refQueUsa: situacao?.livre === false ? situacao.refQueUsa : null }
}
```

**Quando um número está "livre"** (para o caminho "informado < próximo"): **nenhum** registro de nota da mesma série com esse número está fora de `RECUSADA`, **e** o número não está em nenhuma faixa nossa `ENVIANDO` ou `INUTILIZADA`. Regra conservadora (D-4): um número de nota `REJEITADA` **não** é livre, porque a mesma `ref` ainda pode ser reenviada com ele.

#### 6.1.3. Alocação atômica (`infra/prisma/registro-de-notas-prisma.ts`)

A porta ganha um método que **substitui** o `criarEnviando` da FIS-04 na emissão:

```ts
// Resultado da tentativa de criar o registro com o número decidido.
export type ResultadoDaReserva =
  | { tipo: 'CRIADO'; registro: RegistroDaNota; pulados: number }
  | { tipo: 'REF_EM_USO' } //                         outra chamada criou a mesma (cnpj, ref) agora
  | Exclude<DecisaoDoNumero, { tipo: 'USAR' }> //     NUMERACAO_NAO_INICIADA, NUMERACAO_ESGOTADA, NUMERO_OCUPADO

export interface RegistroDeNotas {
  // ... buscar e atualizar (FIS-04) ...
  // Numa transação só: trava o contador da série, decide o número (dominio/numeracao.ts),
  // avança o contador e cria o registro ENVIANDO. Qualquer falha desfaz tudo.
  reservarNumeroECriar(novo: Omit<NovoRegistro, 'numero'> & { numeroInformado: number | null }): Promise<ResultadoDaReserva>
}
```

```ts
// Implementação (trecho). "$transaction(async tx => ...)" abre UMA transação no PostgreSQL:
// tudo o que usa "tx" lá dentro é confirmado junto no fim, ou desfeito junto se algo lançar erro.
async reservarNumeroECriar(novo: NovaReserva): Promise<ResultadoDaReserva> {
  try {
    return await this.prisma.$transaction(async tx => {
      // 1. Trava a linha do contador desta série. "FOR UPDATE" faz outra transação que quer a
      //    MESMA linha esperar esta terminar: duas emissões nunca leem o mesmo "próximo".
      //    $queryRaw com crase (template) manda os valores como PARÂMETROS (sem risco de SQL injetado).
      const linhas = await tx.$queryRaw<{ numero_inicial: number; proximo_numero: number }[]>`
        SELECT numero_inicial, proximo_numero FROM "fiscal"."numeracao"
        WHERE cnpj_emitente = ${novo.cnpjEmitente} AND ambiente = ${novo.ambiente}
          AND modelo = ${novo.modelo} AND serie = ${novo.serie}
        FOR UPDATE`
      const contador = linhas[0] ? { numeroInicial: linhas[0].numero_inicial, proximoNumero: linhas[0].proximo_numero } : null

      // 2. Só pergunta ao banco se o número está livre quando a regra precisa (informado < próximo).
      const precisaSaber = contador !== null && novo.numeroInformado !== null && novo.numeroInformado < contador.proximoNumero
      const situacao = precisaSaber ? await this.situacaoDoNumero(tx, novo, novo.numeroInformado as number) : null

      // 3. A decisão é do domínio.
      const decisao = decidirNumero(contador, novo.numeroInformado, situacao)
      if (decisao.tipo !== 'USAR') return decisao // nada foi gravado: a transação termina sem mudanças

      // 4. Avança o contador (quando a decisão pede) e cria o registro, na MESMA transação.
      if (decisao.novoProximo !== null)
        await tx.numeracao.update({
          where: { cnpjEmitente_ambiente_modelo_serie: { cnpjEmitente: novo.cnpjEmitente, ambiente: novo.ambiente, modelo: novo.modelo, serie: novo.serie } },
          data: { proximoNumero: decisao.novoProximo },
        })
      const registro = await tx.nota.create({ data: { ...semNumeroInformado(novo), numero: decisao.numero, situacao: 'ENVIANDO' } })
      return { tipo: 'CRIADO', registro: paraRegistro(registro), pulados: decisao.pulados }
    })
  } catch (erro) {
    // A unicidade (cnpj, ref) disparou: outra chamada criou a mesma nota agora. Como o erro saiu
    // de dentro da transação, o PostgreSQL desfez TAMBÉM o avanço do contador.
    if (ehViolacaoDeUnicidade(erro, 'nota_cnpj_ref_unica')) return { tipo: 'REF_EM_USO' }
    throw erro
  }
}
```

- `situacaoDoNumero(tx, ...)`: duas consultas na mesma transação: registros de `fiscal.nota` da série com esse número e `situacao <> 'RECUSADA'` (devolve a `ref` do primeiro); faixas de `fiscal.inutilizacao` da série com `situacao IN ('ENVIANDO','INUTILIZADA')` que contêm o número.
- **Comportamento de biblioteca a conferir** (checklist da skill `spec`): transação interativa do Prisma 7 com o `@prisma/adapter-pg`, `FOR UPDATE` dentro dela e o nome gerado da chave composta (`cnpjEmitente_ambiente_modelo_serie`). Antes de escrever, um teste descartável no scratchpad. Se a transação interativa não servir, a alternativa é o mesmo SQL pelo `pg` da plataforma (`UnidadeDeTrabalho`), mas aí a criação da nota também precisa ir pelo `pg` (Prisma e `pg` não dividem transação: limite conhecido do roteiro, passo 4).
- Tempo máximo da transação: o padrão do Prisma (5 s) basta; nenhuma rede dentro dela.

#### 6.1.4. Emissão (`aplicacao/emitir-nota.ts`, mudanças)

1. Os passos 1 a 3 da FIS-04 continuam (configuração, modelo, ambiente, `buscar` da `ref`).
2. **Registro existe:** se `pedido.numero` veio e é diferente do registro → 409 `REF_JA_USADA_COM_OUTRO_NUMERO` (como hoje); se **não** veio, a emissão usa `registro.numero`.
3. **Registro não existe:** `reservarNumeroECriar({ ..., numeroInformado: pedido.numero ?? null })`:
   - `CRIADO` → segue; se `pulados > 0`, `Diario.aviso` ("números pulados na série; inutilize ou reaproveite") com CNPJ mascarado, série, primeiro e último pulados;
   - `REF_EM_USO` → 409 `REF_EM_PROCESSAMENTO` (como a D-3 da FIS-04);
   - `NUMERACAO_NAO_INICIADA`, `NUMERACAO_ESGOTADA`, `NUMERO_OCUPADO` → 409 da §4.5, sem chamar.
4. O pedido enviado à NotaBig leva **o número do registro**: `{ ...pedido, numero: registro.numero }`.
5. O resto (chamada, `ConfirmarNota`, tradução dos erros) é o da FIS-04.

#### 6.1.5. Números para inutilizar (`aplicacao/portas/numeracao.ts` e infra)

Para um contador, os números `n` de `numeroInicial` a `proximoNumero - 1` que **não** estão em nenhuma das situações abaixo:

- dentro de uma faixa nossa `ENVIANDO` ou `INUTILIZADA` da mesma série (qualquer ano);
- com algum registro de nota da série em `ENVIANDO`, `PROCESSANDO`, `AUTORIZADA`, `CANCELADA` ou `DENEGADA` (a nota existe ou pode existir);
- com registro `REJEITADA` e código da Sefaz **539** (o número já é de outra nota na Sefaz) ou **206** (já inutilizado lá): o número está queimado, não é buraco (ajuste A2).

O que sobra é listado com a situação "mais forte" do número: `REJEITADA` (com a `ref`), senão `RECUSADA` (com a `ref` mais recente), senão `SEM_REGISTRO`. Uma consulta SQL com `generate_series(numero_inicial, proximo_numero - 1)` e `LEFT JOIN`/`NOT EXISTS`, limitada a 201 linhas (200 + 1 para saber se `haMaisNumeros`).

#### 6.1.6. Números queimados pelas rejeições 539 e 206

O ajuste A2 já trata a **resposta** (409 `NUMERO_JA_USADO` / `NUMERO_INUTILIZADO`, registro `REJEITADA`). Com o contador:

- **539** num número **alocado pela plataforma** quer dizer que o contador está **atrás** da realidade (o CNPJ usou esse número fora daqui). A emissão registra `Diario.aviso` ("contador da série atrás da Sefaz: confira a semente com GET/PUT /v2/fiscal/numeracao") com CNPJ mascarado e série. O contador **não** avança sozinho (não dá para saber quanto avançar; D-5).
- **206**: o número foi inutilizado (talvez fora daqui). Mesmo aviso. Não é buraco (§6.1.5).
- **Mensagem do 409** (FIS-04 Revisão 3): ganha a alternativa de mandar **sem** o campo `numero` (§8). O reenvio com uma `ref` nova e **sem** `numero` pega o próximo número livre.

### 6.2. Parte (b): inutilização

#### 6.2.1. Domínio (`dominio/inutilizacao.ts`)

```ts
// As 27 UFs (a NotaBig confere a UF contra o certificado; aqui só barramos texto que não é UF).
export const UFS = ['AC','AL','AM','AP','BA','CE','DF','ES','GO','MA','MG','MS','MT','PA','PB','PE',
                    'PI','PR','RJ','RN','RO','RR','RS','SC','SE','SP','TO'] as const

export const MAXIMO_DE_NUMEROS_POR_FAIXA = 1000 // trava contra erro de digitação (D-8); não é regra da Sefaz
export const PRIMEIRO_ANO = 2006 //               o OpenAPI: "2006 até o atual"

export type SituacaoDaInutilizacao = 'ENVIANDO' | 'INUTILIZADA' | 'RECUSADA'

// As duas faixas têm algum número em comum? (a1..a2 e b1..b2, com início ≤ fim)
export function faixasSeCruzam(a: { inicio: number; fim: number }, b: { inicio: number; fim: number }): boolean {
  return a.inicio <= b.fim && b.inicio <= a.fim
}

// Antes de chamar: igual à nota, INUTILIZADA não volta para ENVIANDO.
export function situacaoAntesDeInutilizar(atual: SituacaoDaInutilizacao | null): 'ENVIANDO' | null {
  if (atual === null) return 'ENVIANDO'
  return atual === 'INUTILIZADA' ? null : 'ENVIANDO'
}
```

#### 6.2.2. Caso de uso `inutilizar-numeros.ts`

1. `exigirNotabigConfigurada`, `exigirModeloLiberado(modelo)`, `exigirAmbienteLiberado(ambiente)`.
2. `ano = entrada.ano ?? anoAtualEmSaoPaulo(relogio.agora())`; `ano` acima do atual → 422 (campo `ano`).
3. **Conferências locais, sem gravar:** notas vivas na faixa (`RegistroDeNotas`, índice da série) → 409 `FAIXA_COM_NOTA_EMITIDA`; faixas nossas da série que **cruzam** e não são idênticas → 409 `INUTILIZACAO_EM_PROCESSAMENTO` (se `ENVIANDO`) ou `FAIXA_JA_INUTILIZADA_EM_PARTE` (se `INUTILIZADA`).
4. **Gravação antes da chamada**, numa transação (`RegistroDeInutilizacoes.prepararFaixa`):
   - faixa idêntica não existe → cria `ENVIANDO` (`P2002` → 409 `INUTILIZACAO_EM_PROCESSAMENTO`); `criadaAgora = true`;
   - existe → `situacaoAntesDeInutilizar(atual)`: `ENVIANDO` → atualiza (`idDaRequisicao`); `null` (`INUTILIZADA`) → não muda;
   - **ligação com o contador:** se há contador da série e `numeroFinal ≥ proximoNumero`, trava a linha (`FOR UPDATE`) e faz `proximoNumero = numeroFinal + 1`. Assim nenhuma emissão aloca um número que está sendo inutilizado. Se a inutilização for recusada depois, esses números ficam como buraco e aparecem na lista (§6.1.5) para um novo pedido.
5. `emissor.inutilizar({ ...contexto, pedido })` (nomes da NotaBig montados na infra; `modelo` e `ano` sempre enviados).
6. Sucesso → `INUTILIZADA` com código, motivo e protocolo; resposta 201 (`criadaAgora`) ou 200.
7. Erro → coluna "Registro da faixa" da §4.5 e o `ErroDeNegocio` da tabela.

#### 6.2.3. Porta, adaptador e mappers

```ts
// aplicacao/portas/emissor-fiscal.ts (acréscimos)
export type PedidoDeInutilizacao = {
  cnpj: string; uf: string; ambiente: Ambiente; modelo: Modelo; serie: number
  numeroInicial: number; numeroFinal: number; ano: number; justificativa: string
}
export type InutilizacaoDoProvedor = {
  cnpj: string; ambiente: number; modelo: number; serie: number; ano: number
  numeroInicial: number; numeroFinal: number
  jaEstavaInutilizada: boolean
  codigoSefaz: string | null; motivo: string | null; protocolo: string | null
}
export interface EmissorFiscal {
  // ...
  inutilizar(p: Contexto & { pedido: PedidoDeInutilizacao }): Promise<InutilizacaoDoProvedor>
}
```

- Adaptador: `POST /nfe/inutilizacao` com `{ cnpj, uf, ambiente, modelo, serie, numero_inicial, numero_final, ano, justificativa }`; `rotaParaOLog: '/nfe/inutilizacao'`; `extrasDoLog: { cnpj, ambiente, modelo, serie, ano, numeroInicial, numeroFinal }` (nunca a justificativa). Só 200 é sucesso. Sem retentativa.
- `mapper-resposta.lerInutilizacao`: os campos do schema `Inutilizacao` (`ja_estava_inutilizada` ausente → `false`).
- `mapper-erros`, opção `{ inutilizacao: true }` no `erroDaNotabig`:
  - `numeros_usados` lista de inteiros não vazia → `RECUSADO_ANTES_DA_SEFAZ` com `extras: { numerosUsados }`;
  - `camada: "sefaz"` → `RECUSADO_PELA_SEFAZ` com `extras: { codigoSefaz, motivo }` lidos do próprio corpo (o schema `ErroInutilizacao` os tem no topo, sem nota);
  - sem camada → fragmentos "certificado" e "produção" (como a FIS-04 §6.7); o resto, recusa genérica.
- `dominio/erros.ts`: tabela `REJEICOES_DA_INUTILIZACAO` (no estilo da `REJEICOES_COM_NUMERO_QUEIMADO`): `563` e `206` → "já estava inutilizada" (sucesso, D-10); `256` → `FAIXA_JA_INUTILIZADA_EM_PARTE`. Outros → `INUTILIZACAO_RECUSADA_PELA_SEFAZ`.

### 6.3. Parte (c): reconciliação de notas pendentes

#### 6.3.1. O problema

Uma nota fica `ENVIANDO` quando a resposta da emissão se perdeu (tempo esgotado, rede, 5xx), e `PROCESSANDO` quando a Sefaz não respondeu a tempo. Hoje (FIS-04) só a **consulta manual** fecha essas notas. Se ninguém consultar, o registro mente para sempre, o número fica "talvez usado" (fora da lista de buracos) e a futura cota de notas (FIS-10) contaria errado.

#### 6.3.2. Configuração (`plataforma/config/configuracao.ts` e `.env.example`)

| Variável | Tipo e validação | Padrão (no código) | Para quê |
|----------|------------------|--------------------|----------|
| `FISCAL_RECONCILIACAO_ATIVA` | `true` ou `false` (o `booleano` da configuração) | `false` | Liga a tarefa. Nasce **desligada**, como as do backup: o admin liga depois de conferir em homologação |
| `FISCAL_RECONCILIACAO_IDADE_MINIMA_MINUTOS` | inteiro **≥ 5**; a configuração **recusa o boot** se, em milissegundos, não for maior que `NOTABIG_TIMEOUT_MS` | 15 | Só notas paradas há **mais** que isso entram na tarefa. Garante que uma emissão **em andamento** (que ainda espera a NotaBig) nunca é mexida |

No `.env.example`, só o **nome** e o comentário explicando cada uma (sem linha com valor, como o resto do bloco "Fiscal (NotaBig)").

Constantes do domínio (sem variável, D-11): `LOTE_DA_RECONCILIACAO = 20` notas por execução; `PAUSA_ENTRE_CONSULTAS_MS = 3000`; `INCERTOS_SEGUIDOS_PARA_PARAR = 3`. Cron: `*/10 * * * *` (a cada 10 minutos, fuso de São Paulo); `limiteEmSegundos: 300`.

#### 6.3.3. Caso de uso `aplicacao/tarefas/reconciliar-notas-pendentes.ts`

```ts
// ============================================================================
// Tarefa: fechar notas paradas em ENVIANDO ou PROCESSANDO (fiscal FIS-07 parte c).
// Consulta cada uma na NotaBig (GET /nfe/{ref}) e aplica o resultado pelo
// ConfirmarNota, o MESMO caminho da consulta manual (FIS-04 §6.5).
// ============================================================================
export class ReconciliarNotasPendentes {
  constructor(
    private readonly registros: RegistroDeNotas,
    private readonly emissor: EmissorFiscal,
    private readonly token: ConsultaDoToken,
    private readonly confirmar: ConfirmarNota,
    private readonly relogio: Relogio,
    private readonly diario: Diario,
    private readonly opcoes: OpcoesDoFiscal, // notabigConfigurada e idadeMinimaDaReconciliacaoMinutos
  ) {}

  async executar(): Promise<ResumoDaReconciliacao> {
    // Sem NotaBig configurada, não há o que consultar (e não é erro).
    if (!this.opcoes.notabigConfigurada) return this.terminar({ interrompida: 'NOTABIG_NAO_CONFIGURADA' })

    // "Pré-voo": GET /eu confere token e chave de teste ANTES de tudo. Com a chave de teste
    // errada, TODA consulta daria 404, e a tarefa marcaria notas boas como RECUSADA (DV-51).
    try {
      await this.token.buscar(this.contexto())
    } catch {
      return this.terminar({ interrompida: 'PRE_VOO_FALHOU' }) // nada foi mexido
    }

    // As mais antigas primeiro. "atualizadaEm" muda a cada consulta (FIS-04 D-5): uma nota que
    // alguém consultou à mão há pouco NÃO entra, e as notas se revezam entre as execuções.
    const limite = new Date(this.relogio.agora().getTime() - this.opcoes.idadeMinimaDaReconciliacaoMinutos * 60_000)
    const pendentes = await this.registros.listarPendentes({ situacoes: ['ENVIANDO', 'PROCESSANDO'], atualizadaAntesDe: limite, limite: LOTE_DA_RECONCILIACAO })

    const resumo = novoResumo(pendentes.length)
    let incertosSeguidos = 0
    for (const [i, nota] of pendentes.entries()) {
      if (i > 0) await this.relogio.esperar(PAUSA_ENTRE_CONSULTAS_MS) // respeita o limite de pedidos (§6.3.5)
      const desfecho = await this.reconciliarUma(nota)               // §6.3.4: nunca lança erro
      contar(resumo, desfecho)
      incertosSeguidos = desfecho === 'SEM_RESPOSTA' ? incertosSeguidos + 1 : 0
      // Para a execução (a próxima tenta de novo) quando insistir só pioraria:
      if (desfecho === 'LIMITE' || desfecho === 'CREDENCIAL') return this.terminar({ ...resumo, interrompida: desfecho })
      if (incertosSeguidos >= INCERTOS_SEGUIDOS_PARA_PARAR) return this.terminar({ ...resumo, interrompida: 'NOTABIG_SEM_RESPOSTA' })
    }
    return this.terminar(resumo)
  }
  // ...
}
```

O que acontece com **cada** nota (`reconciliarUma`):

| Resposta do `GET /nfe/{ref}?cnpj=` | Nota `ENVIANDO` | Nota `PROCESSANDO` | Desfecho contado |
|------------------------------------|-----------------|--------------------|------------------|
| 200 | `ConfirmarNota.aplicar` (vira a situação da NotaBig) | idem | `ATUALIZADA` (ou `SEM_MUDANCA`) |
| **404** | Vira **`RECUSADA`** com `motivo: 'NOTA_NAO_CHEGOU_A_NOTABIG'` (o pré-voo provou que a chave está certa; passada a idade mínima, a emissão não chegou lá). O número volta a ser reaproveitável pela mesma `ref` e aparece na lista de buracos se ninguém reenviar | **Não muda** (a NotaBig já tinha dito "processando": 404 agora é estranho); `Diario.erro` | `NAO_ENCONTRADA` |
| 429 | não muda | não muda | `LIMITE` (para a execução) |
| 401 / 403 | não muda | não muda | `CREDENCIAL` (para a execução; `Diario.erro` com o código `NOTABIG_CREDENCIAL_RECUSADA` ou `NOTABIG_SEM_PERMISSAO`) |
| 5xx, tempo esgotado, rede, resposta fora do formato | não muda | não muda | `SEM_RESPOSTA` (3 seguidas param a execução) |
| 409 ("ref em mais de um CNPJ") | não muda | não muda | `INESPERADA` (`Diario.erro`; não deveria acontecer: o `cnpj` vai sempre) |

- `RECUSADA` por 404 usa o mesmo `ConfirmarNota.aplicarErro` com o desfecho `NAO_ENCONTRADO` (a tabela da FIS-04 §6.5 já leva `ENVIANDO → RECUSADA`); o `motivo` é o da tabela acima.
- A tarefa **nunca reenvia** a nota (`POST /nfe`): ela só consulta. Reenviar é decisão do admin (N5).
- O contexto de cada chamada: `idDaRequisicao` novo (`crypto.randomUUID()`, global no Node 22), `requisicaoId: null`, `quem: 'tarefa:fiscal.reconciliar-notas-pendentes'`. O `idDaRequisicao` fica no registro como "última chamada", como na consulta.

#### 6.3.4. Sem brigar com a consulta manual: gravação condicional

Corrida possível hoje: a tarefa lê a nota `ENVIANDO`; enquanto espera a NotaBig, o admin consulta e a nota vira `AUTORIZADA`; a tarefa recebe uma resposta mais velha (`PROCESSANDO`) e, achando que a nota ainda está `ENVIANDO` (`ENVIANDO → PROCESSANDO` é permitido), **rebaixa** a nota para `PROCESSANDO`. A tabela de transições não protege porque compara com a situação **lida**, não com a do banco.

Solução (D-12): **toda** gravação do `ConfirmarNota` passa a ser **condicional** à versão lida, com o `atualizadaEm` fazendo papel de versão (o Prisma o muda a cada gravação):

```ts
// Porta (acréscimo): grava SÓ se o registro não mudou desde a leitura.
// Devolve null quando outra gravação chegou antes (o chamador relê e decide de novo).
atualizarSeNaoMudou(id: string, lidoEm: Date, mudancas: MudancasDoRegistro): Promise<RegistroDaNota | null>
buscarPorId(id: string): Promise<RegistroDaNota | null>

// Prisma (trecho): updateMany aceita condições além do id e devolve QUANTAS linhas mudou.
const { count } = await this.prisma.nota.updateMany({ where: { id, atualizadaEm: lidoEm }, data: { ...mudancas, motivo } })
return count === 1 ? this.buscarPorId(id) : null
```

```ts
// ConfirmarNota.mudarSituacao (novo miolo): tenta; se outro chegou antes, relê UMA vez e decide de novo.
private async mudarSituacao(registro: RegistroDaNota, para: SituacaoDoRegistro, id: string, campos: MudancasDoRegistro) {
  let atual: RegistroDaNota | null = registro
  for (let tentativa = 0; tentativa < 2 && atual !== null; tentativa++) {
    if (!podeIrPara(atual.situacao, para)) { this.avisarRegressao(atual, para, id); return atual }
    const gravado = await this.registros.atualizarSeNaoMudou(atual.id, atual.atualizadaEm, { ...campos, situacao: para, idDaRequisicao: id })
    if (gravado) return gravado
    atual = await this.registros.buscarPorId(registro.id) // alguém gravou antes: relê
  }
  // Duas corridas seguidas: deixa como está (a próxima consulta ou execução resolve) e avisa.
  this.diario.aviso('fiscal: registro mudou durante a confirmação; nada gravado', { ref: registro.ref, idDaRequisicao: id })
  return atual ?? registro
}
```

Com isso:

- a emissão e a consulta manual também ficam protegidas (o mesmo `ConfirmarNota`);
- o `pg-boss` já garante **uma** execução da tarefa por vez, mesmo com dois processos da API (`agendador.ts`);
- a idade mínima tira da tarefa as notas mexidas há pouco (inclusive as que estão sendo emitidas agora);
- a gravação `ENVIANDO` **da emissão** (reenvio) continua incondicional: é um envio novo de verdade, pedido pelo admin.

**Comportamento de biblioteca a conferir:** o `atualizadaEm` volta do banco com a mesma precisão com que foi gravado (`timestamp(3)`, milissegundos), para a comparação de igualdade funcionar. Teste de integração (§10.6).

#### 6.3.5. Limite de pedidos

- Homologação: **60 pedidos por minuto** para o token todo (OpenAPI). Uma execução faz no máximo 1 (pré-voo) + 20 consultas, com 3 s entre elas: **≤ 21 pedidos em ~60 s**, sobrando **≥ 39 por minuto** para o admin.
- Produção (FIS-11): 300 por minuto; o lote e a pausa continuam conservadores.
- 429 → a execução **para** na hora (sem esperar o `Retry-After` dentro da tarefa: a próxima execução, 10 minutos depois, continua).

#### 6.3.6. Registro no agendador (`infra/tarefas-agendadas.ts`)

Mesmo molde do backup (`modulos/backup/infra/tarefas-agendadas.ts`):

```ts
// Liga ou desliga a tarefa do fiscal no boot. O AgendadorModule é global: basta pedir o AGENDADOR.
export const TAREFA_RECONCILIAR = { nome: 'fiscal.reconciliar-notas-pendentes', cron: '*/10 * * * *', limiteEmSegundos: 300 }

@Injectable()
export class TarefasAgendadasDoFiscal implements OnApplicationBootstrap {
  constructor(
    @Inject(AGENDADOR) private readonly agendador: Agendador,
    @Inject(CONFIGURACAO) private readonly config: Pick<Configuracao, 'FISCAL_RECONCILIACAO_ATIVA'>,
    private readonly reconciliar: ReconciliarNotasPendentes,
    @Inject(DIARIO) private readonly diario: Diario,
  ) {}

  // Roda depois que todos os módulos iniciaram (o pg-boss já está de pé).
  async onApplicationBootstrap() {
    if (!this.config.FISCAL_RECONCILIACAO_ATIVA) {
      // Desligada: REMOVE a agenda (só "não registrar" deixaria a antiga gravada no pg-boss).
      await this.agendador.remover(TAREFA_RECONCILIAR.nome)
      this.diario.info('[fiscal] reconciliação de notas pendentes DESLIGADA (FISCAL_RECONCILIACAO_ATIVA=false)')
      return
    }
    await this.agendador.registrar({ ...TAREFA_RECONCILIAR, executar: async () => { await this.reconciliar.executar() } })
    this.diario.info('[fiscal] reconciliação de notas pendentes LIGADA')
  }
}
```

#### 6.3.7. Logs da tarefa

- Uma linha `info` no fim de cada execução: `{ tarefa, verificadas, atualizadas, semMudanca, naoEncontradas, semResposta, interrompida }` (só contagens).
- Por nota, **só quando muda** ou quando há aviso: `{ ref, cnpj: mascarado, de, para, idDaRequisicao }`.
- A linha de cada chamada à NotaBig é a do cliente (FIS-01 §6.11), com `quem: 'tarefa:...'`.
- **Nunca:** corpo da nota, XML, dados do destinatário, token, chave de teste, CNPJ inteiro.

## 7. Decisões desta spec

| # | Decisão | Motivo | Alternativa descartada |
|---|---------|--------|------------------------|
| D-1 | **Premissa U2: a plataforma aloca** (decisão do usuário pendente) | Recomendação do `10` §5 (ERP offline ou duplicado) | O ERP aloca (descrita no quadro do topo, com o impacto) |
| D-2 | Contador **semeado à mão** (`PUT`), por série; sem contador, emissão sem número dá 409 | Números usados fora da plataforma (Focus) são desconhecidos; começar em 1 queimaria números (539) | Começar em 1 automaticamente |
| D-3 | Alocação com `SELECT ... FOR UPDATE` numa **transação interativa** que também cria o registro | Bloqueio de linha serializa a série; a falha da criação desfaz o avanço (sem buraco falso) | `UPDATE ... RETURNING` isolado (não dá para desfazer junto com a criação do registro) |
| D-4 | Número informado abaixo do próximo só se **livre** (todos os registros `RECUSADA` e fora de faixa inutilizada) | Conservador: `REJEITADA` ainda pode ser reenviada com o mesmo número | Aceitar qualquer número (repetição) ou recusar sempre (impede reaproveitar buraco) |
| D-5 | 539/206 num número alocado **não** avançam o contador sozinho; só avisam | Não dá para saber quanto avançar; o admin confere a semente | Avançar até achar número livre (chamadas às cegas à Sefaz) |
| D-6 | Buracos **listados**, não inutilizados automaticamente | Inutilização é irreversível | Tarefa que inutiliza sozinha |
| D-7 | Corpo da inutilização em `camelCase` (`numeroInicial`), traduzido na infra | `api-contract` §4; corpo pequeno (o da nota é exceção, FIS-03 D-7) | Nomes da NotaBig (`numero_inicial`) |
| D-8 | Faixa com **no máximo 1000 números** por pedido | Um erro de digitação (`numeroFinal` 200000 em vez de 200) inutilizaria números para sempre. Regra da plataforma, não do contrato (DV-50) | Sem limite (como a NotaBig) |
| D-9 | A `justificativa` da inutilização **é guardada** (diferente da FIS-05 D-3) | Fala da numeração, não de pessoas; é exigida e serve à auditoria (não há XML da inutilização no contrato para guardá-la) | Guardar só o hash |
| D-10 | 563 e 206 na inutilização = "já estava inutilizada" (200, registro `INUTILIZADA` sem protocolo); 256 = 409 em parte | Depois de um 503, a repetição pode receber esses códigos (OpenAPI); a faixa está inutilizada de fato (premissa DV-53) | Tratar como recusa (o admin repetiria para sempre) |
| D-11 | Lote, pausa e cron como **constantes**; só a idade mínima e o liga/desliga em variável | O usuário pediu a idade mínima configurável; o resto é calibrado pelo limite de 60/min | Tudo em variável |
| D-12 | Gravação **condicional** (`atualizadaEm` como versão) em todo o `ConfirmarNota` | Evita o rebaixamento por corrida entre a tarefa e a consulta manual (DV-49) | Trava de linha durante a chamada HTTP (proibido pela E2) |
| D-13 | **Pré-voo `GET /eu`** antes de cada execução da tarefa | Um 404 por chave de teste errada viraria `RECUSADA` em massa (DV-51) | Confiar no 404 |
| D-14 | 404 em `ENVIANDO` antigo → `RECUSADA` (`NOTA_NAO_CHEGOU_A_NOTABIG`); em `PROCESSANDO` → não muda | Passada a idade mínima, a emissão não chegou; `RECUSADA` é reversível (FIS-04 §6.1) | Deixar `ENVIANDO` para sempre |

## 8. Ajustes em outras specs

Nada é editado agora nas specs concluídas; as notas abaixo entram **na implementação** (skill `doc`), cada uma como "Revisão N":

- **[FIS-04](./SPEC-04-EMISSAO-CONSULTA-FISCAL.md)**
  - §2 "Fora do escopo — alocar `numero` e `serie`: quem chama informa os dois" deixa de valer para o `numero` (premissa U2, DV-48). A `serie` continua informada.
  - §6.2: `criarEnviando` é substituído por `reservarNumeroECriar` na emissão (testes que usam `criarEnviando` passam a usar o novo método).
  - §6.5: o `ConfirmarNota` grava de forma condicional (D-12).
  - §4.3 (Revisão 3): a mensagem de `NUMERO_JA_USADO` e `NUMERO_INUTILIZADO` vindas da Sefaz troca "Envie a nota com OUTRO número e uma ref nova" por "Envie a nota com uma ref nova e OUTRO número (ou sem o campo numero, para a plataforma escolher o próximo)". O resto da mensagem e o código não mudam.
  - §5.1: índices novos em `fiscal.nota` (§5.1 desta spec).
- **[FIS-03](./SPEC-03-CONFERENCIA-FISCAL.md)** — `esquemaDoPedidoDeNota` ganha o parâmetro `numeroObrigatorio` (`true` na conferência, `false` na emissão). A conferência não muda (DV-54).
- **[FIS-01](./SPEC-01-BASE-FISCAL.md)** — §6.1 ganha as duas variáveis `FISCAL_RECONCILIACAO_*`.
- **README do fiscal** — §7.1, linha U2: passa a dizer "premissa invertida pela FIS-07 (pendente de decisão)".

## 9. Critérios de aceite

**(a) Numeração**

- [x] 1. `PUT` numa série nova → 201 com `numeroInicial = proximoNumero`; `PUT` maior → 200 e os números pulados aparecem em `numerosParaInutilizar`; `PUT` menor → 409 `NUMERACAO_NAO_VOLTA`. _(verificado: `numeracao-casos-de-uso.test.ts` 1, `rotas-v2-numeracao.test.ts` (parte a) 1 e `numeracao-prisma.integracao.test.ts` 1)_
- [x] 2. Emissão sem `numero` com contador em 42 → a NotaBig recebe `numero: 42`, o registro tem 42 e o contador vai para 43. _(verificado: `emitir-nota.test.ts` (FIS-07) 2 e `rotas-v2-numeracao.test.ts` 2)_
- [x] 3. Emissão sem `numero` e sem contador → 409 `NUMERACAO_NAO_INICIADA`, sem gravar nem chamar. _(verificado: `emitir-nota.test.ts` (FIS-07) 3 e `rotas-v2-numeracao.test.ts` 3)_
- [x] 4. **20 emissões simultâneas** sem `numero` (refs diferentes, mesma série) → 20 números **distintos e consecutivos**, contador avançado em 20 (integração com banco descartável). _(verificado: `numeracao-prisma.integracao.test.ts` 4 (reservas e emissões pelo caso de uso, com o banco descartável))_
- [x] 5. Duas emissões simultâneas com a **mesma** `ref` nova, sem `numero` → um registro, um número gasto (o contador avança **1**), a outra recebe 409 `REF_EM_PROCESSAMENTO`. _(verificado: `numeracao-prisma.integracao.test.ts` 5)_
- [x] 6. Número informado ≥ próximo → aceito, contador vai para `numero + 1`, aviso de números pulados no `Diario`. _(verificado: `emitir-nota.test.ts` (FIS-07) 6)_
- [x] 7. Número informado < próximo: livre (só registros `RECUSADA`) → aceito e contador **não** muda; ocupado (registro `AUTORIZADA`, `REJEITADA`, ou faixa inutilizada) → 409 `NUMERO_JA_USADO` sem chamar. _(verificado: `emitir-nota.test.ts` (FIS-07) 7 e `numeracao-prisma.integracao.test.ts` ("número abaixo do próximo"))_
- [x] 8. Reenvio da mesma `ref` sem `numero` → usa o número do registro (não aloca). _(verificado: `emitir-nota.test.ts` (FIS-07) 8)_
- [x] 9. `numerosParaInutilizar` segue a §6.1.5 (inclui `RECUSADA`, `REJEITADA` comum e `SEM_REGISTRO`; exclui vivas, 539, 206 e faixas `ENVIANDO`/`INUTILIZADA`), até 200, com `haMaisNumeros`. _(verificado: `numeracao-casos-de-uso.test.ts` 9 e `numeracao-prisma.integracao.test.ts` 9)_
- [x] 10. 539 numa nota com número alocado → resposta do A2 com a mensagem nova (§8) e `Diario.aviso` de contador atrasado; contador não muda. _(verificado: `emitir-nota.test.ts` (FIS-07) 10)_

**(b) Inutilização**

- [x] 11. NotaBig 200 → 201 com os campos da §4.4, registro `INUTILIZADA`; repetir a mesma faixa → 200, `jaEstavaInutilizada` como a NotaBig mandou, **a mesma** linha. _(verificado: `inutilizar-numeros.test.ts` 11 e `rotas-v2-numeracao.test.ts` 1)_
- [x] 12. Faixa com nota viva no nosso registro → 409 `FAIXA_COM_NOTA_EMITIDA` sem chamar; NotaBig 422 com `numeros_usados` → o mesmo código com os números da NotaBig; registro `RECUSADA`. _(verificado: `inutilizar-numeros.test.ts` 12)_
- [x] 13. Faixa que cruza outra `INUTILIZADA` (não idêntica) → 409 `FAIXA_JA_INUTILIZADA_EM_PARTE` sem chamar; cruza uma `ENVIANDO` → 409 `INUTILIZACAO_EM_PROCESSAMENTO`. _(verificado: `inutilizar-numeros.test.ts` 13)_
- [x] 14. Faixa que passa do próximo número → contador vai para `numeroFinal + 1` **antes** da chamada; uma emissão sem número logo depois pega `numeroFinal + 1`. _(verificado: `inutilizar-numeros.test.ts` 14, `registro-de-inutilizacoes-prisma.integracao.test.ts` 14 e `numeracao-prisma.integracao.test.ts` 14)_
- [x] 15. Sefaz 563 e 206 → 200 `jaEstavaInutilizada: true`, registro `INUTILIZADA` sem protocolo; 256 → 409 `FAIXA_JA_INUTILIZADA_EM_PARTE`; outro código → 422 `INUTILIZACAO_RECUSADA_PELA_SEFAZ`. _(verificado: `inutilizar-numeros.test.ts` 15 e `rotas-v2-numeracao.test.ts` ("erros no formato"))_
- [x] 16. 503/tempo esgotado → registro continua `ENVIANDO`, 503 com a orientação de repetir; a repetição usa a mesma linha. _(verificado: `inutilizar-numeros.test.ts` 16)_
- [x] 17. Validação: `uf` "XX", `serie` 890, `numeroFinal < numeroInicial`, faixa de 1001 números, `ano` 2005 ou do ano que vem, justificativa com 14 caracteres → 422 com todos os campos. `modelo` ausente → 55; `ano` ausente → ano atual de São Paulo (teste com o relógio em 31/12 23:30 de Brasília, que já é 01/01 em UTC). _(verificado: `rotas-v2-numeracao.test.ts` 17 e `inutilizar-numeros.test.ts` 17)_
- [x] 18. 403 → 503 `NOTABIG_SEM_PERMISSAO` com `nfe:inutilizar` na mensagem; registro `RECUSADA`. _(verificado: `inutilizar-numeros.test.ts` 18)_

**(c) Reconciliação**

- [x] 19. Com `FISCAL_RECONCILIACAO_ATIVA=false` a agenda é **removida** no boot; com `true`, registrada com o nome e o cron da §6.3.6. Idade mínima menor que 5, ou não maior que `NOTABIG_TIMEOUT_MS`, recusa o boot com mensagem clara. _(verificado: `configuracao.test.ts` 7 e `tarefas-agendadas.integracao.test.ts` 19 (pg-boss real))_
- [x] 20. Só entram notas `ENVIANDO`/`PROCESSANDO` com `atualizadaEm` anterior à idade mínima, das mais antigas para as mais novas, no máximo 20; uma nota consultada à mão há pouco não entra. _(verificado: `reconciliar-notas-pendentes.test.ts` 20 e `reconciliar.integracao.test.ts` 20)_
- [x] 21. Cada linha da tabela §6.3.3 (200, 404 em `ENVIANDO` e em `PROCESSANDO`, 429, 401/403, 5xx, 409). _(verificado: `reconciliar-notas-pendentes.test.ts` 21)_
- [x] 22. Pré-voo falhou (404 do `/eu`, 401) → nenhuma consulta de nota e nenhuma gravação. _(verificado: `reconciliar-notas-pendentes.test.ts` 22)_
- [x] 23. Pausa de 3 s entre consultas (relógio falso conta as esperas: 19 para 20 notas); 3 `SEM_RESPOSTA` seguidos param a execução. _(verificado: `reconciliar-notas-pendentes.test.ts` 23)_
- [x] 24. **Corrida:** a consulta manual grava `AUTORIZADA` enquanto a tarefa espera a NotaBig; a resposta da tarefa (`PROCESSANDO`) **não** rebaixa a nota (integração com banco descartável, com uma "barreira" como no critério 11 da FIS-04). _(verificado: `reconciliar.integracao.test.ts` 24 (barreira, banco descartável) e `confirmar-nota.test.ts` (FIS-07))_
- [x] 25. Log da execução: uma linha de resumo com contagens; nada de corpo, token, chave ou CNPJ inteiro. _(verificado: `reconciliar-notas-pendentes.test.ts` 25)_

**Gerais**

- [x] 26. Rotas novas: sem token 401; não admin 403. _(verificado: `rotas-v2-numeracao.test.ts` 26 (inutilização, GET e PUT))_
- [x] 27. A migração aplica num banco descartável e cria só o que a §5.2 lista; `migrate status` em dia; testes de integração verdes. _(verificado: migração aplicada em banco descartável, `prisma migrate status` em dia; `registro-de-inutilizacoes-prisma.integracao.test.ts` 27 e `reconciliar.integracao.test.ts` (índices))_
- [x] 28. `openapi.json` com as 3 rotas novas e o `numero` opcional na emissão (e obrigatório na conferência); `typecheck`, `fronteiras`, `openapi:conferir` e a suíte inteira verdes. _(verificado: `npm run openapi:conferir`, `typecheck`, `fronteiras` e a suíte inteira verdes (ver o CHANGELOG))_
- [ ] 29. **Teste real em homologação** (§11), com o usuário. _(**não verificado**: teste real é do usuário; depende do `.env`, da N3 para a parte b e da janela até 2026-12-19)_

## 10. Casos de teste

Sem banco e sem rede, exceto §10.6.

### 10.1. `testes/numeracao.test.ts` (domínio)

1. `decidirNumero`: as 7 linhas da tabela §4.1 (sem contador × com; ausente × informado acima, igual, abaixo livre, abaixo ocupado); `proximoNumero` 999.999.999 dá 999.999.999; 1.000.000.000 → `NUMERACAO_ESGOTADA`.
2. `pulados` certo (informado 50 com próximo 42 → 8).

### 10.2. `testes/inutilizacao.test.ts` (domínio)

1. `faixasSeCruzam`: encostadas (1–5 e 6–10: não), cruzadas, contidas, iguais.
2. `situacaoAntesDeInutilizar`.
3. UF válida e inválida.

### 10.3. Casos de uso (portas em memória)

1. `emitir-nota.test.ts` (acréscimos): critérios 2, 3, 6, 7, 8 e 10; o pedido que chega à NotaBig falsa em memória tem o número decidido.
2. `semear-numeracao.test.ts` e `consultar-numeracao.test.ts`: critérios 1 e 9.
3. `inutilizar-numeros.test.ts`: cada linha da tabela §4.5 da inutilização; ano padrão com o relógio falso; contador avançado antes da chamada.
4. `reconciliar-notas-pendentes.test.ts`: critérios 20 a 23 com relógio, diário e emissor em memória.
5. `confirmar-nota.test.ts` (acréscimos): `atualizarSeNaoMudou` devolve `null` uma vez → relê e grava; duas vezes → aviso e nada gravado; releitura mostra situação que não pode ir → aviso.

### 10.4. Adaptador e mappers (servidor HTTP falso; testes de contrato com a NotaBig)

1. `inutilizar`: `POST /nfe/inutilizacao` com os nomes da NotaBig (`numero_inicial`...), `modelo` e `ano` sempre presentes; a justificativa **não** aparece no log.
2. `lerInutilizacao` com o exemplo do OpenAPI de referência (dados fictícios: CNPJ `11222333000181`, faixa 20–25, código 102).
3. 422 com `numeros_usados: [21, 23]`; 422 `camada: "sefaz"` com `codigo_sefaz` 563, 256 e 225; 422 sem camada com "certificado".
4. Uma chamada por pedido (sem retentativa).

### 10.5. `testes/rotas-v2.test.ts` (acréscimos)

1. `GET`/`PUT` numeração e `POST` inutilização com portas em memória: envelope, `camelCase`, 201/200.
2. Emissão sem `numero` aceita pelo pipe; conferência sem `numero` → 422.
3. Sem token 401; não admin 403.

### 10.6. Integração (PostgreSQL descartável)

1. `registro-de-notas-prisma.integracao.test.ts` (acréscimos): critérios 4 e 5 (corrida); `reservarNumeroECriar` com falha da criação desfaz o avanço do contador; `atualizarSeNaoMudou` com `atualizadaEm` igual (grava) e diferente (não grava); precisão do `atualizadaEm` (lido = gravado); `listarPendentes` com o índice novo.
2. `numeracao-prisma.integracao.test.ts`: semear, avançar, lista de números para inutilizar com notas e faixas de verdade (critério 9), limite de 200.
3. `registro-de-inutilizacoes-prisma.integracao.test.ts`: unicidade da faixa, corrida (`Promise.all`), avanço do contador na mesma transação.
4. `reconciliar.integracao.test.ts`: critério 24 (corrida com barreira).
5. A migração cria só o que a §5.2 lista; nada no `public`.

## 11. Verificação real em homologação (skill `verify`, com o usuário)

Pré-requisitos: `apps/api/.env` preenchido pelo usuário, janela da NotaBig aberta (até **2026-12-19**, ou N10), **N3** para a parte (b), toda chamada confirmada na hora. Números e refs combinados com o usuário (refs `andre-...`).

| # | Passo | Esperado |
|---|-------|----------|
| 1 | `PUT /v2/fiscal/numeracao/{CNPJ de teste}` com `proximoNumero` acima do maior número já usado em homologação (o usuário informa) | 201 |
| 2 | `POST /v2/fiscal/nfe` **sem** `numero`, ref nova | 201 com o número do contador; o contador avançou |
| 3 | `PUT` avançando 3 números | 200; `GET` lista os 3 em `numerosParaInutilizar` |
| 4 | `POST /v2/fiscal/nfe/inutilizacao` com esses 3 números | 201 `INUTILIZADA` com protocolo; `GET` não lista mais |
| 5 | Repetir o passo 4 | 200, `jaEstavaInutilizada: true` |
| 6 | Inutilizar uma faixa que contém a nota do passo 2 | 409 `FAIXA_COM_NOTA_EMITIDA` (local, sem chamar) |
| 7 | Emitir com `numero` dentro da faixa inutilizada do passo 4 | 409 `NUMERO_JA_USADO` local (ou, se forçado fora do contador, a Sefaz devolve 206 → `NUMERO_INUTILIZADO`) |
| 8 | Ligar `FISCAL_RECONCILIACAO_ATIVA=true` com idade mínima pequena (≥ 5) e deixar uma nota `PROCESSANDO` (ou `ENVIANDO`, simulada com tempo esgotado curto) | Na execução seguinte do cron, a nota fecha; o log tem a linha de resumo; nenhum dado sensível |
| 9 | Desligar a variável e reiniciar | A agenda some do `pgboss.schedule` |

## 12. Perguntas abertas e o que depende do usuário ou da NotaBig

| # | Quem | O quê | Bloqueia |
|---|------|-------|----------|
| 1 | **Usuário** | **U2: quem aloca o número?** Esta spec assume **a plataforma** (D-1, DV-47). Se for o ERP, a parte (a) encolhe (quadro do topo) | Implementar a parte (a) |
| 2 | Usuário | Confirmar a **semente** manual por série (D-2) e de onde vem o primeiro número em produção (último número usado na Focus, por CNPJ e série) | Ponte e virada (FIS-09, FIS-12) |
| 3 | Usuário | Aprovar o limite de **1000 números por faixa** (D-8, DV-50) e guardar a justificativa da inutilização (D-9) | Parte (b) |
| 4 | Usuário | Aprovar a **gravação condicional** no `ConfirmarNota` (D-12), que muda código da FIS-04 | Parte (c) |
| 5 | Usuário | Quando ligar a reconciliação (`FISCAL_RECONCILIACAO_ATIVA`) e com que idade mínima | Operação |
| 6 | Usuário → NotaBig | **N3:** liberar `nfe:inutilizar` no token de teste | Teste real da parte (b) |
| 7 | Usuário → NotaBig | **N5 (aberta):** repetir a mesma `ref` com a nota em `processando` responde 200 ou 202? (a reconciliação não reenvia, mas o admin pode, depois de ver a nota parada) | Não |
| 8 | Usuário → NotaBig | **N6 (aberta):** tempo máximo de uma chamada síncrona de `POST /nfe` até virar 202, e o tempo de cliente recomendado. A idade mínima da reconciliação **tem de ser maior** que ele (hoje garantido por `NOTABIG_TIMEOUT_MS`, 30 s) | Não (calibra a idade mínima) |
| 9 | Usuário → NotaBig | **N7 (aberta):** há como **reservar** o próximo número na NotaBig? Se houver, muda a parte (a) | Antes do ERP |
| 10 | Usuário → NotaBig | **N17 (nova):** depois de um 503 na inutilização, a repetição devolve o 200 da NotaBig (ela guardou) ou um 422 da Sefaz com 563, 256 ou 206? (DV-53) | Não (premissa) |
| 11 | Usuário → NotaBig | **N18 (nova):** há limite de tamanho de faixa por pedido na NotaBig? A NotaBig confere a `uf` contra o certificado? | Não |
