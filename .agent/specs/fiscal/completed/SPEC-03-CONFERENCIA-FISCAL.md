# Fiscal 03 — Conferência da nota (`POST /v2/fiscal/nfe/conferir`)

| Campo        | Valor |
|--------------|-------|
| Status       | Concluída (2026-12-12) |
| Lugar        | Sistema novo (`apps/api/src/modulos/fiscal/`) |
| Fase         | 3 · Fiscal, construção antecipada ([ADR-001 do fiscal](../../../docs/fiscal/adr/ADR-001-CONSTRUIR-ANTES-DAS-FASES-1-E-2.md), aceita em 2026-12-12) |
| Dependências | [FIS-01](./SPEC-01-BASE-FISCAL.md) (configuração, cliente HTTP, erros, `chavesEmCamelCase`). **Não** depende da base Prisma |
| Bloqueia     | [FIS-04](./SPEC-04-EMISSAO-CONSULTA-FISCAL.md) (reaproveita o formato do pedido, as regras de modelo e ambiente, a tradução da recusa e a porta `EmissorFiscal`) |
| Referência   | Plano [`09`](../../../../docs/fiscal-v2/09-plano-primeira-entrega-notabig.md) §1.1 (F2), §1.4 (E1), §1.5 ("por que a conferência vem antes"), §4.1, §4.2, §4.4 e §5.1; [`10`](../../../../docs/fiscal-v2/10-pendencias-e-divergencias-notabig.md) §4 (N1, N8) e §5 (U1); regra [`api-contract`](../../../rules/api-contract.md) |

> **Revisão 1 (2026-12-12) — formato da `api-contract` (usuário):** a resposta usa `camelCase` (inclusive dentro de `itens` e `totais`); a recusa da conferência deixou de ser um objeto em `detalhes` e virou **três códigos** (um por camada: conta, regras, sem camada) com a **lista de campos** em `detalhes`; `MODELO_NAO_LIBERADO` e `AMBIENTE_NAO_LIBERADO` passaram de 422 para **409** (regra de negócio, `api-contract` §5). Ver [FIS-01](./SPEC-01-BASE-FISCAL.md) D-11.

> **Revisão 4 (2026-12-13) — campos reais no exemplo do corpo (ajuste A5):** o exemplo de corpo da §4.1 tinha `items` vazio (`"..."`), `razao_social` em maiúsculas e sem `cidade`, `indicador_ie` nem o regime MEI. Foi trocado por um exemplo **completo e fictício** de emitente MEI (CRT 4), com os campos reais do item (`ncm`, e **não** `codigo_ncm`; `numero_item`, `codigo_produto`, `descricao`, `cfop`, `unidade_comercial`, `quantidade_comercial`, `valor_unitario_comercial`, `icms_situacao_tributaria`, `pis_situacao_tributaria`, `cofins_situacao_tributaria`), sem `data_emissao`, com `cidade` no endereço, `indicador_ie` no destinatário, CNPJ/IE/número/CEP em texto e a `ref` com o prefixo `andre-`. **Só o exemplo mudou:** nenhuma regra, validação, fixture de teste ou resposta. Dados 100% fictícios (CNPJ `11222333000181`, "Empresa Teste Ltda"); nenhum dado do emitente real de homologação entra no repositório. **Não verificado:** os tipos de `cfop` (texto) e `valor_unitario_comercial` (número) vêm da lista do pedido, não do OpenAPI oficial (ele não está no repositório): conferir no teste real (critério 11). A `ref` com prefixo de pessoa contraria o `teste-0001` da DV-24, mas é o prefixo que a NotaBig exige em homologação.

> **Revisão 3 (2026-12-13) — `itens` como número ou lista (DV-37, ajuste A4):** o OpenAPI oficial da NotaBig diz que `Conferencia.itens` é um **inteiro** (a quantidade de itens), mas a implementação e os testes tratavam como **lista** (`z.array(z.unknown())`). Se a NotaBig mandasse o inteiro, a plataforma devolveria 503 `NOTABIG_RESPOSTA_INESPERADA` depois de uma conferência aprovada. Decisão: a leitura (`lerConferencia`, `infra/notabig/mapper-resposta.ts`) aceita **lista** (como antes, chaves em `camelCase`) **ou inteiro**; com inteiro, a resposta da plataforma traz `itens: []`, **sem mudar o contrato** (`itens` continua sendo lista). A quantidade que vinha no inteiro não é repassada (a lista vazia não a carrega); se for preciso, entra depois como campo novo e opcional. `itens` ausente continua virando `[]`; texto, `null` ou número quebrado continuam sendo resposta inesperada. `totais`, `chave`, `xml`, `confere` e `modelo` não mudaram. Testes: `mapper-resposta.test.ts` (`lerConferencia`) e `rotas-v2.test.ts` (1b).

> **Revisão 2 (2026-12-12) — ajustes da implementação (nenhum muda o escopo):**
> - **OpenAPI da NotaBig não consultado:** ele não está no repositório e esta sessão não fala com a NotaBig. As premissas DV-14 (`numero`/`serie` inteiros), DV-20 (prefixo de `ref`), DV-32 (200 com `confere: false` repassado) e DV-34 (formato de `divergencias`/`problemas`) continuam premissas, a conferir no teste real (critério 11).
> - **Mensagens que a §6.5 não fixou** (escritas no mesmo estilo): "O CNPJ deve ter 14 dígitos.", "O CPF deve ser enviado entre aspas.", "A razão social deve ser um texto.", "A natureza da operação deve ser um texto.", "O número da nota deve ser um inteiro positivo.", "A série da nota deve ser um inteiro positivo.", "O endereço deve ser um objeto.", "O emitente deve ser um objeto.", "O destinatário deve ser um objeto.", "Os itens devem ser uma lista.", "As formas de pagamento devem ser uma lista.". Campo ausente ou `null` sempre recebe "Campo obrigatório.". O schema é uma função, `esquemaDoPedidoDeNota(refObrigatoria)`, para a FIS-04 reaproveitar com a `ref` obrigatória.
> - **"`error` no log" (§6.3 passo 5) para `RECUSADO_PELA_SEFAZ`/`EM_ANDAMENTO` na conferência:** não há linha extra. O caso de uso não tem logger (a porta `Diario` é da FIS-04); a linha da chamada, escrita pelo cliente HTTP, já registra o status (422 ou 409) e o desfecho `RECUSADO`. A resposta é 503 `NOTABIG_RESPOSTA_INESPERADA`, como pedido.
> - **422 com `camada: "sefaz"`** já é classificado aqui como `RECUSADO_PELA_SEFAZ` (`extras: { camada: 'sefaz' }`); a FIS-04 acrescenta a `nota`.
> - **`respostaInesperadaDaNotabig()`** saiu de dentro do `traduzirErroDoProvedor` (FIS-01) para `dominio/erros.ts`, para os dois usarem a mesma mensagem.
> - **Caso 10.5.5 (campos extras):** conferido na NotaBig falsa (ponta a ponta: o corpo que chega lá é igual ao enviado), em vez de na porta em memória.
> - **Critério 9 (não admin 403):** DV-35 resolvida em 2026-12-13 (FIS-01 Revisão 4): o guard confere o papel `ADMIN` e o 403 `SEM_PERMISSAO` está verificado (a nota anterior, de "não verificado", deixou de valer).
> - **Fora da lista:** nenhum arquivo além dos da §3 (os de apoio de teste da FIS-01 foram reaproveitados).

> **Revisão 5 (2026-12-14) — `numero` na emissão ([FIS-07](./SPEC-07-NUMERACAO-E-INTEGRIDADE-FISCAL.md)):** `esquemaDoPedidoDeNota` ganhou o parâmetro `numeroObrigatorio` (`true` na conferência, `false` na emissão). A **conferência não muda**: continua exigindo `numero` (ela não grava nem aloca, DV-54).

## 1. Objetivo

Conferir uma NF-e na NotaBig **sem emitir**: a NotaBig refaz a conta centavo a centavo (camada **conta**) e monta o XML e confere as regras da Sefaz que dá para checar antes (camada **regras**). Não grava nada, não reserva número e não fala com a Sefaz. É o jeito mais seguro de testar o corpo da nota e a conexão antes da emissão (`09` §1.5).

Esta spec também define as peças que a emissão (FIS-04) reaproveita: o **formato do pedido de nota**, as regras de **modelo** e **ambiente** liberados, a regra da **`ref`**, a **tradução da recusa** e a porta **`EmissorFiscal`** (com o método `conferir`).

## 2. Escopo

**Dentro do escopo**

- Rota `POST /v2/fiscal/nfe/conferir`, só admin.
- Schema Zod do pedido de nota (`PedidoDeNota`), com os campos obrigatórios do OpenAPI e as regras "texto, não número".
- `dominio/tipo-documento.ts`, `dominio/ambiente.ts`, `dominio/referencia.ts`.
- Porta `EmissorFiscal` só com `conferir`; adaptador `EmissorNotabig.conferir`; versão em memória.
- Classificação e tradução do 422 da conferência (camada `conta` ou `regras`) no `mapper-erros.ts`.

**Fora do escopo**

| Item | Onde |
|------|------|
| Gravar registro | Não existe na conferência (`09` §5.1: "a plataforma também não grava registro") |
| Chamar a conferência dentro da emissão | Descartado no `09` §4.2: a NotaBig já confere no `POST /nfe` e o pedido extra gastaria o limite de 30/min por CNPJ |
| NFC-e (`modelo: 65`) | Fase 2 do fiscal (E1: o núcleo já recebe `modelo`; aqui ele é recusado) |
| Refazer a conta ou validar o XML localmente | A fiscalização pesada é da NotaBig (`09` §4.2) |
| Traduzir o corpo de **entrada** da nota para `camelCase` | Fora: a entrada segue o formato da NotaBig (§6.5); a `api-contract` §4 trata da resposta |

## 3. Arquivos afetados

| Arquivo | Ação | O quê |
|---------|------|-------|
| `modulos/fiscal/dominio/tipo-documento.ts` | criar | NFE (55) e NFCE (65); "liberado nesta fase" = só 55 (§6.1) |
| `modulos/fiscal/dominio/ambiente.ts` | criar | 1 produção, 2 homologação; confere contra os liberados (§6.1) |
| `modulos/fiscal/dominio/referencia.ts` | criar | Regra da `ref` (§6.1) |
| `modulos/fiscal/dominio/erros.ts` | alterar | `modeloNaoLiberado`, `ambienteNaoLiberado`, `notaRecusadaNaConferencia` (§4.2, §6.3) |
| `modulos/fiscal/aplicacao/portas/emissor-fiscal.ts` | criar | `PedidoDeNota`, `Conferencia`, `EmissorFiscal.conferir` (§6.2) |
| `modulos/fiscal/aplicacao/conferir-nota.ts` | criar | Caso de uso (§6.3) |
| `modulos/fiscal/infra/notabig/emissor-notabig.ts` | criar | `conferir` (§6.4) |
| `modulos/fiscal/infra/notabig/mapper-erros.ts` | alterar | 422 com `camada` `conta` ou `regras` → `camposRecusados` (§6.4) |
| `modulos/fiscal/infra/notabig/mapper-resposta.ts` | alterar | Leitura e tradução da `Conferencia` (§6.4) |
| `modulos/fiscal/http/nfe.controller.ts` | criar | Só a rota de conferir (a FIS-04 acrescenta emitir e consultar) |
| `modulos/fiscal/http/esquemas.ts` | alterar | `pedidoDeNota` (§6.5) e saída da conferência |
| `modulos/fiscal/fiscal.module.ts` | alterar | Porta, caso de uso, controller |
| `modulos/fiscal/testes/referencia.test.ts`, `tipo-documento.test.ts`, `ambiente.test.ts`, `conferir-nota.test.ts`, `emissor-notabig.test.ts`, `em-memoria/emissor-em-memoria.ts` | criar | §10 |
| `modulos/fiscal/testes/mapper-erros.test.ts`, `mapper-resposta.test.ts`, `rotas-v2.test.ts` | alterar | §10 |
| `apps/api/openapi.json` | alterar | Regerado no mesmo commit |

`tipo-documento.test.ts` e `ambiente.test.ts` não estão na lista de testes do `09` §2: são arquivos de apoio do próprio módulo (`AGENT.md` §7).

## 4. Contrato da API

### 4.1. `POST /v2/fiscal/nfe/conferir`

| Item | Valor |
|------|-------|
| Quem chama | Painel administrativo (ou teste) · `@RotaDoAdmin()` (U1) |
| NotaBig | `POST /nfe/conferir` (permissão `nfe:emitir`) |
| Corpo | O pedido de nota no **formato da NotaBig** (§6.5), **repassado** como veio; aqui a `ref` é **opcional** |
| Sucesso | **200** (ação que não cria nada, `api-contract` §3) |
| Efeitos | Nenhum: não grava, não reserva número, não vai à Sefaz. Pode repetir à vontade (respeitando 60 pedidos/min em teste) |

Exemplo de corpo (**fictício**, de um emitente **MEI** — CRT 4 —; campos extras passam):

```json
{
  "ref": "andre-0001",
  "ambiente": 2,
  "modelo": 55,
  "numero": 1,
  "serie": 1,
  "natureza_operacao": "Venda de mercadoria",
  "consumidor_final": 1,
  "presenca_comprador": 1,
  "modalidade_frete": 9,
  "emitente": {
    "cnpj": "11222333000181",
    "razao_social": "Empresa Teste Ltda",
    "inscricao_estadual": "0012345678",
    "codigo_regime_tributario": 4,
    "endereco": { "logradouro": "Rua Exemplo", "numero": "100", "bairro": "Centro", "cidade": "São Paulo", "codigo_municipio": "3550308", "uf": "SP", "cep": "01001000" }
  },
  "destinatario": { "cnpj": "99888777000166", "nome": "Cliente Exemplo Ltda", "indicador_ie": 9 },
  "items": [
    {
      "numero_item": 1,
      "codigo_produto": "P001",
      "descricao": "Produto de exemplo",
      "ncm": "49019900",
      "cfop": "5102",
      "unidade_comercial": "UN",
      "quantidade_comercial": 1,
      "valor_unitario_comercial": 10,
      "icms_origem": 0,
      "icms_situacao_tributaria": "102",
      "pis_situacao_tributaria": "49",
      "pis_base_calculo": 0,
      "pis_aliquota_porcentual": 0,
      "pis_valor": 0,
      "cofins_situacao_tributaria": "49",
      "cofins_base_calculo": 0,
      "cofins_aliquota_porcentual": 0,
      "cofins_valor": 0
    }
  ],
  "formas_pagamento": [ { "...": "..." } ]
}
```

Regras do exemplo (do OpenAPI oficial da NotaBig; ver a Revisão 4):

- **Item (`items[]`)** — obrigatórios: `numero_item`, `codigo_produto`, `descricao`, `ncm` (**não** `codigo_ncm`), `cfop`, `unidade_comercial`, `quantidade_comercial`, `valor_unitario_comercial`, `icms_situacao_tributaria`, `pis_situacao_tributaria` e `cofins_situacao_tributaria`.
- **Emitente MEI (CRT 4):** `icms_origem: 0`; `icms_situacao_tributaria: "102"` (CSOSN, o código do Simples Nacional); PIS e COFINS com CST `"49"` e `*_base_calculo`, `*_aliquota_porcentual` e `*_valor` iguais a `0`; **sem** campos `ibs_cbs_*`.
- **`data_emissao` não é enviada:** quem põe a data é a NotaBig.
- O endereço usa `cidade` (**não** `municipio`); o `destinatario` usa `indicador_ie`.
- **Sempre texto (entre aspas):** CNPJ, inscrição estadual, número do endereço e CEP.
- A `ref` de teste leva o prefixo `andre-` (o prefixo que a NotaBig exige em homologação, P20).

> **Por que a entrada continua com os nomes da NotaBig:** o corpo da NF-e tem dezenas de campos, com a lista completa ainda pedida à NotaBig (N8). Traduzir a entrada exigiria um mapper de todos eles (o `mapper-nfe.ts`, que o `10` §2 tirou desta fase). A `api-contract` §4 trata do corpo de **resposta**; a entrada segue o formato que a NotaBig documenta.

Saída (formato da `api-contract` §4):

```json
{
  "data": {
    "confere": true,
    "modelo": 55,
    "chave": "<44 dígitos>",
    "xml": "<NFe>...sem assinatura...</NFe>",
    "itens": [ { "numeroItem": 1, "valorTotal": "10.00", "...": "..." } ],
    "totais": { "valorProdutos": "10.00", "valorNota": "10.00", "...": "..." }
  }
}
```

| Campo nosso | Campo da NotaBig | Observação |
|-------------|------------------|------------|
| `confere` | `confere` | |
| `modelo` | `modelo` | |
| `chave` | `chave` | Muda a cada chamada (`09` §5.1) |
| `xml` | `xml` | Nota **sem assinatura**; vai na resposta ao admin, **nunca** no log |
| `itens` | `itens` | Estrutura da NotaBig com as chaves convertidas para `camelCase` por `chavesEmCamelCase` (FIS-01 §6.6); os valores não mudam. Se a NotaBig mandar um **número** (quantidade de itens), vira `[]` (Revisão 3, DV-37) |
| `totais` | `totais` | Idem |

Os nomes internos de `itens` e `totais` não estão fechados (o OpenAPI não está no repositório e a N8 pede a lista completa): a conversão mecânica garante o `camelCase` sem precisar conhecer cada campo.

### 4.2. Erros (acrescentam à [tabela comum da FIS-01 §4.2](./SPEC-01-BASE-FISCAL.md#42-tradução-comum-dos-erros-da-notabig-vale-para-todas-as-rotas-do-módulo))

| Situação | Status | `codigo` | `mensagem` | `detalhes` |
|----------|:------:|----------|------------|------------|
| Campo obrigatório faltando, tipo errado, CNPJ/IE/CEP/número do endereço como número, `ref` fora de 1 a 60 caracteres (**sem chamar a NotaBig**) | 422 | `ENTRADA_INVALIDA` | "Alguns campos estão inválidos." | Lista com **todos** os campos de uma vez: `[{ "campo": "emitente.cnpj", "mensagem": "O CNPJ deve ser enviado entre aspas." }, ...]` |
| `modelo` = 65 (**sem chamar**) | 409 | `MODELO_NAO_LIBERADO` | "Esta plataforma só emite NF-e (modelo 55) por enquanto." | `null` |
| `ambiente` fora de `FISCAL_AMBIENTES_LIBERADOS` (**sem chamar**) | 409 | `AMBIENTE_NAO_LIBERADO` | "Esta plataforma só emite em homologação (ambiente 2) por enquanto." (com `1,2` liberado, esta linha não acontece) | `null` |
| NotaBig `422` com `camada: "conta"` | 422 | `NOTA_RECUSADA_NA_CONTA` | "A conta da nota não confere com a da NotaBig." | Lista de campos (§4.3) |
| NotaBig `422` com `camada: "regras"` | 422 | `NOTA_RECUSADA_NAS_REGRAS` | "A nota não passou nas regras da Sefaz conferidas pela NotaBig." | Lista de campos (§4.3) |
| NotaBig `422` sem `camada` (só `message` e `errors`) | 422 | `NOTA_RECUSADA_NA_CONFERENCIA` | "A NotaBig recusou a nota: <message da NotaBig>" | Lista de campos (§4.3), ou `null` se a NotaBig não apontar nenhum |
| NotaBig `404` | 503 | `NOTABIG_CONFIGURACAO_INVALIDA` | tabela comum (`POST` não procura recurso) | `null` |
| NotaBig `403` | 503 | `NOTABIG_SEM_PERMISSAO` | "O token da plataforma não tem a permissão nfe:emitir na NotaBig. Avise o suporte técnico." | `null` |
| 401, 429, tempo esgotado, resposta inesperada | tabela comum | | | `null` |

Os três códigos de recusa substituem o `detalhes.camada` do `09` §5.1: quem chama decide pelo **código** (`api-contract` §9), e a lista mostra **onde** mexer.

### 4.3. Como a lista de `detalhes` da recusa é montada

O `mapper-erros.ts` junta, nesta ordem, num único `[{ campo, mensagem }]`:

| Origem no corpo da NotaBig | Item gerado |
|----------------------------|-------------|
| `errors: { "<caminho>": ["<texto>", ...] }` | Um item por texto: `{ campo: "<caminho>", mensagem: "<texto>" }` |
| Cada item de `divergencias` (camada `conta`) | `{ campo, mensagem }` pela regra abaixo |
| Cada item de `problemas` (camada `regras`) | `{ campo, mensagem }` pela regra abaixo |

Regra para um item de `divergencias` ou `problemas` (o formato interno deles **não está no `09`**: premissa DV-34, conferir no OpenAPI e ajustar só esta regra):

- `campo` = o primeiro texto encontrado em `campo`, `caminho` ou `path`; sem nenhum → `"nota"`;
- `mensagem` = o primeiro texto encontrado em `mensagem`, `message`, `descricao` ou `motivo`; se o item trouxer `esperado` e `informado` (ou `calculado` e `informado`), acrescenta " (esperado: X; informado: Y)"; sem nenhum texto → "Divergência na conta da nota." (`conta`) ou "Problema nas regras da Sefaz." (`regras`).

Exemplo:

```json
{
  "erro": {
    "codigo": "NOTA_RECUSADA_NA_CONTA",
    "mensagem": "A conta da nota não confere com a da NotaBig.",
    "detalhes": [
      { "campo": "items.0.valor_total", "mensagem": "Valor total do item diverge (esperado: 10.00; informado: 9.99)" },
      { "campo": "items.0.ncm", "mensagem": "<texto da NotaBig>" }
    ]
  }
}
```

- O `campo` fica com o caminho **da entrada** (formato da NotaBig, ex.: `items.0.ncm`), porque é o caminho que o admin enviou e precisa corrigir.
- Os `totais` que a NotaBig calculou na recusa **não** vão para a resposta (não cabem na lista de campos); as divergências já dizem o valor esperado.

### 4.4. Tabela de status

| Status | Quando |
|:------:|--------|
| 200 | A NotaBig conferiu (`confere: true`, ou `false` se ela responder assim, §4.5) |
| 401 / 403 | Guard da plataforma |
| 409 | `MODELO_NAO_LIBERADO`, `AMBIENTE_NAO_LIBERADO` |
| 422 | `ENTRADA_INVALIDA`, `NOTA_RECUSADA_NA_CONTA`, `NOTA_RECUSADA_NAS_REGRAS`, `NOTA_RECUSADA_NA_CONFERENCIA` |
| 429 | `NOTABIG_LIMITE_DE_PEDIDOS` |
| 503 | `NOTABIG_*` da tabela comum |

### 4.5. E se a NotaBig responder 200 com `confere: false`?

O `09` só descreve `confere` verdadeiro no 200 e a recusa no 422. **Premissa:** repassar o 200 como veio (o admin vê `confere: false`). Conferir no OpenAPI na implementação (lacuna DV-32).

## 5. Dados e eventos

Nenhum. A conferência não grava registro (`09` §5.1).

## 6. Especificação técnica

### 6.1. Domínio

```ts
// dominio/tipo-documento.ts
// Os dois documentos que a NotaBig emite. NFS-e não existe neste contrato (10 §1.1, item 7).
export const MODELO = { NFE: 55, NFCE: 65 } as const
export type Modelo = (typeof MODELO)[keyof typeof MODELO] // 55 | 65

// Nesta fase só a NF-e. A NFC-e entra depois mudando ESTA linha (E1: o núcleo já recebe o modelo).
export const MODELOS_LIBERADOS: readonly Modelo[] = [MODELO.NFE]

export function exigirModeloLiberado(modelo: Modelo): void {
  if (!MODELOS_LIBERADOS.includes(modelo)) throw modeloNaoLiberado() // 409 MODELO_NAO_LIBERADO (tipo CONFLITO)
}
```

```ts
// dominio/ambiente.ts
// 1 = produção (nota de verdade), 2 = homologação (teste). Vai em CADA pedido à NotaBig.
export type Ambiente = 1 | 2

// Os liberados vêm da configuração (FISCAL_AMBIENTES_LIBERADOS, padrão só 2).
// Segurança dupla: o servidor de teste da NotaBig já trava a produção; nós travamos antes de chamar.
export function exigirAmbienteLiberado(ambiente: Ambiente, liberados: readonly Ambiente[]): void {
  if (!liberados.includes(ambiente)) throw ambienteNaoLiberado() // 409 AMBIENTE_NAO_LIBERADO (tipo CONFLITO)
}
```

```ts
// dominio/referencia.ts
// A "ref" é o NOSSO identificador da nota na NotaBig: única por CNPJ. Repetir a mesma ref
// devolve a mesma nota (idempotência), sem ir de novo à Sefaz.
export const TAMANHO_MAXIMO_DA_REF = 60

export function ehReferenciaValida(ref: unknown): ref is string {
  return typeof ref === 'string' && ref.length >= 1 && ref.length <= TAMANHO_MAXIMO_DA_REF
}
```

> **Prefixo de `ref` em homologação (DV-20):** o `10` (P20) registra que a NotaBig definiu um **prefixo de `ref`** para o ambiente de teste, mas o `09` não diz qual. Esta spec **não** valida prefixo. Antes do teste real, conferir no OpenAPI e usar refs com o prefixo certo; se for obrigatório, a NotaBig recusa com 422.
>
> **Caracteres da `ref`:** o `09` só limita o tamanho. Nesta spec qualquer caractere passa; na rota `GET` da FIS-04 a `ref` vai no caminho e é codificada (`encodeURIComponent`).

### 6.2. Porta (`aplicacao/portas/emissor-fiscal.ts`)

```ts
// A ÚNICA porta de saída para a NotaBig na emissão. Hoje: conferir (esta spec);
// a FIS-04 acrescenta emitir e consultar; cancelar, inutilizar e carta de correção vêm depois (09 §6).
import type { Contexto } from './consulta-do-token'

// O pedido de nota como a NotaBig recebe (entrada no formato DELA, ver §4.1).
// Só tipamos o que a plataforma confere; o resto passa adiante sem mexer.
export type PedidoDeNota = {
  ref?: string               // obrigatória na emissão, opcional na conferência
  ambiente: 1 | 2
  modelo: 55 | 65
  numero: number
  serie: number
  emitente: { cnpj: string; [campo: string]: unknown }
  [campo: string]: unknown
}

// O resultado da conferência, já nos NOSSOS nomes (a infra traduz).
export type Conferencia = {
  confere: boolean
  modelo: number
  chave: string
  xml: string                       // nota SEM assinatura; nunca vai para o log
  itens: unknown[]                  // estrutura da NotaBig com chaves em camelCase
  totais: Record<string, unknown>   // idem
}

export interface EmissorFiscal {
  // Não grava, não reserva número, não vai à Sefaz. Lança ErroDoProvedor se a NotaBig recusar.
  conferir(p: Contexto & { pedido: PedidoDeNota }): Promise<Conferencia>
}
```

### 6.3. Caso de uso (`aplicacao/conferir-nota.ts`)

Nesta ordem:

1. `exigirNotabigConfigurada(opcoes)`.
2. `exigirModeloLiberado(pedido.modelo)` → 409 sem chamar.
3. `exigirAmbienteLiberado(pedido.ambiente, opcoes.ambientesLiberados)` → 409 sem chamar (decisão D-1: o `09` não diz se a conferência confere o ambiente).
4. `emissor.conferir({ ...contexto, pedido })`.
5. Erro `ErroDoProvedor`:
   - `RECUSADO_ANTES_DA_SEFAZ` → `notaRecusadaNaConferencia(erro)`: escolhe o código pela `erro.extras.camada` (`'conta'` → `NOTA_RECUSADA_NA_CONTA`; `'regras'` → `NOTA_RECUSADA_NAS_REGRAS`; sem camada → `NOTA_RECUSADA_NA_CONFERENCIA`), tipo `ENTRADA_INVALIDA` (422), `detalhes` = `erro.camposRecusados` (ou `null` se vazio);
   - `RECUSADO_PELA_SEFAZ` ou `EM_ANDAMENTO` (não deveriam vir na conferência) → `NOTABIG_RESPOSTA_INESPERADA` (503) e `error` no log;
   - demais → `traduzirErroDoProvedor(erro, { quando404: 'CONFIGURACAO_INVALIDA', permissao: 'nfe:emitir' })`.
6. Devolve a `Conferencia`.

### 6.4. Adaptador e mappers

- `EmissorNotabig.conferir`: `POST /nfe/conferir` com o pedido **inteiro** (campos extras incluídos); `rotaParaOLog: '/nfe/conferir'`; `extrasDoLog: { cnpj: pedido.emitente.cnpj, ref, modelo, ambiente }` (CNPJ mascarado pelo cliente). Nunca o corpo nem o `xml`.
- `mapper-erros.ts`, acréscimo para o 422:

| Corpo do 422 | Desfecho | `extras` | `camposRecusados` |
|--------------|----------|----------|-------------------|
| `camada: "conta"` | `RECUSADO_ANTES_DA_SEFAZ` | `{ camada: 'conta' }` | `errors` + `divergencias` (§4.3) |
| `camada: "regras"` | `RECUSADO_ANTES_DA_SEFAZ` | `{ camada: 'regras' }` | `errors` + `problemas` (§4.3) |
| sem `camada`, com ou sem `errors` | `RECUSADO_ANTES_DA_SEFAZ` | `{ camada: null }` | `errors` (§4.3) |
| `camada: "sefaz"` | `RECUSADO_PELA_SEFAZ` (tratado na FIS-04) | `{ camada: 'sefaz', nota }` | — |

- `mapper-resposta.ts`, leitura e tradução da conferência:

```ts
// Mínimo que esperamos da conferência, nos nomes da NotaBig.
const respostaDaConferencia = z.looseObject({
  confere: z.boolean(),
  modelo: z.number().int(),
  chave: z.string(),
  xml: z.string(),
  itens: z.union([z.array(z.unknown()), z.number().int()]).default([]), // lista OU inteiro (Revisão 3, DV-37)
  totais: z.record(z.string(), z.unknown()).default({}),
})

export function lerConferencia(status: number, corpo: unknown, id: string): Conferencia {
  const lido = respostaDaConferencia.safeParse(corpo)
  if (!lido.success) throw new ErroDoProvedor('INCERTO', 'resposta fora do formato', status, [], {}, id)
  const c = lido.data
  // itens e totais não têm formato fechado: só as CHAVES viram camelCase (FIS-01 §6.6).
  return { confere: c.confere, modelo: c.modelo, chave: c.chave, xml: c.xml,
           itens: Array.isArray(c.itens) ? (chavesEmCamelCase(c.itens) as unknown[]) : [], totais: chavesEmCamelCase(c.totais) as Record<string, unknown> }
}
```

### 6.5. Formato do pedido (`http/esquemas.ts`)

Objetivo: barrar localmente o que **com certeza** está errado, com **todos** os campos de uma vez, e deixar o resto para a NotaBig. Os nomes são os da NotaBig (§4.1).

| Campo | Regra local |
|-------|-------------|
| `ref` | Opcional aqui (obrigatória na FIS-04); se vier, texto de 1 a 60 caracteres |
| `ambiente` | Obrigatório; inteiro `1` ou `2` (outro valor → `ENTRADA_INVALIDA`) |
| `modelo` | Obrigatório; inteiro `55` ou `65` (outro valor → `ENTRADA_INVALIDA`; `65` passa aqui e cai no `MODELO_NAO_LIBERADO` do caso de uso) |
| `numero`, `serie` | Obrigatórios; inteiros positivos (premissa DV-14: são o número e a série **da nota**, inteiros como na resposta `Nota` da NotaBig) |
| `natureza_operacao` | Obrigatório; texto não vazio |
| `consumidor_final`, `presenca_comprador`, `modalidade_frete` | Obrigatórios: **só presença** (diferente de `null`/ausente). O tipo fica com a NotaBig, porque o `09` não diz qual é (lacuna N8) |
| `emitente` | Obrigatório; objeto com `cnpj` (14 dígitos, **texto**), `razao_social` (texto), `inscricao_estadual` (**texto**), `codigo_regime_tributario` (presença) e `endereco` (objeto) |
| `emitente.endereco.cep`, `emitente.endereco.numero` | Se vierem, **texto** (número JSON perde o zero à esquerda) |
| `destinatario` | Obrigatório quando `modelo` = 55; objeto. Se trouxer `cnpj`, `cpf`, `inscricao_estadual`, `endereco.cep` ou `endereco.numero`, são **texto**; `cnpj` com 14 dígitos |
| `items` | Obrigatório; lista com ao menos 1 item (o conteúdo de cada item fica com a NotaBig) |
| `formas_pagamento` | Obrigatório; lista com ao menos 1 forma |
| Qualquer outro campo | Passa sem alteração (`z.looseObject` em todos os níveis) |

Mensagens:

- campo faltando: "Campo obrigatório.";
- número onde devia ser texto: "O CNPJ deve ser enviado entre aspas." (e "A inscrição estadual deve ser enviada entre aspas.", "O CEP deve ser enviado entre aspas.", "O número do endereço deve ser enviado entre aspas.");
- `ref`: "A ref deve ter de 1 a 60 caracteres.";
- `ambiente`: "O ambiente deve ser 1 (produção) ou 2 (homologação).";
- `modelo`: "O modelo deve ser 55 (NF-e) ou 65 (NFC-e).";
- listas vazias: "Informe ao menos um item." / "Informe ao menos uma forma de pagamento.".

```ts
// Texto que NÃO pode chegar como número: se vier 11222333000181 (número), a mensagem explica o porquê.
const textoNaoNumero = (mensagem: string) =>
  z.unknown().superRefine((valor, contexto) => {
    if (typeof valor !== 'string') contexto.addIssue({ code: 'custom', message: mensagem })
  }) as unknown as z.ZodType<string>

// Presença obrigatória, sem dizer o tipo (o tipo é da NotaBig: lacuna N8).
const presente = z.unknown().refine(valor => valor !== undefined && valor !== null, 'Campo obrigatório.')
```

O aninhamento dos esquemas e o `superRefine` do `destinatario` condicional seguem esta tabela; os casos da §10.5 são a referência do comportamento.

## 7. Decisões desta spec

| # | Decisão | Motivo | Alternativa descartada |
|---|---------|--------|------------------------|
| D-1 | A conferência também recusa `modelo` 65 e `ambiente` não liberado, sem chamar | O `09` só lista essas travas na emissão (DV-21). Mesmas regras nas duas rotas: o que passa na conferência pode ser emitido | Deixar a NotaBig decidir na conferência (resultado diferente da emissão) |
| D-2 | `consumidor_final`, `presenca_comprador`, `modalidade_frete` e `codigo_regime_tributario` só têm presença conferida | O tipo não está no `09` e o OpenAPI não está no repositório (N8). Inventar o tipo poderia barrar nota válida | Exigir número inteiro |
| D-3 | `numero` e `serie` do topo são inteiros; "`numero` é texto" do `09` §4.2 vale para o **número do endereço** | A `Nota` da NotaBig devolve `numero: number` e a FIS-04 grava `Int` (DV-14). **Confirmar no OpenAPI** | Ler o `09` ao pé da letra (o número da nota viraria texto) |
| D-4 | 200 com `confere: false` é repassado | Premissa até conferir o OpenAPI (DV-32) | Transformar em 422 |
| D-5 | Recusa em **três códigos** (conta, regras, sem camada) com a lista de campos em `detalhes` | Formato da `api-contract` §5 (pedido do usuário, FIS-01 D-11); a camada vira código, que é o que o cliente usa para decidir | Um código só com `detalhes.camada` (como no `09`) |
| D-6 | `MODELO_NAO_LIBERADO` e `AMBIENTE_NAO_LIBERADO` em **409** | `api-contract` §5: 422 é formato inválido; isto é regra de negócio (o valor é válido, só não está liberado) | 422 (como no `09`) |
| D-7 | Entrada no formato da NotaBig; saída traduzida | A tradução da entrada pede a lista completa de campos (N8) e um mapper inteiro | Traduzir a entrada agora |
| D-8 | Regra de montagem dos itens de `divergencias`/`problemas` (§4.3) como premissa | O formato interno deles não está no `09` (DV-34) | Mostrar o objeto cru (fora da `api-contract`) |

## 8. Ajustes em outras specs

Nenhum.

## 9. Critérios de aceite

Reaproveitam e refinam os do `09` §5.1.

- [x] 1. Corpo válido devolve **200** com `confere: true` e os 6 campos da §4.1 em `camelCase` (inclusive as chaves dentro de `itens` e `totais`), e **não cria registro** (a porta de registro nem existe nesta spec; na FIS-04, teste de regressão confere zero gravações). _(verificado: `rotas-v2.test.ts` (1) e `emissor-notabig.test.ts` (2); a conferência não tem porta de registro (nada é gravado))_
- [x] 2. Divergência de conta vira **422 `NOTA_RECUSADA_NA_CONTA`** e problema de regra vira **422 `NOTA_RECUSADA_NAS_REGRAS`**, os dois com a lista de campos da §4.3; 422 só com `errors` vira `NOTA_RECUSADA_NA_CONFERENCIA` com a lista dos `errors`. _(verificado: `rotas-v2.test.ts` (2), `conferir-nota.test.ts` (4) e `mapper-erros.test.ts` (422 pela camada))_
- [x] 3. Corpo sem `emitente` é barrado localmente com a **lista** de campos; corpo sem `emitente`, sem `items` e com `ambiente: 3` devolve **os três** problemas na mesma resposta; a NotaBig não é chamada. _(verificado: `rotas-v2.test.ts` (3), com zero pedidos na NotaBig falsa)_
- [x] 4. `emitente.cnpj`, `emitente.inscricao_estadual`, `emitente.endereco.cep` ou `emitente.endereco.numero` como número JSON: 422 com a mensagem "entre aspas" do campo. _(verificado: `rotas-v2.test.ts` (tabela de quebras: CNPJ, IE, CEP e número do endereço))_
- [x] 5. `modelo: 65` → **409 `MODELO_NAO_LIBERADO`**; `ambiente: 1` com o padrão → **409 `AMBIENTE_NAO_LIBERADO`**; os dois com `detalhes: null` e **sem chamar** a NotaBig. Com `FISCAL_AMBIENTES_LIBERADOS=1,2`, `ambiente: 1` chama. _(verificado: `rotas-v2.test.ts` (5, inclusive o app com `1,2` liberados) e `conferir-nota.test.ts` (2))_
- [x] 6. `modelo: 55` sem `destinatario` → 422 `ENTRADA_INVALIDA` (campo `destinatario`). _(verificado: `rotas-v2.test.ts` ("NF-e sem destinatário"))_
- [x] 7. O `xml`, o corpo da nota e os dados do destinatário **não** aparecem no log capturado; o CNPJ aparece só mascarado. _(verificado: `rotas-v2.test.ts` (7) e `emissor-notabig.test.ts` (6): varredura do log capturado)_
- [x] 8. Contra o servidor HTTP falso: 401, 403 (`nfe:emitir` na mensagem), 404 (configuração inválida), 429 e tempo esgotado → códigos da tabela comum com `detalhes: null`; **uma** chamada só por pedido (sem retentativa). _(verificado: `rotas-v2.test.ts` (8), `emissor-notabig.test.ts` (5) e `conferir-nota.test.ts` (6))_
- [x] 9. Sem token 401; não admin 403; NotaBig não configurada 503 `NOTABIG_NAO_CONFIGURADA`. _(verificado: 401 e 503 em `rotas-v2.test.ts` (9); 403 `SEM_PERMISSAO` em `rotas-v2.test.ts` ("papel de administrador nas rotas do fiscal"); DV-35 resolvida, FIS-01 Revisão 4)_
- [x] 10. `openapi.json` com a rota; `typecheck`, `fronteiras` e testes verdes. _(verificado: `openapi.json` regerado com `POST /v2/fiscal/nfe/conferir`; `typecheck`, `fronteiras`, `openapi:conferir` e os 443 testes verdes)_
- [ ] 11. **Teste real em homologação** (com o usuário, `ambiente: 2`, refs com o prefixo de teste): um corpo correto devolve `confere: true`; um corpo com total errado devolve `NOTA_RECUSADA_NA_CONTA`. Conferir aí o formato real de `divergencias` e `problemas` (DV-34). Marcado para a skill `verify`. _(**não verificado**: teste real em homologação é do usuário, depende do `.env`, da janela até 2026-12-19 e da confirmação na hora; fica para a skill `verify`)_

## 10. Casos de teste

Sem banco e sem rede (servidor HTTP falso em `127.0.0.1`).

### 10.1. `testes/referencia.test.ts`

1. 1 e 60 caracteres → válida; vazia e 61 → inválida; número → inválida.

### 10.2. `testes/tipo-documento.test.ts` e `testes/ambiente.test.ts`

1. 55 liberado; 65 → `MODELO_NAO_LIBERADO`, tipo `CONFLITO`.
2. Liberados `[2]`: 2 passa, 1 → `AMBIENTE_NAO_LIBERADO`, tipo `CONFLITO`; liberados `[1, 2]`: os dois passam.

### 10.3. `testes/conferir-nota.test.ts` (emissor em memória)

1. Sucesso → a `Conferencia` como a porta devolveu.
2. Modelo 65 e ambiente 1 → erro 409 e **zero** chamadas à porta.
3. NotaBig não configurada → `NOTABIG_NAO_CONFIGURADA`, zero chamadas.
4. `ErroDoProvedor` `RECUSADO_ANTES_DA_SEFAZ` com camada `conta`, `regras` e sem camada → os três códigos, com `detalhes` = os `camposRecusados`; sem campos → `detalhes: null`.
5. `RECUSADO_PELA_SEFAZ` → `NOTABIG_RESPOSTA_INESPERADA`.
6. 401, 403 (`nfe:emitir`), 404, 429, `INCERTO` → tabela comum.

### 10.4. `testes/emissor-notabig.test.ts` (parte `conferir`; servidor HTTP falso)

1. O servidor recebe o pedido **inteiro**, com um campo extra inventado (`campo_futuro`) preservado.
2. 200 → `Conferencia` com `itens[0].valorTotal` (a partir de `valor_total`); 200 sem `xml` → `INCERTO` (resposta inesperada).
3. 422 `conta` com `errors` e duas `divergencias` (uma com `esperado`/`informado`, outra sem texto) → `camposRecusados` na ordem da §4.3 e mensagens da regra.
4. 422 `regras` com `problemas`; 422 só com `errors`.
5. 401, 403, 404, 429, 500, tempo esgotado.
6. Log: `rota: '/nfe/conferir'`, CNPJ mascarado, sem `xml`, sem `items`, sem `destinatario`.

### 10.5. `testes/rotas-v2.test.ts` (acréscimos; formato do pedido)

1. Corpo do exemplo §4.1 → 200 com os campos em `camelCase`.
2. Cada linha da tabela §6.5 quebrada uma por vez → 422 com o `campo` e a mensagem certos.
3. Três erros ao mesmo tempo → três itens em `detalhes`.
4. `ref` ausente → passa (opcional na conferência).
5. Campo extra no topo, no `emitente` e dentro de um item → chegam à porta em memória.
6. Sem token 401; não admin 403.
