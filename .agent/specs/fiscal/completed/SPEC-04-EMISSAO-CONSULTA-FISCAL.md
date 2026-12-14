# Fiscal 04 — Emissão (`POST /v2/fiscal/nfe`), consulta (`GET /v2/fiscal/nfe/{ref}?cnpj=`) e tabela `fiscal.nota`

| Campo        | Valor |
|--------------|-------|
| Status       | Concluída (2026-12-12) |
| Lugar        | Sistema novo (`apps/api/prisma/`, `apps/api/src/modulos/fiscal/`) |
| Fase         | 3 · Fiscal, construção antecipada ([ADR-001 do fiscal](../../../docs/fiscal/adr/ADR-001-CONSTRUIR-ANTES-DAS-FASES-1-E-2.md), aceita em 2026-12-12) |
| Dependências | [FIS-01](./SPEC-01-BASE-FISCAL.md) **com a base Prisma**; [FIS-03](./SPEC-03-CONFERENCIA-FISCAL.md) (formato do pedido, modelo, ambiente, `ref`, tradução da recusa, porta `EmissorFiscal`). Para o teste real: certificado ativo do CNPJ de teste no cofre (já está, segundo o `10` N10) |
| Bloqueia     | — (próximos planos: cancelamento, carta, inutilização, arquivos, NFC-e, ponte `legado-erp`, tarefa `conferir-pendentes`) |
| Referência   | Plano [`09`](../../../../docs/fiscal-v2/09-plano-primeira-entrega-notabig.md) §1.2, §1.4 (E1, E2, E4), §4 inteira e §5.2 (F4); [`08`](../../../../docs/fiscal-v2/08-emissao-nfe.md) §3 (E2); [`10`](../../../../docs/fiscal-v2/10-pendencias-e-divergencias-notabig.md) §3 (numeração), §4 (N1, N5, N6, N7) e §5 (U2, U5); regra [`api-contract`](../../../rules/api-contract.md); skill [`migration`](../../../skills/migration/SKILL.md) |

> **Revisão 1 (2026-12-12) — formato da `api-contract` e recomendações aceitas (usuário):**
> - Resposta em `camelCase` (`codigoSefaz`, `jaExistia`...), com `orientacao` e `registro` sempre presentes (`null` quando não se aplicam).
> - Situações em **maiúsculas** (`AUTORIZADA`, `PROCESSANDO`...), no padrão dos enums do projeto (`StatusLicenca`, `TipoDeBackup`); a infra traduz as da NotaBig (`autorizada`...).
> - Sucesso: **201** quando esta chamada criou o registro e **200** quando ele já existia (o mesmo padrão do envio do backup), em vez de repassar 200/202 da NotaBig. "Processando" é dito pela `situacao`, não pelo status HTTP.
> - Erros com `detalhes` `null` ou a lista de campos do 422; sem `registro` nos erros (ele é lido na consulta).
> - Status por tipo de erro (`api-contract` §5): regra de negócio e conflito em **409** (`NOTA_DENEGADA_PELA_SEFAZ`, `NUMERO_JA_USADO`, `AMBIENTE_NAO_LIBERADO`, `EMITENTE_SEM_CERTIFICADO`); dados da nota recusados em **422**.
> - Na emissão, o CNPJ sem certificado ganhou código próprio, `EMITENTE_SEM_CERTIFICADO` (409), resolvendo a DV-25.
> - Aceitas: sem unicidade de número no banco (D-1) e os arquivos novos `portas/diario.ts` e `infra/diario-pino.ts` (D-11).

> **Revisão 2 (2026-12-12) — ajustes da implementação (nenhum muda o escopo):**
> - **Migração:** `apps/api/prisma/migrations/20261212164442_fiscal_nota/` (gerada com `migrate dev --create-only` num banco descartável e revisada: só `CREATE SCHEMA IF NOT EXISTS "fiscal"`, o `CREATE TYPE`, o `CREATE TABLE` e o índice `nota_cnpj_ref_unica`; nada no `public`). Ganhou um comentário de cabeçalho antes do commit.
> - **422 `camada: "sefaz"` (premissa nova, DV-36):** o plano não diz onde a nota vem no corpo do 422. A infra lê o campo `nota` do corpo, ou os próprios campos do corpo. Sem nota legível, o desfecho é `INCERTO` (o registro continua `ENVIANDO` e a resposta manda consultar), em vez de adivinhar a situação.
> - **Mensagem do "sem resposta" na emissão:** leva a ref e o CNPJ concretos (`... consulte GET /v2/fiscal/nfe/teste-0001?cnpj=11222333000181.`), no mesmo formato da `orientacao`, em vez do `{ref}` literal da tabela §4.3.
> - **`Diario`:** `aviso(mensagem, dados?)` e `erro(mensagem, dados?)`; os dados levam `ref`, CNPJ **mascarado**, número, série e `idDaRequisicao`. Para isso o `mascararCnpj` saiu de `infra/notabig/cliente-http.ts` (FIS-01) para `dominio/cnpj.ts` (o cliente passa a importar de lá).
> - **Repositório Prisma:** criado pelo Nest com `useClass` (`@Injectable()`, recebendo o `ClienteDoPrisma`), porque a regra `prisma-so-na-infra` (FIS-01) recusa o `fiscal.module.ts` importando o cliente do Prisma. A violação de unicidade é reconhecida pelo código `P2002` (a única unicidade da tabela, além da chave primária gerada, é a `nota_cnpj_ref_unica`).
> - **`ResultadoDaNota` e `orientacaoDa`** ficam em `aplicacao/emitir-nota.ts` e a consulta reaproveita. Um 2xx diferente de 200/202 na emissão é `INCERTO`.
> - **Testes:** as rotas usam o registro em memória no lugar do banco; o critério 11 (corrida) roda no teste de integração com o banco descartável, no nível do caso de uso, com uma "barreira" que faz as duas emissões disputarem a criação de verdade. O teste da FIS-03 do 422 `sefaz` sem nota passou a esperar `INCERTO`.
> - **Não admin 403:** DV-35 (FIS-01 Revisão 3); resolvida em 2026-12-13 (FIS-01 Revisão 4): 403 `SEM_PERMISSAO` verificado.
> - **Fora da lista:** `dominio/cnpj.ts` e `infra/notabig/cliente-http.ts` (a mudança do `mascararCnpj`), `infra/notabig/cofre-notabig.ts` não mudou.

> **Revisão 4 (2026-12-13) — cancelamento da FIS-05:** a situação `CANCELADA` passa a nascer também do cancelamento da [FIS-05](./SPEC-05-EVENTOS-DA-NOTA-FISCAL.md) (`ConfirmarNota.aplicar` com a nota devolvida pela NotaBig; `AUTORIZADA → CANCELADA` já era permitido pela §6.1). O comentário do enum no `schema.prisma` passou a citar a FIS-05. A tabela `fiscal.nota` ganhou só o lado "muitos" da relação com `fiscal.evento_da_nota` (sem coluna nova). Nenhum comportamento da emissão nem da consulta mudou.

> **Revisão 5 (2026-12-14) — numeração da plataforma e gravação condicional ([FIS-07](./SPEC-07-NUMERACAO-E-INTEGRIDADE-FISCAL.md), U2 decidida: a plataforma aloca):**
> - §2 "quem chama informa `numero` e `serie`" deixa de valer para o **`numero`**: ele passou a **opcional** na emissão; sem ele, a plataforma usa o próximo número do contador da série (`fiscal.numeracao`). A `serie` continua informada.
> - §6.2: o `criarEnviando` foi **substituído** por `reservarNumeroECriar` (decide o número e cria o registro numa transação só, com `SELECT ... FOR UPDATE` no contador).
> - §6.5: o `ConfirmarNota` grava de forma **condicional** (o `atualizadaEm` faz papel de versão, D-12 da FIS-07): uma resposta velha não rebaixa a nota.
> - §4.3 (Revisão 3): a mensagem de `NUMERO_JA_USADO`/`NUMERO_INUTILIZADO` vinda da Sefaz passou a dizer "Envie a nota com uma ref nova e OUTRO número (ou sem o campo numero, para a plataforma escolher o próximo); a plataforma recusa a mesma ref com outro número: REF_JA_USADA_COM_OUTRO_NUMERO." O código não mudou.
> - §5.1: dois índices novos (não únicos) em `fiscal.nota`: `nota_situacao_atualizada_idx` e `nota_serie_numero_idx`. Continua **sem** unicidade de número (D-1, DV-11).

## 1. Objetivo

Emitir a NF-e (modelo 55) pela NotaBig e consultá-la, guardando **o nosso registro** da nota (situação e identificadores) no schema `fiscal`. O coração é a decisão E2, **"registrar antes, confirmar depois"**: gravamos `ENVIANDO` **antes** de chamar a NotaBig; se a resposta se perder, o registro mostra que a nota pode existir lá e o reenvio com a **mesma `ref`** é seguro (a NotaBig é idempotente por `ref`).

## 2. Escopo

**Dentro do escopo**

- `POST /v2/fiscal/nfe` (F3) e `GET /v2/fiscal/nfe/{ref}?cnpj=` (F4), só admin.
- Tabela `fiscal.nota` (model Prisma + **primeira migração** do `apps/api`), porta `RegistroDeNotas`, repositório Prisma e versão em memória.
- `dominio/nota.ts`: as situações e as **transições permitidas**.
- Casos de uso `emitir-nota.ts`, `consultar-nota.ts` e `confirmar-nota.ts` (aplica o resultado da NotaBig ao registro).
- `EmissorFiscal.emitir` e `EmissorFiscal.consultar`; classificação do 422 da Sefaz e dos 422 "sem camada".
- `registro` preenchido na resposta quando `FISCAL_ANEXAR_REGISTRO=true` (U5).

**Fora do escopo**

| Item | Onde |
|------|------|
| Alocar `numero` e `serie` | Quem chama informa os dois (`09` §4.6). Quem aloca é a decisão U2 (`10` §3), antes de ligar o ERP |
| Tarefa `conferir-pendentes` (resolver `ENVIANDO` e `PROCESSANDO` antigos) | `09` §6; nesta fase quem fecha `PROCESSANDO` é a consulta (F4) |
| Cota, franquia, `emissao_log`, licença, idempotência por `X-Idempotency-Key`, duplicidade por hash | Ponte `legado-erp` (`09` §6) |
| Cancelamento, carta de correção, inutilização, XML e DANFE | `09` §6 |
| NFC-e e produção (`ambiente: 1`) | `09` §6; produção nunca sem confirmação do usuário |
| Guardar a nota inteira ou dados do destinatário | Nunca: o registro guarda **só situação e identificadores** (`09` §4.5) |

## 3. Arquivos afetados

| Arquivo | Ação | O quê |
|---------|------|-------|
| `apps/api/prisma/schema.prisma` | alterar | Enum `SituacaoDaNota` e model `Nota` em `@@schema("fiscal")` (§5.1) |
| `apps/api/prisma/migrations/<carimbo>_fiscal_nota/migration.sql` | criar | Cria o schema `fiscal`, o enum, a tabela e o índice (§5.2) |
| `modulos/fiscal/dominio/nota.ts` | criar | Situações e transições (§6.1) |
| `modulos/fiscal/dominio/erros.ts` | alterar | Códigos da §4.3 |
| `modulos/fiscal/aplicacao/portas/registro-de-notas.ts` | criar | §6.2 |
| `modulos/fiscal/aplicacao/portas/emissor-fiscal.ts` | alterar | `NotaDoProvedor`, `emitir`, `consultar` (§6.3) |
| `modulos/fiscal/aplicacao/portas/diario.ts` | criar | Porta `Diario` (`aviso` e `erro`) para os casos de uso registrarem no log sem importar o pino (§6.10). Arquivo novo em relação ao `09` §2 (o `10` §2 adiou o "diário"); aprovado em 2026-12-12 (D-11) |
| `modulos/fiscal/infra/diario-pino.ts` | criar | Implementa o `Diario` com o logger da plataforma (mesmo padrão do backup) |
| `modulos/fiscal/aplicacao/emitir-nota.ts` | criar | §6.4 |
| `modulos/fiscal/aplicacao/confirmar-nota.ts` | criar | §6.5 |
| `modulos/fiscal/aplicacao/consultar-nota.ts` | criar | §6.6 |
| `modulos/fiscal/infra/notabig/emissor-notabig.ts` | alterar | `emitir` e `consultar` (§6.7) |
| `modulos/fiscal/infra/notabig/mapper-erros.ts` | alterar | 422 `sefaz` e 422 "sem camada" por texto (§6.7) |
| `modulos/fiscal/infra/notabig/mapper-resposta.ts` | alterar | Leitura e tradução da `Nota` (§6.7) |
| `modulos/fiscal/infra/prisma/registro-de-notas-prisma.ts` | criar | Implementa `RegistroDeNotas` (§6.8) |
| `modulos/fiscal/http/nfe.controller.ts` | alterar | `POST` e `GET` (§6.9) |
| `modulos/fiscal/http/esquemas.ts` | alterar | `ref` obrigatória na emissão; parâmetros e saídas |
| `modulos/fiscal/fiscal.module.ts` | alterar | Registro, diário, casos de uso |
| `modulos/fiscal/testes/nota.test.ts`, `emitir-nota.test.ts`, `confirmar-nota.test.ts`, `consultar-nota.test.ts`, `em-memoria/registro-de-notas-em-memoria.ts` | criar | §10 |
| `modulos/fiscal/testes/registro-de-notas-prisma.integracao.test.ts` | criar | Integração (§10.6). O `09` §2 chama de `registro-de-notas-prisma.test.ts`, mas sem o `.integracao` o Vitest roda no projeto **sem banco** e falha (DV-12) |
| `modulos/fiscal/testes/emissor-notabig.test.ts`, `mapper-erros.test.ts`, `mapper-resposta.test.ts`, `em-memoria/emissor-em-memoria.ts`, `rotas-v2.test.ts` | alterar | §10 |
| `apps/api/openapi.json` | alterar | Regerado no mesmo commit |

## 4. Contrato da API

### 4.1. `POST /v2/fiscal/nfe` (emitir)

| Item | Valor |
|------|-------|
| Quem chama | Painel administrativo (ou teste) · `@RotaDoAdmin()` (U1) |
| NotaBig | `POST /nfe` (`nfe:emitir`). Limites: 60 pedidos/min em teste; em produção, 30/min por CNPJ neste método |
| Corpo | O `PedidoDeNota` da [FIS-03 §6.5](./SPEC-03-CONFERENCIA-FISCAL.md#65-formato-do-pedido-httpesquemasts) (formato da NotaBig), **repassado**, com a `ref` **obrigatória** (1 a 60 caracteres) |
| Sucesso | **201** quando esta chamada **criou** o registro da nota; **200** quando o registro já existia (repetição ou reenvio da mesma `ref`). Vale para qualquer `situacao` devolvida (`AUTORIZADA`, `PROCESSANDO`...) |

Validações locais **antes** de qualquer gravação ou chamada (`09` §4.2):

| Regra | Se falhar | `codigo` |
|-------|-----------|----------|
| Formato do pedido (FIS-03 §6.5) e `ref` presente | 422 com **todos** os campos | `ENTRADA_INVALIDA` |
| `modelo` = 55 | 409 | `MODELO_NAO_LIBERADO` |
| `ambiente` em `FISCAL_AMBIENTES_LIBERADOS` | 409 | `AMBIENTE_NAO_LIBERADO` |
| Já existe registro com a mesma (`cnpj`, `ref`) e **outro** `numero`, `serie`, `modelo` ou `ambiente` | 409 | `REF_JA_USADA_COM_OUTRO_NUMERO` |

Saída (formato da `api-contract` §4):

```json
{
  "data": {
    "ref": "teste-0001",
    "situacao": "AUTORIZADA",
    "codigoSefaz": "100",
    "motivo": "Autorizado o uso da NF-e",
    "chave": "<44 dígitos>",
    "serie": 1,
    "numero": 1,
    "protocolo": "<protocolo>",
    "modelo": 55,
    "jaExistia": false,
    "orientacao": null,
    "registro": {
      "id": "<uuid>", "cnpjEmitente": "11222333000181", "modelo": 55, "ambiente": 2,
      "ref": "teste-0001", "serie": 1, "numero": 1, "situacao": "AUTORIZADA",
      "chave": "<44 dígitos>", "protocolo": "<protocolo>", "codigoSefaz": "100",
      "motivo": "Autorizado o uso da NF-e", "idDaRequisicao": "<uuid>",
      "criadaEm": "2026-12-12T18:00:00.000Z", "atualizadaEm": "2026-12-12T18:00:02.000Z"
    }
  }
}
```

| Campo nosso | Campo da NotaBig | Observação |
|-------------|------------------|------------|
| `ref` | `ref` | |
| `situacao` | `situacao` | Em maiúsculas: `PROCESSANDO`, `AUTORIZADA`, `REJEITADA`, `DENEGADA`, `CANCELADA` |
| `codigoSefaz` | `codigo_sefaz` | `null` quando não houver |
| `motivo` | `motivo` | `null` quando não houver |
| `chave` | `chave` | `null` enquanto não houver |
| `serie`, `numero`, `modelo` | iguais | |
| `protocolo` | `protocolo` | `null` enquanto `PROCESSANDO` (E4) |
| `jaExistia` | `ja_existia` | Só a emissão traz; na consulta, `null` |
| `orientacao` | — (nosso) | Com `PROCESSANDO`: "A Sefaz ainda não respondeu. Consulte GET /v2/fiscal/nfe/teste-0001?cnpj=11222333000181 em alguns instantes." Nas outras situações: `null` |
| `registro` | — (nosso) | O nosso registro (§6.2) com `FISCAL_ANEXAR_REGISTRO=true`; `null` com `false` (U5: muda sem mexer no código) |

> O `registro` mostra o CNPJ inteiro: ele vai **na resposta** ao admin (que enviou o CNPJ), nunca no log.

### 4.2. `GET /v2/fiscal/nfe/{ref}?cnpj={cnpj}` (consultar)

| Item | Valor |
|------|-------|
| Quem chama | Admin · `@RotaDoAdmin()` |
| NotaBig | `GET /nfe/{ref}?cnpj=` (`nfe:consultar`). A NotaBig **não** fala com a Sefaz aqui: devolve a nota como está |
| Entrada | `ref` no caminho (1 a 60 caracteres); `cnpj` na query, **obrigatório** na nossa rota (14 dígitos), para evitar o 409 "a ref existe em mais de um CNPJ" (`09` §5.2) |
| Sucesso | **200**, mesmo formato da §4.1, com `jaExistia: null`. `registro` é `null` quando `FISCAL_ANEXAR_REGISTRO=false` **ou** quando a nota não foi emitida por esta plataforma (não criamos registro na consulta) |

> **Revisão 3 (2026-12-13) — rejeições 539 e 206 da Sefaz (ajuste A2, achado no teste em homologação):** a rejeição `NOTA_REJEITADA_PELA_SEFAZ` sempre orientava "corrija os dados e envie de novo com a **mesma ref e o mesmo número**". Para dois códigos isso engana, porque o **número** está queimado e reenviar com ele nunca funciona:
> - **539** (Duplicidade de NF-e, com diferença na Chave de Acesso: o número já foi usado com outra chave) → **409 `NUMERO_JA_USADO`** (código que já existia, ganhou mensagem própria para quando a origem é a Sefaz);
> - **206** (NF-e já está inutilizada na base da SEFAZ) → **409 `NUMERO_INUTILIZADO`** (código **novo**).
> - A mensagem manda usar **OUTRO número e uma ref nova** (a plataforma recusa a mesma ref com outro número: `REF_JA_USADA_COM_OUTRO_NUMERO`) e avisa que a nota anterior ficou registrada como rejeitada. O **registro continua `REJEITADA`**, com código e motivo da Sefaz, como na rejeição comum (o `ConfirmarNota` não mudou).
> - A regra fica **num lugar só**: a tabela `REJEICOES_COM_NUMERO_QUEIMADO` e a função `traduzirRejeicaoDaSefaz` em `dominio/erros.ts` (o `emitir-nota.ts` só chama a função). Tratar um código novo é acrescentar uma linha.
> - Os demais códigos continuam 422 `NOTA_REJEITADA_PELA_SEFAZ`. O critério 5 desta spec segue valendo para eles (o teste passou a usar o código 225 como rejeição "comum").
> - **Ponto em aberto (não implementado):** o código **204** (duplicidade de NF-e com a **mesma** chave de acesso) pode pedir o mesmo tratamento; falta ver como a NotaBig o devolve (registrado no `CHANGELOG.md`).

### 4.3. Erros (acrescentam à [tabela comum da FIS-01 §4.2](./SPEC-01-BASE-FISCAL.md#42-tradução-comum-dos-erros-da-notabig-vale-para-todas-as-rotas-do-módulo))

Desfechos da emissão (refina a tabela do `09` §4.3; a coluna "registro" diz como o nosso registro fica). Todos com `detalhes: null`, salvo onde a coluna diz outra coisa.

| Resposta da NotaBig | Registro | Status | `codigo` | `mensagem` | `detalhes` |
|---------------------|----------|:------:|----------|------------|------------|
| 200 autorizada | `AUTORIZADA` + chave, protocolo, código, motivo | 201 ou 200 (§4.1) | — | — | — |
| 202 `processando` | `PROCESSANDO` | 201 ou 200 (§4.1), com `orientacao` | — | — | — |
| 422 `camada: "sefaz"`, `situacao: "rejeitada"` (qualquer código, **menos 539 e 206**) | `REJEITADA` + código e motivo | 422 | `NOTA_REJEITADA_PELA_SEFAZ` | "A Sefaz rejeitou a nota (código <codigo_sefaz>: <motivo>). Corrija os dados e envie de novo com a mesma ref e o mesmo número." | `null` |
| 422 `camada: "sefaz"`, `situacao: "rejeitada"`, `codigo_sefaz` **539** (Revisão 3) | `REJEITADA` + código e motivo | 409 | `NUMERO_JA_USADO` | "A Sefaz rejeitou o número desta nota (código 539: <motivo>): este número já foi usado em outra nota, com outra chave de acesso. Envie a nota com OUTRO número e uma ref nova (a plataforma recusa a mesma ref com outro número: REF_JA_USADA_COM_OUTRO_NUMERO). A nota anterior ficou registrada como rejeitada." | `null` |
| 422 `camada: "sefaz"`, `situacao: "rejeitada"`, `codigo_sefaz` **206** (Revisão 3) | `REJEITADA` + código e motivo | 409 | `NUMERO_INUTILIZADO` | "A Sefaz rejeitou o número desta nota (código 206: <motivo>): este número já foi inutilizado na Sefaz (declarado como não usado) e não pode mais ser usado. Envie a nota com OUTRO número e uma ref nova (...). A nota anterior ficou registrada como rejeitada." | `null` |
| 422 `camada: "sefaz"`, `situacao: "denegada"` | `DENEGADA` + código e motivo | 409 | `NOTA_DENEGADA_PELA_SEFAZ` | "A Sefaz denegou a nota (código <codigo_sefaz>: <motivo>). Este número não pode ser usado de novo." | `null` |
| 422 `camada: "conta"` | `RECUSADA` (`motivo`: texto da NotaBig) | 422 | `NOTA_RECUSADA_NA_CONTA` | como na FIS-03 §4.2 | lista (FIS-03 §4.3) |
| 422 `camada: "regras"` | `RECUSADA` | 422 | `NOTA_RECUSADA_NAS_REGRAS` | idem | lista |
| 422 sem `camada`, texto não reconhecido | `RECUSADA` | 422 | `NOTA_RECUSADA_NA_CONFERENCIA` | idem | lista dos `errors` ou `null` |
| 422 "número já usado" (classificado por texto, §6.7; **sem** `camada`, ou seja, não vem da Sefaz) | `RECUSADA` | 409 | `NUMERO_JA_USADO` | o texto da NotaBig | `null` |
| 422 "CNPJ sem certificado ativo" (por texto) | `RECUSADA` | 409 | `EMITENTE_SEM_CERTIFICADO` | "O CNPJ emitente não tem certificado ativo na NotaBig. Envie o certificado (POST /v2/fiscal/certificados) e tente de novo." | `null` |
| 422 "produção não liberada" (por texto) | `RECUSADA` | 409 | `AMBIENTE_NAO_LIBERADO` | o texto da NotaBig | `null` |
| 409 (a mesma `ref` sendo emitida agora) | **não muda** | 409 | `REF_EM_PROCESSAMENTO` | "Esta nota está sendo emitida agora. Repita em alguns segundos." | `null` |
| 401 / 403 / 404 | `RECUSADA` só se estava `ENVIANDO` (`motivo`: o código, ex.: `NOTABIG_CREDENCIAL_RECUSADA`) | 503 | tabela comum | 403 com `nfe:emitir` na mensagem | `null` |
| 429 | idem (`motivo`: `NOTABIG_LIMITE_DE_PEDIDOS`) | 429 | `NOTABIG_LIMITE_DE_PEDIDOS` | tabela comum | `null` |
| Tempo esgotado, rede, `5xx`, resposta inesperada | **não muda** (continua `ENVIANDO`) | 503 | `NOTABIG_SEM_RESPOSTA` ou `NOTABIG_RESPOSTA_INESPERADA` | `NOTABIG_SEM_RESPOSTA`: "A nota pode ter sido emitida. Repita com a mesma ref ou consulte GET /v2/fiscal/nfe/{ref}." | `null` |
| Concorrência: outra chamada criou o registro da mesma (`cnpj`, `ref`) neste instante (local, **sem chamar**) | o da outra chamada | 409 | `REF_EM_PROCESSAMENTO` | idem acima | `null` |
| Local: mesma `ref` com outro número, série, modelo ou ambiente | não muda | 409 | `REF_JA_USADA_COM_OUTRO_NUMERO` | "A ref teste-0001 já foi usada com o número 1, série 1, modelo 55, ambiente 2. Use outra ref ou os mesmos valores." | `null` |

Por que 409 e não 422 em `NOTA_DENEGADA_PELA_SEFAZ`, `NUMERO_JA_USADO`, `NUMERO_INUTILIZADO`, `EMITENTE_SEM_CERTIFICADO` e `AMBIENTE_NAO_LIBERADO`: o pedido está bem formado; o que impede é o **estado** (nota denegada não volta, número já gasto, CNPJ sem certificado, ambiente fechado). A `api-contract` §5 põe "regra de negócio violada / conflito de estado / duplicidade" em 409. `NOTA_REJEITADA_PELA_SEFAZ` fica em 422 porque se resolve **corrigindo os dados** da nota e reenviando.

Consulta:

| Resposta da NotaBig | Status | `codigo` | Observação |
|---------------------|:------:|----------|------------|
| 200 | 200 | — | Registro atualizado pelo `confirmar-nota`, se existir |
| 404 | 404 | `NOTA_NAO_ENCONTRADA` | "Não há nota com esta ref para este CNPJ." O registro local **não** muda. Nota de suporte: o 404 também pode ser a chave de teste errada (DV-22); a linha de log leva `possivelChaveDeTeste: true` |
| 401, 403 (`nfe:consultar`), 429, tempo esgotado | tabela comum | | O registro **não** muda |
| `cnpj` ausente ou inválido, `ref` fora de 1 a 60 | 422 | `ENTRADA_INVALIDA` | Sem chamar; lista de campos |

### 4.4. Tabela de status

| Status | `POST /v2/fiscal/nfe` | `GET /v2/fiscal/nfe/{ref}` |
|:------:|-----------------------|----------------------------|
| 200 | Registro já existia (repetição ou reenvio) | Nota encontrada |
| 201 | Registro criado nesta chamada | — |
| 401 / 403 | Guard | Guard |
| 404 | — | `NOTA_NAO_ENCONTRADA` |
| 409 | `MODELO_NAO_LIBERADO`, `AMBIENTE_NAO_LIBERADO`, `REF_JA_USADA_COM_OUTRO_NUMERO`, `REF_EM_PROCESSAMENTO`, `NOTA_DENEGADA_PELA_SEFAZ`, `NUMERO_JA_USADO`, `NUMERO_INUTILIZADO`, `EMITENTE_SEM_CERTIFICADO` | — |
| 422 | `ENTRADA_INVALIDA`, `NOTA_REJEITADA_PELA_SEFAZ`, `NOTA_RECUSADA_NA_CONTA`, `NOTA_RECUSADA_NAS_REGRAS`, `NOTA_RECUSADA_NA_CONFERENCIA` | `ENTRADA_INVALIDA` |
| 429 | `NOTABIG_LIMITE_DE_PEDIDOS` | idem |
| 503 | `NOTABIG_*` | idem |

Tipos do `ErroDeNegocio`: 409 → `CONFLITO`; 422 → `ENTRADA_INVALIDA`; 404 → `NAO_ENCONTRADO`. Nenhum tipo novo em `plataforma/erros` (DV-27).

## 5. Dados e eventos

### 5.1. Model (refina o esquema ilustrativo do `09` §4.5)

```prisma
/// Situação do NOSSO registro. As da NotaBig (em maiúsculas, padrão dos enums do projeto)
/// mais duas locais: ENVIANDO e RECUSADA.
enum SituacaoDaNota {
  ENVIANDO     // local: gravado ANTES de chamar a NotaBig; pode ter virado nota lá
  PROCESSANDO  // NotaBig: a Sefaz não respondeu a tempo; a NotaBig consulta sozinha a cada minuto
  AUTORIZADA   // NotaBig: Sefaz autorizou
  REJEITADA    // NotaBig: Sefaz rejeitou; corrigir e reenviar com a mesma ref e o mesmo número (exceto 539 e 206: o número está queimado, Revisão 3)
  DENEGADA     // NotaBig: Sefaz denegou (fim)
  CANCELADA    // NotaBig: cancelada (cancelamento é de outro plano)
  RECUSADA     // local: a NotaBig recusou antes da Sefaz, ou nem aceitou o pedido (credencial, limite)
  @@schema("fiscal")
}

/// O nosso registro de uma nota pedida à NotaBig. SÓ situação e identificadores:
/// nunca a nota inteira nem dados do destinatário (09 §4.5).
model Nota {
  id             String         @id @default(uuid()) @db.Uuid
  cnpjEmitente   String         @map("cnpj_emitente") @db.VarChar(14)  // texto: preserva o zero à esquerda
  modelo         Int                                                    // 55 nesta fase
  ambiente       Int                                                    // 2 nesta fase
  ref            String         @db.VarChar(60)
  serie          Int
  numero         Int
  situacao       SituacaoDaNota
  chave          String?        @db.VarChar(44)
  protocolo      String?        @db.VarChar(60)                         // nulo enquanto PROCESSANDO
  codigoSefaz    String?        @map("codigo_sefaz") @db.VarChar(10)
  motivo         String?        @db.VarChar(500)                        // texto da NotaBig/Sefaz ou o nosso código
  idDaRequisicao String?        @map("id_da_requisicao") @db.Uuid       // X-Request-Id da ÚLTIMA chamada
  criadaEm       DateTime       @default(now()) @map("criada_em")
  atualizadaEm   DateTime       @updatedAt @map("atualizada_em")

  // Mesma regra da NotaBig: a ref é única por CNPJ. É ela que resolve duas emissões simultâneas.
  @@unique([cnpjEmitente, ref], map: "nota_cnpj_ref_unica")
  @@map("nota")
  @@schema("fiscal")
}
```

Diferenças em relação ao `09` §4.5:

- Valores do enum em **maiúsculas** (o `09` usava minúsculas, como a NotaBig). A tradução fica no `mapper-resposta.ts`.
- **Sem** a segunda unicidade `(cnpjEmitente, ambiente, modelo, serie, numero)` que o `09` marcava "confirmar na spec" (D-1, aceita em 2026-12-12; DV-11). Motivo: um registro `RECUSADA` (por exemplo, por 429 ou token vencido) **nunca** chegou à NotaBig e o número continua livre lá; com a unicidade, o mesmo número numa `ref` nova seria barrado pelo nosso banco com um erro sem tradução. Quem garante "número uma vez só" nesta fase é a NotaBig (`NUMERO_JA_USADO`). A unicidade **parcial** (`WHERE situacao <> 'RECUSADA'`) fica para a decisão U2 da numeração.
- Tamanhos máximos em `protocolo`, `codigoSefaz` e `motivo` (o `09` deixava sem). `motivo` maior que 500 caracteres é **cortado** pelo repositório (o texto inteiro vai na resposta, não no banco).
- `idDaRequisicao` continua `@db.Uuid`, porque a FIS-01 §6.4.2 garante que o id enviado à NotaBig é sempre UUID (DV-10).
- Nomes de constraint explícitos (skill `migration` §2.3).

### 5.2. Migração

- `npx prisma migrate dev --name fiscal_nota --create-only` no `apps/api`, com `DATABASE_URL` (e `SHADOW_DATABASE_URL`) num banco **descartável**.
- Revisar o SQL (skill `migration` §2.3): só `CREATE SCHEMA IF NOT EXISTS "fiscal"`, o `CREATE TYPE`, o `CREATE TABLE` e o índice único; **nada** no `public`. A tabela de controle fica em `api_migracoes` (FIS-01 D-7).
- É a **primeira migração** do `apps/api`. Em produção ela roda pelo `infra/deploy.sh` (FIS-01 §6.10.4), com backup do banco antes (skill `migration` §4.5). Tabela nova e vazia: sem migração de dados.

### 5.3. Eventos

Nenhum publicado nem escutado nesta fase. O evento de cota/franquia nasce com a ponte do ERP.

## 6. Especificação técnica

### 6.1. Situações e transições (`dominio/nota.ts`)

Lacuna do `09` (DV-13): ele diz "grava `enviando`" a cada emissão, mas repetir a emissão de uma nota já autorizada com a mesma `ref` (idempotência) **rebaixaria** o registro para `ENVIANDO`; se a resposta da repetição se perdesse, a nota autorizada ficaria marcada como "pode não existir". Regra desta spec:

**Antes de chamar a NotaBig** (`situacaoAntesDeEnviar`):

| Registro atual | O que gravamos antes da chamada |
|----------------|--------------------------------|
| não existe | **cria** em `ENVIANDO` |
| `ENVIANDO`, `RECUSADA`, `REJEITADA` | passa para `ENVIANDO` (é um envio novo de verdade: reenvio após falha, recusa ou correção) |
| `PROCESSANDO`, `AUTORIZADA`, `DENEGADA`, `CANCELADA` | **não muda** (a NotaBig devolve a mesma nota; nada é rebaixado) |

**Depois da resposta** (`podeIrPara`, usada por `confirmar-nota`):

| De \ Para | `PROCESSANDO` | `AUTORIZADA` | `REJEITADA` | `DENEGADA` | `CANCELADA` | `RECUSADA` |
|-----------|:---:|:---:|:---:|:---:|:---:|:---:|
| `ENVIANDO` | sim | sim | sim | sim | sim | sim |
| `PROCESSANDO` | sim (mantém) | sim | sim | sim | sim | **não** |
| `AUTORIZADA` | **não** | sim (mantém) | **não** | **não** | sim | **não** |
| `REJEITADA` | sim | sim | sim (mantém) | sim | **não** | **não** |
| `DENEGADA`, `CANCELADA` | **não** | **não** | **não** | **não** | **não** (mantém) | **não** |
| `RECUSADA` | sim | sim | sim | sim | **não** | sim (mantém) |

- Transição recusada ("não") **não lança erro**: o registro fica como está e o `confirmar-nota` registra um `aviso` no `Diario` (§6.10) com as duas situações (a NotaBig é a fonte da verdade da nota; o nosso registro só não anda para trás).
- `RECUSADA` só nasce de `ENVIANDO`: um erro que não é sobre a nota (401, 429) numa nota `PROCESSANDO` não estraga o registro.
- Os campos chave, protocolo, código e motivo só são atualizados quando a transição é aceita.

```ts
// dominio/nota.ts (trecho)
// As situações do NOSSO registro (as da NotaBig em maiúsculas + ENVIANDO e RECUSADA).
export type SituacaoDoRegistro =
  | 'ENVIANDO' | 'PROCESSANDO' | 'AUTORIZADA' | 'REJEITADA' | 'DENEGADA' | 'CANCELADA' | 'RECUSADA'

// Situações em que um novo envio é um envio NOVO de verdade (vale regravar 'ENVIANDO').
const PODE_REENVIAR: ReadonlySet<SituacaoDoRegistro> = new Set(['ENVIANDO', 'RECUSADA', 'REJEITADA'])

// O que gravar antes de chamar a NotaBig. null = não mexer no registro.
export function situacaoAntesDeEnviar(atual: SituacaoDoRegistro | null): 'ENVIANDO' | null {
  if (atual === null) return 'ENVIANDO'                 // nota nova
  return PODE_REENVIAR.has(atual) ? 'ENVIANDO' : null   // AUTORIZADA & cia.: não rebaixa
}

// A tabela de transições da §6.1 vira um mapa "de → para permitidos".
const PERMITIDAS: Record<SituacaoDoRegistro, ReadonlySet<SituacaoDoRegistro>> = {
  ENVIANDO: new Set(['PROCESSANDO', 'AUTORIZADA', 'REJEITADA', 'DENEGADA', 'CANCELADA', 'RECUSADA']),
  PROCESSANDO: new Set(['PROCESSANDO', 'AUTORIZADA', 'REJEITADA', 'DENEGADA', 'CANCELADA']),
  AUTORIZADA: new Set(['AUTORIZADA', 'CANCELADA']),
  REJEITADA: new Set(['PROCESSANDO', 'AUTORIZADA', 'REJEITADA', 'DENEGADA']),
  DENEGADA: new Set(['DENEGADA']),
  CANCELADA: new Set(['CANCELADA']),
  RECUSADA: new Set(['PROCESSANDO', 'AUTORIZADA', 'REJEITADA', 'DENEGADA', 'RECUSADA']),
}

export function podeIrPara(de: SituacaoDoRegistro, para: SituacaoDoRegistro): boolean {
  return PERMITIDAS[de].has(para)
}
```

### 6.2. Porta `RegistroDeNotas` (`aplicacao/portas/registro-de-notas.ts`)

```ts
// O NOSSO registro das notas (E2). Quem sabe de Prisma e SQL é a infra.
export type RegistroDaNota = {
  id: string
  cnpjEmitente: string
  modelo: number
  ambiente: number
  ref: string
  serie: number
  numero: number
  situacao: SituacaoDoRegistro
  chave: string | null
  protocolo: string | null
  codigoSefaz: string | null
  motivo: string | null
  idDaRequisicao: string | null
  criadaEm: Date
  atualizadaEm: Date
}

export type NovoRegistro = Pick<RegistroDaNota, 'cnpjEmitente' | 'modelo' | 'ambiente' | 'ref' | 'serie' | 'numero' | 'idDaRequisicao'>

export type MudancasDoRegistro = Partial<Pick<RegistroDaNota,
  'situacao' | 'chave' | 'protocolo' | 'codigoSefaz' | 'motivo' | 'idDaRequisicao'>>

export interface RegistroDeNotas {
  buscar(p: { cnpj: string; ref: string }): Promise<RegistroDaNota | null>
  // Cria em 'ENVIANDO'. Se outra chamada criou a MESMA (cnpj, ref) ao mesmo tempo,
  // devolve null (perdeu a corrida) em vez de lançar erro do banco.
  criarEnviando(novo: NovoRegistro): Promise<RegistroDaNota | null>
  // Grava as mudanças (uma gravação atômica) e devolve o registro atualizado.
  atualizar(id: string, mudancas: MudancasDoRegistro): Promise<RegistroDaNota>
}
```

### 6.3. `EmissorFiscal` (acréscimos)

```ts
// A nota como a NotaBig descreve, já nos NOSSOS nomes (a infra traduz).
export type SituacaoNaNotabig = 'PROCESSANDO' | 'AUTORIZADA' | 'REJEITADA' | 'DENEGADA' | 'CANCELADA'

export type NotaDoProvedor = {
  ref: string
  situacao: SituacaoNaNotabig
  codigoSefaz: string | null
  motivo: string | null
  chave: string | null
  serie: number
  numero: number
  protocolo: string | null   // nulo enquanto processando (E4, resolvida pelo OpenAPI)
  modelo: number
  jaExistia: boolean | null  // só a emissão traz; é informação, não decide nada nosso
}

export interface EmissorFiscal {
  conferir(p: Contexto & { pedido: PedidoDeNota }): Promise<Conferencia>  // FIS-03
  // Emite. Devolve a nota tanto no 200 (autorizada) quanto no 202 (processando) da NotaBig:
  // a diferença fica na "situacao", não no status HTTP.
  emitir(p: Contexto & { pedido: PedidoDeNota }): Promise<NotaDoProvedor>
  // O cnpj é obrigatório aqui: evita o 409 "a ref existe em mais de um CNPJ".
  consultar(p: Contexto & { cnpj: string; ref: string }): Promise<NotaDoProvedor>
}
```

### 6.4. Caso de uso `emitir-nota.ts`

Passo a passo (refina o `09` §4.3):

1. `exigirNotabigConfigurada(opcoes)`.
2. `exigirModeloLiberado` e `exigirAmbienteLiberado` (FIS-03 §6.1). Falhou → 409, **sem registro e sem chamada**.
3. `registro.buscar({ cnpj: pedido.emitente.cnpj, ref: pedido.ref })`.
4. Se existe e `numero`, `serie`, `modelo` ou `ambiente` são diferentes → 409 `REF_JA_USADA_COM_OUTRO_NUMERO` (mensagem com os valores do registro), **sem chamar**.
5. Gravação **antes** da chamada (cada gravação é atômica e confirmada antes de ir à rede; não há transação aberta durante a chamada HTTP):
   - não existe → `criarEnviando(...)`; devolveu `null` (corrida perdida) → 409 `REF_EM_PROCESSAMENTO`, **sem chamar**; criou → `criadoAgora = true`;
   - existe → `situacaoAntesDeEnviar(atual)`; `'ENVIANDO'` → `atualizar(id, { situacao: 'ENVIANDO', idDaRequisicao })`; `null` → não grava; `criadoAgora = false`.
6. `emissor.emitir({ ...contexto, pedido })`.
7. Sucesso → `confirmarNota.aplicar(registro, { nota, idDaRequisicao })`; devolve `{ criadoAgora, nota, orientacao, registro }` (o controller responde 201 ou 200 pelo `criadoAgora`; `orientacao` só com `PROCESSANDO`; `registro` só com `anexarRegistro`, senão `null`).
8. `ErroDoProvedor` → `confirmarNota.aplicarErro(registro, erro)` e lança o `ErroDeNegocio` da tabela §4.3.

> **Duas chamadas simultâneas com a mesma `ref` e registro novo:** a unicidade `(cnpj_emitente, ref)` deixa só uma criar; a outra recebe `null` no passo 5 e responde 409 sem chamar a NotaBig. Com registro **já existente** em `ENVIANDO` (reenvio duplo), as duas chamam a NotaBig, que devolve 409 a uma delas (`REF_EM_PROCESSAMENTO`).

### 6.5. Caso de uso `confirmar-nota.ts`

O "coração da E2": a **única** porta de entrada do resultado da NotaBig no registro. Usado pela emissão e pela consulta (e, no futuro, pela tarefa `conferir-pendentes`).

| Entrada | Efeito no registro |
|---------|--------------------|
| `NotaDoProvedor` | Se `podeIrPara(atual, nota.situacao)`: grava `situacao`, `chave`, `protocolo`, `codigoSefaz`, `motivo`, `idDaRequisicao`. Senão: `aviso` no `Diario` e nada muda |
| `ErroDoProvedor` `RECUSADO_PELA_SEFAZ` com a nota em `extras.nota` | Como acima, com a situação da nota (`REJEITADA` ou `DENEGADA`) |
| `ErroDoProvedor` `RECUSADO_ANTES_DA_SEFAZ`, `CREDENCIAL_RECUSADA`, `NAO_ENCONTRADO`, `LIMITE_EXCEDIDO` | Se `podeIrPara(atual, 'RECUSADA')`: `situacao: 'RECUSADA'`, `motivo` = o texto da NotaBig (recusa da conferência) ou o nosso código (`NOTABIG_CREDENCIAL_RECUSADA`, `NOTABIG_LIMITE_DE_PEDIDOS`...) |
| `ErroDoProvedor` `INCERTO`, `EM_ANDAMENTO` | **Nada muda** (só o `idDaRequisicao` da última chamada); `INCERTO` com o registro em `ENVIANDO` gera `erro` no `Diario` |
| Registro inexistente (consulta de nota emitida fora daqui) | Nada; devolve `null` |

A consulta repetida de uma nota já `AUTORIZADA` só muda `atualizadaEm` (o Prisma atualiza `@updatedAt` a cada gravação). Decisão D-5: o `confirmar-nota` grava mesmo sem mudança, para o `atualizadaEm` dizer "conferido pela última vez em", como o critério 4 da F4 do `09` §5.2 prevê.

### 6.6. Caso de uso `consultar-nota.ts`

1. `exigirNotabigConfigurada(opcoes)`.
2. `emissor.consultar({ ...contexto, cnpj, ref })`.
3. 404 (`NAO_ENCONTRADO`) → 404 `NOTA_NAO_ENCONTRADA`; registro local **não** muda (decisão D-4: um 404 também pode ser chave errada, e marcar `RECUSADA` uma nota que talvez exista seria pior).
4. Outros erros → tabela comum (`permissao: 'nfe:consultar'`); registro não muda.
5. Sucesso → `registro.buscar(...)`; existe → `confirmarNota.aplicar(...)`; não existe → **não cria**.
6. Devolve `{ nota, orientacao, registro }` (`registro` só com `anexarRegistro` e quando existe; senão `null`).

### 6.7. Adaptador e mappers

- `EmissorNotabig.emitir`: `POST /nfe` com o pedido inteiro; 200 e 202 → `NotaDoProvedor` lida e traduzida pelo `mapper-resposta`; outro 2xx → `INCERTO`. `rotaParaOLog: '/nfe'`; `extrasDoLog: { cnpj, ref, numero, serie, situacao }`. **Sem retentativa** (`09` §1.3).
- `EmissorNotabig.consultar`: `GET /nfe/{encodeURIComponent(ref)}?cnpj={cnpj}`; `rotaParaOLog: '/nfe/{ref}'`; 404 com `possivelChaveDeTeste: true` no log.
- `mapper-resposta.ts`, leitura e tradução da nota:

```ts
// Nomes e situações DA NOTABIG (minúsculas); a saída usa os nossos (camelCase, MAIÚSCULAS).
const SITUACOES = { processando: 'PROCESSANDO', autorizada: 'AUTORIZADA', rejeitada: 'REJEITADA',
                    denegada: 'DENEGADA', cancelada: 'CANCELADA' } as const

const respostaDaNota = z.looseObject({
  ref: z.string(),
  situacao: z.enum(['processando', 'autorizada', 'rejeitada', 'denegada', 'cancelada']),
  codigo_sefaz: z.string().nullable().optional(),
  motivo: z.string().nullable().optional(),
  chave: z.string().nullable().optional(),
  serie: z.number().int(),
  numero: z.number().int(),
  protocolo: z.string().nullable().optional(),
  modelo: z.number().int(),
  ja_existia: z.boolean().optional(),
})

export function lerNota(status: number, corpo: unknown, id: string): NotaDoProvedor {
  const lido = respostaDaNota.safeParse(corpo)
  if (!lido.success) throw new ErroDoProvedor('INCERTO', 'resposta fora do formato', status, [], {}, id)
  const n = lido.data
  // Ausente vira null (api-contract §4); situação traduzida para MAIÚSCULAS.
  return {
    ref: n.ref, situacao: SITUACOES[n.situacao], codigoSefaz: n.codigo_sefaz ?? null, motivo: n.motivo ?? null,
    chave: n.chave ?? null, serie: n.serie, numero: n.numero, protocolo: n.protocolo ?? null, modelo: n.modelo,
    jaExistia: n.ja_existia ?? null,
  }
}
```

- `mapper-erros.ts`, acréscimos do 422:

| Corpo do 422 | Desfecho | `extras` | Observação |
|--------------|----------|----------|------------|
| `camada: "sefaz"` | `RECUSADO_PELA_SEFAZ` | `{ camada: 'sefaz', nota: lerNota(corpo) }` | O `situacao` da nota decide `REJEITADA` ou `DENEGADA`; `codigoSefaz` e `motivo` entram na mensagem |
| sem `camada`, `message` com "número" e "usad" | `RECUSADO_ANTES_DA_SEFAZ` | `{ camada: null, motivoLocal: 'NUMERO_JA_USADO' }` | Classificação **por texto** (N1). Comparação sem acento e sem maiúsculas |
| sem `camada`, `message` com "certificado" | idem | `{ camada: null, motivoLocal: 'EMITENTE_SEM_CERTIFICADO' }` | idem |
| sem `camada`, `message` com "produção" ou "producao" | idem | `{ camada: null, motivoLocal: 'AMBIENTE_NAO_LIBERADO' }` | idem |
| outro 422 | como na FIS-03 (`conta`, `regras` ou sem camada) | | |

> **Os textos exatos não estão no repositório (DV-26).** O `09` diz que a classificação é "por status e por texto", mas não transcreve as frases. Os fragmentos acima são **premissa**: conferir nos exemplos do OpenAPI na implementação e ajustar **só** a tabela de fragmentos do `mapper-erros.ts`. Texto desconhecido cai em `NOTA_RECUSADA_NA_CONFERENCIA` com a mensagem da NotaBig: nada se perde, só o código fica menos específico.

### 6.8. Repositório Prisma (`infra/prisma/registro-de-notas-prisma.ts`)

- Usa o cliente da `plataforma/banco/prisma.ts` (FIS-01 §6.10.3). Só toca a tabela `fiscal.nota`.
- `criarEnviando`: `create`; erro do Prisma `P2002` (unicidade) na constraint `nota_cnpj_ref_unica` → devolve `null`. Qualquer outro erro sobe.
- `atualizar`: `update` por `id`; corta `motivo` em 500 caracteres.
- O enum do Prisma e o `SituacaoDoRegistro` têm os mesmos nomes (maiúsculas): sem conversão.

### 6.9. HTTP (`http/nfe.controller.ts`)

```ts
@Post()
@RotaDoAdmin()
@RespostaV2(respostaDaNota, 'NotaEmitida', 201)        // registro criado nesta chamada
@RespostaV2(respostaDaNota, 'NotaJaRegistrada', 200)   // registro já existia (repetição ou reenvio)
async emitir(@Req() req: Request, @Body() corpo: PedidoDeEmissaoDto, @Res({ passthrough: true }) res: Response) {
  const resultado = await this.emitirNota.executar({
    idDaRequisicao: idParaANotabig(req.requisicaoId), // UUID que vai no X-Request-Id e fica no registro
    quem: req.admin?.userId ?? null,
    pedido: corpo,
  })
  // "passthrough" deixa a plataforma continuar cuidando do envelope { data }; só trocamos o status.
  // Mesmo padrão do envio do backup: 201 quando criou, 200 quando já existia.
  res.status(resultado.criadoAgora ? 201 : 200)
  return { ...resultado.nota, orientacao: resultado.orientacao, registro: resultado.registro }
}

@Get(':ref')
@RotaDoAdmin()
@RespostaV2(respostaDaNota, 'NotaConsultada')
async consultar(@Req() req: Request, @Param() parametros: ParametroDaRefDto, @Query() consulta: ConsultaPorCnpjDto) {
  const resultado = await this.consultarNota.executar({ idDaRequisicao: idParaANotabig(req.requisicaoId), quem: req.admin?.userId ?? null, ref: parametros.ref, cnpj: consulta.cnpj })
  return { ...resultado.nota, orientacao: resultado.orientacao, registro: resultado.registro }
}
```

Esquema de saída (fechado, nomes nossos):

```ts
const situacao = z.enum(['ENVIANDO', 'PROCESSANDO', 'AUTORIZADA', 'REJEITADA', 'DENEGADA', 'CANCELADA', 'RECUSADA'])

const registroDaNota = z.object({
  id: z.string(), cnpjEmitente: z.string(), modelo: z.number().int(), ambiente: z.number().int(),
  ref: z.string(), serie: z.number().int(), numero: z.number().int(), situacao,
  chave: z.string().nullable(), protocolo: z.string().nullable(), codigoSefaz: z.string().nullable(),
  motivo: z.string().nullable(), idDaRequisicao: z.string().nullable(),
  criadaEm: z.string(), atualizadaEm: z.string(),   // ISO 8601
})

export const respostaDaNota = z.object({
  ref: z.string(),
  situacao: situacao.exclude(['ENVIANDO', 'RECUSADA']), // só as que a NotaBig devolve
  codigoSefaz: z.string().nullable(), motivo: z.string().nullable(), chave: z.string().nullable(),
  serie: z.number().int(), numero: z.number().int(), protocolo: z.string().nullable(), modelo: z.number().int(),
  jaExistia: z.boolean().nullable(),       // null na consulta
  orientacao: z.string().nullable(),       // só com PROCESSANDO
  registro: registroDaNota.nullable(),     // só com FISCAL_ANEXAR_REGISTRO=true
})
```

### 6.10. Logs

- Linha da chamada (FIS-01 §6.11): `rota`, `status`, `desfecho`, `requisicaoId`, `idNaNotabig`, `quem`, `cnpj` mascarado, `ref`, `numero`, `serie`, `situacao`.
- Pelo `Diario` (porta nova, D-11), escrito pelos casos de uso: `aviso` em transição recusada (§6.1); `erro` em `INCERTO` com o registro em `ENVIANDO` (é o caso que alguém precisa conferir), com `ref`, CNPJ mascarado e `idDaRequisicao`. Os `warn` de 401/403/404/429 já saem na linha da chamada (FIS-01 §6.11).
- **Nunca:** o corpo da nota, itens, destinatário, `xml`, token, chave de teste, CNPJ inteiro.

## 7. Decisões desta spec

| # | Decisão | Motivo | Alternativa descartada |
|---|---------|--------|------------------------|
| D-1 | **Sem** a unicidade de número no banco nesta fase (aceita em 2026-12-12) | Número de nota `RECUSADA` continua livre na NotaBig (DV-11). Revisar junto da U2 | Unicidade total (falso conflito) ou parcial (SQL à mão) |
| D-2 | Reemissão não rebaixa `PROCESSANDO`/`AUTORIZADA`/`DENEGADA`/`CANCELADA`; tabela de transições sem regressão | Lacuna do `09` (DV-13) | Gravar `ENVIANDO` sempre |
| D-3 | Corrida no `criarEnviando` → 409 `REF_EM_PROCESSAMENTO` local, sem chamar | Critério 10 do `09` §4.7 com resposta determinística | Deixar as duas chamarem a NotaBig |
| D-4 | 404 na consulta não altera o registro | 404 pode ser chave de teste errada (DV-22) | Marcar `RECUSADA` |
| D-5 | `confirmar-nota` grava mesmo sem mudança (atualiza `atualizadaEm`) | Critério 4 da F4 do `09` | Não gravar (o `atualizadaEm` deixaria de dizer quando conferimos) |
| D-6 | Campo `orientacao` (texto com `PROCESSANDO`, `null` nas outras situações) | O `09` pede "orientação" sem nome; a `api-contract` pede o campo presente como `null` | Mensagem só no log |
| D-7 | **201** quando o registro é criado nesta chamada, **200** quando já existia; "processando" pela `situacao` | `api-contract` §3 (criar → 201), no padrão do envio do backup (pedido do usuário, FIS-01 D-11) | Repassar 200/202 da NotaBig (como no `09`) |
| D-8 | Compara também `ambiente` no 409 `REF_JA_USADA_COM_OUTRO_NUMERO` | A mesma `ref` em outro ambiente é outra nota; o `09` lista `numero`, `serie` e `modelo` | Ignorar o ambiente |
| D-9 | Fragmentos de texto para os 422 sem `camada` (§6.7) | Sem código estável (N1); premissa a conferir (DV-26) | Sempre `NOTA_RECUSADA_NA_CONFERENCIA` |
| D-10 | Tamanhos máximos e corte do `motivo` em 500 caracteres | Coluna sem limite aceitaria texto enorme da Sefaz | `TEXT` sem limite |
| D-11 | Porta `Diario` (+ `infra/diario-pino.ts`) para os avisos dos casos de uso (aceita em 2026-12-12) | A camada `aplicacao` não pode importar o logger (regra de fronteira); sem o diário, a transição recusada e o `ENVIANDO` incerto ficam invisíveis. Mesmo padrão do backup | Logar só no controller (perde o contexto do registro) |
| D-12 | Situações em **maiúsculas** no domínio, no banco e na resposta | Padrão dos enums do projeto (`StatusLicenca`, `TipoDeBackup`); a tradução da NotaBig fica no `mapper-resposta.ts` | Minúsculas como a NotaBig |
| D-13 | Status por tipo de erro (§4.3): conflito de estado em 409, dados recusados em 422; `EMITENTE_SEM_CERTIFICADO` como código próprio da emissão | `api-contract` §5; resolve a DV-25 (o mesmo código com dois status) | Tudo em 422 (como no `09`) |

## 8. Ajustes em outras specs

- **[FIS-03](./SPEC-03-CONFERENCIA-FISCAL.md)** — nenhuma mudança de comportamento: o `nfe.controller.ts` e o `emissor-fiscal.ts` criados lá ganham métodos aqui.
- **Backup [SPEC-09](../../backup/SPEC-09-SCHEMA-PROPRIO-BACKUP.md)** — a primeira migração do `apps/api` passa a ser a desta spec; a da BKP-09 entra depois dela na mesma pasta (a nota de revisão da FIS-01 §8 já cobre).

## 9. Critérios de aceite

Reaproveitam e refinam os do `09` §4.7 (F3) e §5.2 (F4).

**Emissão (F3)**

- [x] 1. NotaBig 200 numa `ref` nova: nossa rota responde **201**, registro `AUTORIZADA` com chave e protocolo, resposta com os campos da §4.1 em `camelCase` e `orientacao: null`; com `FISCAL_ANEXAR_REGISTRO=true` o `registro` vem preenchido; com `false`, `registro: null`. _(verificado: `rotas-v2.test.ts` (1, com e sem `FISCAL_ANEXAR_REGISTRO`) e `emitir-nota.test.ts` (1))_
- [x] 2. NotaBig 202 numa `ref` nova: registro `PROCESSANDO` e resposta **201** com `situacao: "PROCESSANDO"`, `protocolo: null` e a `orientacao`. _(verificado: `rotas-v2.test.ts` (2) e `emitir-nota.test.ts` (2))_
- [x] 3. Repetir a mesma `ref` e o mesmo corpo: **200**, **sem segundo registro** (atualiza o mesmo); repetir sobre `AUTORIZADA` **não** a rebaixa, nem quando a repetição esgota o tempo. _(verificado: `rotas-v2.test.ts` (1 e 7/3) e `emitir-nota.test.ts` (3 e 10))_
- [x] 4. Mesma `ref` com outro `numero` (ou `serie`, `modelo`, `ambiente`): **409 `REF_JA_USADA_COM_OUTRO_NUMERO`**, sem chamar a NotaBig. _(verificado: `rotas-v2.test.ts` (4) e `emitir-nota.test.ts` (7))_
- [x] 5. Rejeição da Sefaz: registro `REJEITADA` com código e motivo, resposta **422 `NOTA_REJEITADA_PELA_SEFAZ`** com o código e o motivo na mensagem e `detalhes: null`; o reenvio com a mesma `ref` e o mesmo número volta a ser aceito (registro passa por `ENVIANDO` e termina `AUTORIZADA`; resposta 200). _(verificado: `rotas-v2.test.ts` (5/6) e `emitir-nota.test.ts` (3a e 9))_
  > _Revisão 3 (2026-12-13): para os códigos **539** e **206** a resposta é 409 `NUMERO_JA_USADO` / `NUMERO_INUTILIZADO` (o registro continua `REJEITADA`); verificado em `emitir-nota.test.ts` (3d), `erros.test.ts` e `rotas-v2.test.ts` (5b)._
- [x] 6. Denegação: registro `DENEGADA`, **409 `NOTA_DENEGADA_PELA_SEFAZ`**; nenhuma resposta posterior tira a nota de `DENEGADA`. _(verificado: `rotas-v2.test.ts` (5/6), `emitir-nota.test.ts` (3a) e `nota.test.ts` (DENEGADA só vai para DENEGADA))_
- [x] 7. Tempo esgotado: registro **continua `ENVIANDO`**, resposta 503 `NOTABIG_SEM_RESPOSTA` com a orientação; o reenvio seguinte atualiza o **mesmo** registro. _(verificado: `rotas-v2.test.ts` (7/3) e `emitir-nota.test.ts` (6))_
- [x] 8. `ambiente: 1` (padrão) ou `modelo: 65`: **409** sem chamar a NotaBig e **sem criar registro**. _(verificado: `rotas-v2.test.ts` (8) e `emitir-nota.test.ts` (8))_
- [x] 9. Os desfechos 401, 403, 429 e 409 da NotaBig geram os `codigo`, os status e a situação do registro da tabela §4.3, com `detalhes: null`; 401/429 numa nota `PROCESSANDO` não a mudam. _(verificado: `rotas-v2.test.ts` (9/12), `emitir-nota.test.ts` (4 e 5) e `confirmar-nota.test.ts`)_
- [x] 10. Nenhum log contém o token, a chave de teste, o corpo da nota, dados do destinatário ou o CNPJ inteiro. _(verificado: `rotas-v2.test.ts` (10) e `emissor-notabig.test.ts` (7): varredura do log)_
- [x] 11. Duas chamadas simultâneas com a mesma `ref` nova resultam em **um** registro; uma responde 201 e a outra 409 `REF_EM_PROCESSAMENTO` sem chamada à NotaBig (teste de integração com o banco descartável). _(verificado: `registro-de-notas-prisma.integracao.test.ts` (11), com o PostgreSQL local e descartável)_
- [x] 12. 422 de conta, regras e sem camada geram registro `RECUSADA` e os três códigos da FIS-03 com a lista em `detalhes`; "número já usado", "sem certificado" e "produção não liberada" geram registro `RECUSADA` e **409** `NUMERO_JA_USADO`, `EMITENTE_SEM_CERTIFICADO` e `AMBIENTE_NAO_LIBERADO` (com os fragmentos de texto da premissa). _(verificado: `emitir-nota.test.ts` (3b e 3c), `mapper-erros.test.ts` (5) e `rotas-v2.test.ts` (9/12))_

**Consulta (F4)**

- [x] 13. `PROCESSANDO` que virou `AUTORIZADA` na NotaBig: a consulta atualiza o registro e responde 200 com `jaExistia: null`. _(verificado: `consultar-nota.test.ts` (1) e `rotas-v2.test.ts` (13))_
- [x] 14. Consulta sem `cnpj` (ou com CNPJ inválido): **422**, sem chamar. _(verificado: `rotas-v2.test.ts` (3/14))_
- [x] 15. `ref` inexistente: **404 `NOTA_NAO_ENCONTRADA`** com `detalhes: null`, e o registro local (se houver) não muda. _(verificado: `consultar-nota.test.ts` (3) e `rotas-v2.test.ts` (15))_
- [x] 16. Consultar duas vezes a mesma nota autorizada não altera nada além de `atualizadaEm`. _(verificado: `consultar-nota.test.ts` (4) e `confirmar-nota.test.ts` (D-5))_
- [x] 17. Nota emitida fora desta plataforma: 200 com a nota e `registro: null` (mesmo com `FISCAL_ANEXAR_REGISTRO=true`); nenhum registro criado. _(verificado: `consultar-nota.test.ts` (2) e `rotas-v2.test.ts` (17))_

**Dados e gerais**

- [x] 18. A migração aplica num banco descartável, cria só o schema `fiscal` (com a tabela, o enum em maiúsculas e o índice único) e não toca o `public`; `prisma migrate status` em dia. _(verificado: migração aplicada num banco descartável (`migrate deploy` + `migrate status` "up to date"); `registro-de-notas-prisma.integracao.test.ts` (6/18) e `prisma.integracao.test.ts`)_
- [x] 19. `registro-de-notas-prisma.integracao.test.ts` verde contra o banco descartável. _(verificado: os 7 testes de integração do registro verdes)_
- [x] 20. `openapi.json` com as rotas (201 e 200 documentados no `POST`); nenhum campo em `snake_case` nas respostas; `typecheck`, `fronteiras` e testes verdes. _(verificado: `openapi.json` com `POST /v2/fiscal/nfe` (200 e 201) e `GET /v2/fiscal/nfe/{ref}`; nenhum nome da NotaBig nas respostas; `typecheck`, `fronteiras`, `openapi:conferir` e os 612 testes verdes; a API compilada subiu num banco descartável e respondeu 503 `NOTABIG_NAO_CONFIGURADA`)_
- [ ] 21. **Teste real em homologação** (com o usuário; `ambiente: 2`; ref com o prefixo de teste; número que o usuário indicar): emitir → 201 com `AUTORIZADA` ou `PROCESSANDO`; consultar até `AUTORIZADA`; repetir a emissão → 200, `jaExistia: true` e o mesmo registro. Marcado para a skill `verify`. **Nunca** `ambiente: 1`. _(**não verificado**: teste real é do usuário; depende do `.env`, da janela até 2026-12-19 e da confirmação de cada chamada)_

## 10. Casos de teste

Sem banco e sem rede, exceto a §10.6.

### 10.1. `testes/nota.test.ts`

1. `situacaoAntesDeEnviar`: `null` → `ENVIANDO`; `ENVIANDO`, `RECUSADA`, `REJEITADA` → `ENVIANDO`; `PROCESSANDO`, `AUTORIZADA`, `DENEGADA`, `CANCELADA` → `null`.
2. `podeIrPara`: as 49 combinações da tabela §6.1 (teste em tabela).

### 10.2. `testes/emitir-nota.test.ts` (portas em memória; todos os desfechos da §4.3)

1. Autorizada numa `ref` nova → `AUTORIZADA`, `criadoAgora: true`, `registro` com e sem `anexarRegistro` (`null`).
2. Processando → `PROCESSANDO`, `orientacao` com a ref e o CNPJ.
3. 422 `sefaz` rejeitada (422) e denegada (409); 422 `conta`, `regras` e sem camada (422 com lista); 422 número usado, sem certificado e produção (409).
4. 409 da NotaBig → `REF_EM_PROCESSAMENTO`, registro inalterado.
5. 401, 403, 404, 429 com registro novo → `RECUSADA` com o `motivo` = código; com registro `PROCESSANDO` → inalterado.
6. `INCERTO` → continua `ENVIANDO`, 503 com a orientação, `erro` no `Diario`.
7. Mesma `ref`, outro número/série/modelo/ambiente → 409 sem chamada.
8. Modelo 65, ambiente 1, NotaBig não configurada → zero gravações e zero chamadas.
9. Reenvio após `REJEITADA` → passa por `ENVIANDO` e termina `AUTORIZADA`, `criadoAgora: false`.
10. Repetição sobre `AUTORIZADA` com `INCERTO` → continua `AUTORIZADA`.
11. `criarEnviando` devolve `null` → 409 `REF_EM_PROCESSAMENTO`, zero chamadas.

### 10.3. `testes/confirmar-nota.test.ts`

1. Cada linha da tabela §6.5.
2. Transição recusada → registro igual e um `aviso` no `Diario` em memória.
3. `motivo` com 600 caracteres → o repositório em memória recebe o texto e o Prisma corta (coberto em §10.6).

### 10.4. `testes/consultar-nota.test.ts`

1. `PROCESSANDO` → `AUTORIZADA` atualiza o registro.
2. Sem registro local → devolve a nota e `registro: null`, nada criado.
3. 404 → `NOTA_NAO_ENCONTRADA`, `detalhes: null`; registro igual.
4. Duas consultas de nota `AUTORIZADA` → só `atualizadaEm` muda.
5. 401, 403 (`nfe:consultar`), 429, `INCERTO` → tabela comum; registro igual.

### 10.5. `testes/emissor-notabig.test.ts`, `mapper-erros.test.ts`, `mapper-resposta.test.ts` (acréscimos; servidor HTTP falso)

1. `emitir`: 200 e 202 devolvem a nota com `situacao` `AUTORIZADA` e `PROCESSANDO`; 201 (inesperado) → `INCERTO`.
2. `lerNota`: `codigo_sefaz` → `codigoSefaz`, `ja_existia` → `jaExistia`; campos ausentes → `null`; campo extra descartado.
3. `consultar`: caminho `/nfe/teste%2F0001?cnpj=11222333000181` para a ref `teste/0001`.
4. 422 `sefaz` com `situacao` rejeitada e denegada → `RECUSADO_PELA_SEFAZ` com `extras.nota` traduzida.
5. Fragmentos de texto (com e sem acento, maiúsculas) → `motivoLocal` certo; texto desconhecido → recusa da conferência.
6. Resposta 200 sem `situacao`, ou com situação desconhecida → `INCERTO` (resposta inesperada).
7. Uma chamada por emissão, inclusive no tempo esgotado (sem retentativa).

### 10.6. `testes/registro-de-notas-prisma.integracao.test.ts` (PostgreSQL descartável)

1. `criarEnviando` e `buscar` por (`cnpj`, `ref`).
2. Segunda criação da mesma (`cnpj`, `ref`) → `null`; mesma `ref` com outro CNPJ → cria.
3. Duas criações simultâneas (`Promise.all`) → uma devolve o registro, a outra `null`; uma linha na tabela.
4. `atualizar` muda os campos e o `atualizadaEm`; `motivo` de 600 caracteres → 500 gravados.
5. CNPJ `01234567000189` volta com o zero à esquerda.
6. A tabela está em `fiscal.nota` e nada foi criado no `public`.

### 10.7. `testes/rotas-v2.test.ts` (acréscimos)

1. `POST` com porta em memória: `ref` nova → 201; mesma `ref` de novo → 200; envelope `{ data }` com os campos em `camelCase`.
2. `POST` sem `ref` → 422 (obrigatória na emissão).
3. `GET` sem `cnpj` → 422; com → 200.
4. Sem token 401; não admin 403.
