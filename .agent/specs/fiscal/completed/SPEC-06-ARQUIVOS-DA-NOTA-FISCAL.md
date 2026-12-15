# Fiscal 06 — Arquivos da nota: XML e PDF (proxy autenticado)

| Campo        | Valor |
|--------------|-------|
| Status       | Concluída (2026-12-13) |
| Lugar        | Sistema novo (`apps/api/src/modulos/fiscal/`). **Sem** tabela nova e **sem** migração |
| Fase         | 3 · Fiscal, construção antecipada ([ADR-001 do fiscal](../../../docs/fiscal/adr/ADR-001-CONSTRUIR-ANTES-DAS-FASES-1-E-2.md), aceita em 2026-12-12) |
| Dependências | **Parte A** (XML e DANFE da nota): só [FIS-01](./SPEC-01-BASE-FISCAL.md) e [FIS-04](./SPEC-04-EMISSAO-CONSULTA-FISCAL.md); pode ser implementada **antes** da FIS-05. **Parte B** (arquivos dos eventos): o código não depende da [FIS-05](./SPEC-05-EVENTOS-DA-NOTA-FISCAL.md), mas a verificação real precisa de uma nota cancelada e de uma carta registrada, que só a FIS-05 produz por esta plataforma. Premissa: ajustes A1 a A5 de 2026-12-13 na branch |
| Bloqueia     | Ponte com o ERP (FIS-09, planejada): o ERP hoje recebe URLs da Focus; com a NotaBig a plataforma é quem serve o arquivo (`09` §6, "alta prioridade da ponte") |
| Referência   | OpenAPI da NotaBig (cópia de referência em `docs/fiscal-v2/notabig-openapi-referencia.yml` da `feat/plataforma`): `GET /nfe/{ref}/xml`, `/danfe`, `/nfe/{ref}/cancelamento/xml`, `/nfe/{ref}/carta-correcao/{sequencia}/xml` e `/pdf`, cabeçalho `Accept`; plano [`09`](../../../../docs/fiscal-v2/09-plano-primeira-entrega-notabig.md) §6; [`10`](../../../../docs/fiscal-v2/10-pendencias-e-divergencias-notabig.md) §1.2 (P12); regras [`api-contract`](../../../rules/api-contract.md) e [`backend-architecture`](../../../rules/backend-architecture.md) |

> **Revisão 1 (2026-12-13) — implementação (decisões aprovadas pelo usuário; desvios registrados aqui):**
> - **Aprovadas** as decisões D-1 a D-10, em especial **D-1** (buffer com limite de 10 MB) e **D-3** (`@Res()` no módulo, sem mexer em `plataforma/http`). Parte A implementada antes da FIS-05 e a parte B depois, como no roteiro (§7.2, passos 7 e 9).
> - **Nome padrão do arquivo:** a coluna "Nome do arquivo (padrão)" da §4.1 mostra os nomes da **NotaBig** (`{chave}-procNFe.xml`...), mas a plataforma não lê o registro antes de pedir (D-6) e não sabe a chave. Vale o código da §6.1: o nome da NotaBig é mantido quando é seguro (D-9); senão, o padrão com a ref limpa (`nfe-{ref}-procNFe.xml`, `danfe-{ref}.pdf`, `nfe-{ref}-cancelamento-procEventoNFe.xml`, `nfe-{ref}-cce-{n}-procEventoNFe.xml`, `cce-{n}-{ref}.pdf`).
> - **Domínio sem `Buffer`:** `conteudoConfere` compara os números dos bytes (`%PDF-` = 0x25 0x50 0x44 0x46 0x2d), a alternativa da nota da §6.1; nada do Node no domínio. Função de apoio nova `ehArquivoDeEvento` no mesmo arquivo.
> - **422 e outro 4xx** (400, 413...) viram 503 `NOTABIG_RESPOSTA_INESPERADA` por uma regra explícita no `baixar-arquivo.ts` (a tabela comum diria `NOTABIG_SEM_RESPOSTA` para um 4xx desconhecido, o que contraria a §4.3).
> - **`contemSha256`** mora em `infra/notabig/mapper-erros.ts` (premissa DV-46: "sha256" ou "SHA-256" no texto, sem acento nem maiúsculas).
> - **Arquivo novo fora da lista da §3:** `http/respostas-de-erro.ts` (atalho `@ErrosDaRota` que documenta os erros de cada rota no OpenAPI: 401, 404, 409, 422, 429 e 503; o 403 vem do guard). Reaproveitado pelas rotas da FIS-05 e da FIS-07.
> - **Testes de rota** em `rotas-v2-arquivos.test.ts` (não no `rotas-v2.test.ts`), sobre o apoio novo `apoio/app-do-fiscal.ts`, com o **adaptador de verdade** apontando para a NotaBig falsa (e não a porta em memória da §10.4): os bytes atravessam todo o caminho (fetch → Buffer → Express), um teste mais forte de integridade. A porta em memória (`em-memoria/arquivos-em-memoria.ts`) cobre o caso de uso (§10.2).
> - **NotaBig falsa** (`apoio/notabig-falsa.ts`): aceita `Buffer` como corpo e uma resposta `{ escrever }` para mandar o arquivo em pedaços (corte do envio grande e tempo esgotado no meio dos bytes). Os testes antigos não mudaram.
> - **Não verificado:** critério 16 (teste real em homologação). A parte A já pode ser testada (o token tem `nfe:consultar`); a parte B precisa de uma nota cancelada e de uma carta registrada (FIS-05 + N3). Roteiro no [ROTEIRO](../ROTEIRO-IMPLEMENTACAO.md) §7.7.

> **Como ler esta spec:** a NotaBig **não** devolve link para baixar o XML ou o PDF (a `Nota` não tem `url_xml` nem `url_pdf`). Ela tem rotas que devolvem o **próprio arquivo**, e essas rotas exigem o token da plataforma, que nunca pode sair do servidor. Por isso a plataforma vira um **proxy autenticado**: o admin pede o arquivo à plataforma, a plataforma pede à NotaBig com o token dela e devolve os bytes, sem mudar nada.

## 1. Objetivo

Servir ao admin, pelo `/v2`, o **XML autorizado** da NF-e (procNFe), o **DANFE** em PDF, o **XML do cancelamento** e o **XML e o PDF de cada carta de correção**, exatamente como a NotaBig os guarda, com o tipo de conteúdo e o nome de arquivo certos, sem registrar o conteúdo no log, com limite de tamanho e tempo máximo.

## 2. Escopo

**Dentro do escopo**

- **Parte A (independente):** `GET /v2/fiscal/nfe/{ref}/xml?cnpj=` e `GET /v2/fiscal/nfe/{ref}/danfe?cnpj=`.
- **Parte B (arquivos de eventos):** `GET /v2/fiscal/nfe/{ref}/cancelamento/xml?cnpj=`, `GET /v2/fiscal/nfe/{ref}/carta-correcao/{sequencia}/xml?cnpj=` e `GET /v2/fiscal/nfe/{ref}/carta-correcao/{sequencia}/pdf?cnpj=`.
- Evolução do cliente HTTP da NotaBig para respostas **binárias** (XML e PDF): método `baixar`, cabeçalho `Accept` por rota, leitura com limite de tamanho (§6.2).
- Porta `ArquivosFiscais`, adaptador `ArquivosNotabig`, caso de uso `baixar-arquivo.ts`, controller `arquivos.controller.ts`.
- Mapa de erros (§4.3), incluindo o 500 "XML não confere com o sha256".

**Fora do escopo**

| Item | Onde fica |
|------|-----------|
| Guardar cópia dos arquivos (R2, banco) | Não nesta série. A NotaBig guarda e confere o sha256; copiar criaria uma segunda fonte para manter íntegra. Reavaliar na ponte (FIS-09) se o ERP precisar de URL assinada |
| Link temporário (URL assinada) para o ERP baixar sem token | Ponte com o ERP (FIS-09) |
| DANFCE (cupom, modelo 65) e QR Code | NFC-e (FIS-08). A rota `/danfe` da NotaBig devolve DANFCE para o cupom; aqui só há NF-e |
| PDF do cancelamento | Não existe no contrato da NotaBig (o DANFE da nota cancelada já sai marcado) |
| Mudar o conteúdo do PDF ou do XML (marca d'água, logotipo) | Nunca: a plataforma repassa os bytes. O "SEM VALOR FISCAL" da homologação é da própria NotaBig |
| Rotas do ERP | FIS-09 |

## 3. Arquivos afetados

| Arquivo | Ação | O quê | Parte |
|---------|------|-------|:-----:|
| `modulos/fiscal/aplicacao/portas/arquivos-fiscais.ts` | criar | Porta `ArquivosFiscais` e tipos `QualArquivo`, `ArquivoFiscal` (§6.3) | A |
| `modulos/fiscal/aplicacao/baixar-arquivo.ts` | criar | Caso de uso único, com a tradução de erros por tipo de arquivo (§6.4) | A (B acrescenta os tipos) |
| `modulos/fiscal/dominio/arquivo.ts` | criar | Tipos de arquivo, limite de tamanho, nome de arquivo seguro e conferência do formato (§6.1) | A |
| `modulos/fiscal/dominio/erros.ts` | alterar | Códigos da §4.3 | A e B |
| `modulos/fiscal/infra/notabig/cliente-http.ts` | alterar | Método `baixar` e `statusDevolvidos` (§6.2). Se a [FIS-05](./SPEC-05-EVENTOS-DA-NOTA-FISCAL.md) vier antes, o `statusDevolvidos` já existe | A |
| `modulos/fiscal/infra/notabig/arquivos-notabig.ts` | criar | Adaptador da porta (§6.5) | A (B acrescenta) |
| `modulos/fiscal/infra/notabig/mapper-erros.ts` | alterar | Reconhece o 500 do sha256 pelo texto (§6.5) | A |
| `modulos/fiscal/http/arquivos.controller.ts` | criar | As 5 rotas, respondendo com `@Res()` (§6.6) | A e B |
| `modulos/fiscal/http/enviar-arquivo.ts` | criar | Monta os cabeçalhos e envia os bytes (§6.6) | A |
| `modulos/fiscal/http/esquemas.ts` | alterar | `ParametroDaCartaDto` (ref + sequência 1 a 20) | B |
| `modulos/fiscal/fiscal.module.ts` | alterar | Token `ARQUIVOS_FISCAIS`, caso de uso, controller | A |
| `modulos/fiscal/testes/apoio/notabig-falsa.ts` | alterar | Responder com **bytes** (`Buffer`) e `Content-Type` à escolha (hoje só JSON ou texto) | A |
| `modulos/fiscal/testes/arquivo.test.ts`, `baixar-arquivo.test.ts`, `arquivos-notabig.test.ts`, `em-memoria/arquivos-em-memoria.ts` | criar | §10.1 a §10.3 | A e B |
| `modulos/fiscal/testes/cliente-http.test.ts`, `mapper-erros.test.ts`, `erros.test.ts`, `rotas-v2.test.ts` | alterar | §10.3 e §10.4 | A e B |
| `apps/api/openapi.json` | alterar | Regerado no mesmo commit (conteúdo `application/xml` e `application/pdf`) | A e B |

Nenhum arquivo fora do módulo além do `openapi.json`. **Não** se mexe no `plataforma/http` (D-3).

## 4. Contrato da API

### 4.1. Rotas

Todas: **`GET`**, `@RotaDoAdmin()`, permissão `nfe:consultar` na NotaBig (o token de teste **já** tem: o `GET /v2/fiscal/nfe/{ref}` usa a mesma). Entrada: `ref` no caminho (1 a 60 caracteres), `cnpj` na query (**obrigatório**, 14 dígitos; mesma regra da consulta da FIS-04 §4.2), e `sequencia` no caminho nas rotas da carta (inteiro de **1 a 20**).

| Parte | Rota da plataforma | Rota da NotaBig | `Content-Type` da nossa resposta | Nome do arquivo (padrão) |
|:-----:|--------------------|-----------------|----------------------------------|--------------------------|
| A | `GET /v2/fiscal/nfe/{ref}/xml?cnpj=` | `GET /nfe/{ref}/xml?cnpj=` | `application/xml; charset=utf-8` | `{chave}-procNFe.xml` |
| A | `GET /v2/fiscal/nfe/{ref}/danfe?cnpj=` | `GET /nfe/{ref}/danfe?cnpj=` | `application/pdf` | `danfe-{ref}.pdf` |
| B | `GET /v2/fiscal/nfe/{ref}/cancelamento/xml?cnpj=` | `GET /nfe/{ref}/cancelamento/xml?cnpj=` | `application/xml; charset=utf-8` | `{chave}-cancelamento-procEventoNFe.xml` |
| B | `GET /v2/fiscal/nfe/{ref}/carta-correcao/{sequencia}/xml?cnpj=` | `GET /nfe/{ref}/carta-correcao/{sequencia}/xml?cnpj=` | `application/xml; charset=utf-8` | `{chave}-cce-{sequencia}-procEventoNFe.xml` |
| B | `GET /v2/fiscal/nfe/{ref}/carta-correcao/{sequencia}/pdf?cnpj=` | `GET /nfe/{ref}/carta-correcao/{sequencia}/pdf?cnpj=` | `application/pdf` | `cce-{sequencia}-{ref}.pdf` |

### 4.2. Resposta de sucesso (200)

**Não** é JSON e **não** tem o envelope `{ data }`: o corpo são os **bytes do arquivo**, iguais aos que a NotaBig mandou (D-2). Cabeçalhos:

| Cabeçalho | Valor | Por quê |
|-----------|-------|---------|
| `Content-Type` | O da tabela §4.1 (fixo por rota, D-5) | O navegador e o ERP sabem abrir |
| `Content-Disposition` | `attachment; filename="<nome>"` | O nome que a NotaBig mandou, **se** passar na regra de nome seguro (§6.1); senão, o padrão da tabela com a `ref` limpa |
| `Content-Length` | Tamanho em bytes | O cliente sabe quando terminou |
| `Cache-Control` | `no-store` | Nota fiscal tem dados de pessoas: nenhum cache intermediário guarda |
| `X-Content-Type-Options` | `nosniff` | O navegador não "adivinha" outro tipo (um XML não vira página) |
| `X-Request-Id` | o da requisição (já posto pela plataforma) | Suporte acha a chamada no log |

> **DANFE de homologação:** sai com a marca **"SEM VALOR FISCAL"** e a nota cancelada sai marcada como cancelada. Quem põe a marca é a NotaBig; a plataforma não altera o PDF.

### 4.3. Erros

Formato da plataforma (`{ erro: { codigo, mensagem, detalhes } }`, sempre JSON, mesmo nas rotas de arquivo), `detalhes: null` em todos, salvo o 422 do pipe.

| Situação | Rotas | Status | `codigo` | `mensagem` |
|----------|-------|:------:|----------|------------|
| `ref`, `cnpj` ou `sequencia` inválidos (local, sem chamar) | todas | 422 | `ENTRADA_INVALIDA` | lista de campos (pipe) |
| NotaBig não configurada | todas | 503 | `NOTABIG_NAO_CONFIGURADA` | tabela comum |
| NotaBig 404 | XML, DANFE | 404 | `NOTA_NAO_ENCONTRADA` | a mesma da FIS-04. Log com `possivelChaveDeTeste: true` |
| NotaBig 404 | XML do cancelamento | 404 | `CANCELAMENTO_NAO_ENCONTRADO` | "Esta nota não existe ou não foi cancelada." |
| NotaBig 404 | XML e PDF da carta | 404 | `CARTA_NAO_ENCONTRADA` | "Esta nota não existe ou não tem a carta de correção de sequência `<n>`." |
| NotaBig 409 (nota sem XML autorizado: `processando`, `rejeitada`, `denegada`) | XML, DANFE | 409 | `NOTA_SEM_ARQUIVO_AUTORIZADO` | "Esta nota ainda não tem XML autorizado (ela está processando, foi rejeitada ou denegada). Consulte a situação em GET /v2/fiscal/nfe/`<ref>`?cnpj=`<cnpj>`." |
| NotaBig 409 ("Sefaz não devolveu o comprovante") | arquivos de eventos | 409 | `EVENTO_SEM_COMPROVANTE` | "A Sefaz não devolveu o comprovante deste evento, então o arquivo não existe. Avise o suporte técnico." |
| NotaBig 500 com "sha256" no `message` (arquivo guardado não confere) | todas que o OpenAPI lista (as 4 de XML e o DANFE) | 503 | `NOTABIG_ARQUIVO_CORROMPIDO` | "O arquivo guardado na NotaBig não passou na conferência de integridade. Avise o suporte técnico; repetir o pedido não resolve." |
| NotaBig 401 / 403 / 429 | todas | tabela comum | `NOTABIG_CREDENCIAL_RECUSADA`, `NOTABIG_SEM_PERMISSAO` (com `nfe:consultar`), `NOTABIG_LIMITE_DE_PEDIDOS` | tabela comum |
| Outro 5xx, tempo esgotado, rede | todas | 503 | `NOTABIG_SEM_RESPOSTA` | "Sem resposta da NotaBig. Tente de novo em instantes." (baixar não muda nada: repetir é seguro) |
| 200 com tipo de conteúdo errado, conteúdo que não é XML/PDF, vazio ou **maior que o limite** (§6.1) | todas | 503 | `NOTABIG_RESPOSTA_INESPERADA` | tabela comum. O motivo exato vai só para o log |
| NotaBig 409 "ref em mais de um CNPJ", 422 ou outro 4xx | todas | 503 | `NOTABIG_RESPOSTA_INESPERADA` | Não deveria acontecer: a plataforma sempre manda o `cnpj` |

- **Não consultamos o nosso registro antes** de pedir o arquivo (D-6): ele pode estar atrasado (uma nota `PROCESSANDO` que já foi autorizada lá). A NotaBig é a fonte da verdade; o 409 dela diz quando não há arquivo.
- O 500 do sha256 ganha código **próprio** (D-7): `NOTABIG_SEM_RESPOSTA` mandaria "tente de novo", o que não resolve; e o caso precisa chegar ao suporte da NotaBig.

### 4.4. Tabela de status

| Status | Quando |
|:------:|--------|
| 200 | Arquivo (bytes) |
| 401 / 403 | Guard (`NAO_AUTENTICADO`, `SEM_PERMISSAO`) |
| 404 | `NOTA_NAO_ENCONTRADA`, `CANCELAMENTO_NAO_ENCONTRADO`, `CARTA_NAO_ENCONTRADA` |
| 409 | `NOTA_SEM_ARQUIVO_AUTORIZADO`, `EVENTO_SEM_COMPROVANTE` |
| 422 | `ENTRADA_INVALIDA` |
| 429 | `NOTABIG_LIMITE_DE_PEDIDOS` |
| 503 | `NOTABIG_*` (inclui `NOTABIG_ARQUIVO_CORROMPIDO`) |

## 5. Dados e eventos

Nenhuma tabela, coluna ou migração. Nenhum evento publicado nem escutado. O registro da nota (`fiscal.nota`) **não** é lido nem alterado por estas rotas (D-6).

## 6. Especificação técnica

### 6.1. Domínio (`dominio/arquivo.ts`)

```ts
// ============================================================================
// Arquivos da nota (fiscal FIS-06 §6.1). Regras puras: tipos, limite, nome
// seguro e a conferência de que os bytes são mesmo um XML ou um PDF.
// ============================================================================

// Quais arquivos existem. As rotas da carta levam a sequência (1 a 20).
export type QualArquivo =
  | { tipo: 'XML_DA_NOTA' }
  | { tipo: 'DANFE' }
  | { tipo: 'XML_DO_CANCELAMENTO' }
  | { tipo: 'XML_DA_CARTA'; sequencia: number }
  | { tipo: 'PDF_DA_CARTA'; sequencia: number }

export type TipoDeConteudo = 'application/xml' | 'application/pdf'

// O tipo de conteúdo esperado de cada arquivo (D-5: é fixo por rota).
export function tipoDeConteudoDe(qual: QualArquivo): TipoDeConteudo {
  return qual.tipo === 'DANFE' || qual.tipo === 'PDF_DA_CARTA' ? 'application/pdf' : 'application/xml'
}

// Limite de tamanho (D-4): um procNFe tem dezenas de KB e um DANFE com muitos itens
// chega a poucos MB. 10 MB dá folga e impede que uma resposta estranha encha a memória.
export const TAMANHO_MAXIMO_DO_ARQUIVO = 10 * 1024 * 1024

// Os bytes são do tipo prometido? PDF começa com "%PDF-"; XML começa com "<" (depois de
// espaços ou do BOM, uma marca invisível que alguns editores põem no começo do arquivo).
export function conteudoConfere(tipo: TipoDeConteudo, bytes: Uint8Array): boolean {
  if (bytes.length === 0) return false
  if (tipo === 'application/pdf') return Buffer.from(bytes.subarray(0, 5)).toString('latin1') === '%PDF-'
  let i = 0
  if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) i = 3 // pula o BOM do UTF-8
  while (i < bytes.length && (bytes[i] === 0x20 || bytes[i] === 0x0a || bytes[i] === 0x0d || bytes[i] === 0x09)) i++
  return bytes[i] === 0x3c // "<"
}

// Nome de arquivo seguro para o cabeçalho Content-Disposition: só letras sem acento,
// números, ponto, hífen e sublinhado, até 150 caracteres. Qualquer outra coisa (aspas,
// barra, quebra de linha) poderia "quebrar" o cabeçalho ou mudar a pasta de destino.
const NOME_SEGURO = /^[A-Za-z0-9._-]{1,150}$/

export function nomeSeguro(nome: string | null): string | null {
  return nome !== null && NOME_SEGURO.test(nome) && !nome.startsWith('.') ? nome : null
}

// A ref "limpa" para montar o nome padrão: troca o que não for seguro por "_".
export function refParaNome(ref: string): string {
  return ref.replace(/[^A-Za-z0-9._-]/g, '_').slice(0, 60)
}

// O nome padrão quando a NotaBig não manda um nome seguro (tabela §4.1).
export function nomePadrao(qual: QualArquivo, ref: string): string {
  const r = refParaNome(ref)
  switch (qual.tipo) {
    case 'XML_DA_NOTA': return `nfe-${r}-procNFe.xml`
    case 'DANFE': return `danfe-${r}.pdf`
    case 'XML_DO_CANCELAMENTO': return `nfe-${r}-cancelamento-procEventoNFe.xml`
    case 'XML_DA_CARTA': return `nfe-${r}-cce-${qual.sequencia}-procEventoNFe.xml`
    case 'PDF_DA_CARTA': return `cce-${qual.sequencia}-${r}.pdf`
  }
}
```

> `Buffer` é do Node e está disponível sem import. Se a regra de fronteira do `dominio` recusar, a comparação dos 5 primeiros bytes vira um laço sobre os números `0x25 0x50 0x44 0x46 0x2d` ("%PDF-"); conferir com `npm run fronteiras`.

### 6.2. Cliente HTTP (`infra/notabig/cliente-http.ts`): respostas binárias

Hoje o cliente lê o corpo como texto, manda `Accept: application/json` e trata qualquer corpo que não seja JSON num 2xx como `INCERTO`. Isso estragaria um PDF (texto converte bytes inválidos em `�`). A evolução **não muda** o `enviar` (usado por todas as rotas JSON); cria um método irmão `baixar`:

```ts
// O pedido de um ARQUIVO (só GET). Mesmos campos do PedidoParaANotabig, menos o corpo.
export interface PedidoDeArquivo extends Omit<PedidoParaANotabig, 'metodo' | 'corpo'> {
  aceitar: 'application/xml' | 'application/pdf' // vai no cabeçalho Accept (o OpenAPI pede assim)
  tamanhoMaximo: number //                          bytes; passou disso, desiste (D-4)
}

// O que o baixar devolve: o arquivo (2xx) ou a resposta de erro em JSON (4xx e 5xx "devolvidos").
export type RespostaDeArquivo =
  | { tipo: 'ARQUIVO'; status: number; bytes: Buffer; tipoDeConteudo: string | null; nomeSugerido: string | null }
  | ({ tipo: 'ERRO' } & RespostaDaNotabig)
```

Comportamento do `baixar` (o que muda em relação ao `enviar`):

1. Cabeçalho `Accept` = `aceitar` (o resto igual: `Authorization`, `X-Request-Id`, `X-Chave-Teste`).
2. Mesmo `AbortSignal.timeout(NOTABIG_TIMEOUT_MS)`: o tempo máximo vale **também** para receber os bytes.
3. 5xx fora de `statusDevolvidos` → `INCERTO` (igual ao `enviar`). Para os arquivos, `statusDevolvidos: [500]` (o 500 do sha256).
4. **4xx e 5xx devolvidos:** o corpo é lido como **texto** e interpretado como JSON (o erro da NotaBig é sempre `{"message": ...}`), como no `enviar`; volta `{ tipo: 'ERRO', ... }`.
5. **2xx:** o corpo é lido como **bytes**, pedaço por pedaço, com o limite:

```ts
// Lê o corpo como bytes, contando o tamanho. Passou do limite: cancela a leitura e desiste
// ANTES de juntar tudo na memória. (resposta.body é um "stream": os bytes chegam aos pedaços.)
async function lerBytesComLimite(resposta: Response, limite: number): Promise<Buffer | 'GRANDE_DEMAIS'> {
  // Atalho: se a NotaBig já disse o tamanho e ele passa do limite, nem começa a ler.
  const declarado = Number(resposta.headers.get('content-length') ?? NaN)
  if (Number.isFinite(declarado) && declarado > limite) {
    await resposta.body?.cancel() // fecha a conexão sem baixar
    return 'GRANDE_DEMAIS'
  }
  const pedacos: Uint8Array[] = []
  let total = 0
  const leitor = resposta.body?.getReader()
  if (!leitor) return Buffer.alloc(0) // sem corpo: o chamador trata "vazio" como resposta estranha
  for (;;) {
    const { done, value } = await leitor.read() // espera o próximo pedaço
    if (done) break
    total += value.byteLength
    if (total > limite) {
      await leitor.cancel() // para de receber
      return 'GRANDE_DEMAIS'
    }
    pedacos.push(value)
  }
  return Buffer.concat(pedacos, total) // junta os pedaços SEM converter para texto
}
```

6. `GRANDE_DEMAIS` → `ErroDoProvedor('INCERTO', 'arquivo maior que o limite', status)`; corpo vazio → `INCERTO` ('resposta vazia'). Como o status é 2xx, a tradução comum dá `NOTABIG_RESPOSTA_INESPERADA` (FIS-01 §6.3).
7. `nomeSugerido`: lido do cabeçalho `Content-Disposition` da NotaBig (`filename="..."`); `null` se ausente.
8. Linha de log: a mesma do `enviar`, mais `tamanhoBytes` e `tipoDeConteudo`. **Nunca** os bytes, nem um pedaço deles, nem o nome do arquivo (ele leva a chave de acesso, que identifica a nota).

`statusDevolvidos` é o mesmo campo da [FIS-05](./SPEC-05-EVENTOS-DA-NOTA-FISCAL.md) §6.6 (quem for implementada primeiro cria).

### 6.3. Porta `ArquivosFiscais` (`aplicacao/portas/arquivos-fiscais.ts`)

```ts
// Um arquivo fiscal pronto para entregar ao admin. "Uint8Array" é uma lista de bytes
// (o Buffer do Node é um tipo dela), para a aplicação não depender do Node.
export type ArquivoFiscal = {
  bytes: Uint8Array
  tipoDeConteudo: TipoDeConteudo
  nomeDoArquivo: string // já seguro para o cabeçalho (§6.1)
}

export interface ArquivosFiscais {
  // Lança ErroDoProvedor quando a NotaBig não devolve o arquivo (o caso de uso traduz).
  baixar(p: Contexto & { cnpj: string; ref: string; qual: QualArquivo }): Promise<ArquivoFiscal>
}
```

### 6.4. Caso de uso `baixar-arquivo.ts`

1. `exigirNotabigConfigurada(opcoes)`.
2. `arquivos.baixar({ ...contexto, cnpj, ref, qual })`.
3. Sucesso → devolve o `ArquivoFiscal` como veio.
4. `ErroDoProvedor` → tabela §4.3, escolhida pelo `qual.tipo`:

```ts
// Tradução dos erros dos arquivos (fiscal FIS-06 §4.3). O 404 e o 409 dependem do arquivo pedido.
private traduzir(erro: ErroDoProvedor, qual: QualArquivo, ref: string, cnpj: string): ErroDeNegocio {
  const ehEvento = qual.tipo !== 'XML_DA_NOTA' && qual.tipo !== 'DANFE'
  // O 500 "não confere com o sha256": a infra marcou nos extras (§6.5).
  if (erro.extras.arquivoCorrompido === true) return arquivoCorrompidoNaNotabig()
  switch (erro.desfecho) {
    case 'NAO_ENCONTRADO':
      if (qual.tipo === 'XML_DO_CANCELAMENTO') return cancelamentoNaoEncontrado()
      if (qual.tipo === 'XML_DA_CARTA' || qual.tipo === 'PDF_DA_CARTA') return cartaNaoEncontrada(qual.sequencia)
      return notaNaoEncontrada()
    case 'EM_ANDAMENTO': // o mapper chama assim o 409; aqui o 409 quer dizer "não há arquivo"
      return ehEvento ? eventoSemComprovante() : notaSemArquivoAutorizado(ref, cnpj)
    case 'RECUSADO_ANTES_DA_SEFAZ':
    case 'RECUSADO_PELA_SEFAZ':
      return respostaInesperadaDaNotabig() // 422 não está no contrato destas rotas
    default:
      // 401, 403, 429, sem resposta, resposta estranha: a tabela comum (FIS-01 §4.2).
      return traduzirErroDoProvedor(erro, { quando404: notaNaoEncontrada(), permissao: 'nfe:consultar' })
  }
}
```

Não há "registrar antes": baixar não muda nada, nem aqui nem na NotaBig.

### 6.5. Adaptador (`infra/notabig/arquivos-notabig.ts`)

| `qual.tipo` | Caminho (ref e cnpj com `encodeURIComponent`) | `aceitar` | `rotaParaOLog` |
|-------------|-----------------------------------------------|-----------|----------------|
| `XML_DA_NOTA` | `/nfe/{ref}/xml?cnpj={cnpj}` | `application/xml` | `/nfe/{ref}/xml` |
| `DANFE` | `/nfe/{ref}/danfe?cnpj={cnpj}` | `application/pdf` | `/nfe/{ref}/danfe` |
| `XML_DO_CANCELAMENTO` | `/nfe/{ref}/cancelamento/xml?cnpj={cnpj}` | `application/xml` | `/nfe/{ref}/cancelamento/xml` |
| `XML_DA_CARTA` | `/nfe/{ref}/carta-correcao/{sequencia}/xml?cnpj={cnpj}` | `application/xml` | `/nfe/{ref}/carta-correcao/{sequencia}/xml` |
| `PDF_DA_CARTA` | `/nfe/{ref}/carta-correcao/{sequencia}/pdf?cnpj={cnpj}` | `application/pdf` | `/nfe/{ref}/carta-correcao/{sequencia}/pdf` |

Para todos: `extrasDoLog: { cnpj, ref }` (+ `sequencia` nas cartas), `statusDevolvidos: [500]`, `tamanhoMaximo: TAMANHO_MAXIMO_DO_ARQUIVO`, 404 com `possivelChaveDeTeste: true` no log. **Sem retentativa.**

Depois do `baixar`:

1. `tipo: 'ERRO'` com status **500** → `ErroDoProvedor('INCERTO', message, 500, [], { arquivoCorrompido: contemSha256(message) })`. `contemSha256` procura `sha256` (sem maiúsculas, sem hífen: `sha-256` também vale) no texto. É **premissa** por texto, como a DV-26 (N1): o OpenAPI só descreve "XML guardado não confere com o sha256: avise o suporte" (DV-46). Um 500 sem esse texto fica `INCERTO` comum.
2. `tipo: 'ERRO'` com 4xx → `erroDaNotabig(resposta, id)` (mapper atual: 404 `NAO_ENCONTRADO`, 409 `EM_ANDAMENTO`, 401/403, 429...).
3. `tipo: 'ARQUIVO'`:
   - status diferente de 200 → `INCERTO` (resposta inesperada);
   - `tipoDeConteudo` da NotaBig que **não começa** com o esperado (`application/pdf`; para XML, `application/xml` ou `text/xml`) → `INCERTO` ('tipo de conteúdo inesperado'). Um JSON num 200 cai aqui;
   - `conteudoConfere(...)` falso → `INCERTO` ('conteúdo não é XML/PDF');
   - tudo certo → `{ bytes, tipoDeConteudo: tipoDeConteudoDe(qual), nomeDoArquivo: nomeSeguro(nomeSugerido) ?? nomePadrao(qual, ref) }`.

### 6.6. HTTP (`http/arquivos.controller.ts` e `http/enviar-arquivo.ts`)

A plataforma embrulha **toda** resposta de controller em `{ data }` (`plataforma/http/envelope.interceptor.ts`), e só as rotas `@FormatoLegado()` escapam. Um arquivo não pode ir embrulhado. Escolha (D-3): o controller recebe o `Response` do Express com **`@Res()` sem `passthrough`**; nesse modo o Nest **não** envia o valor devolvido pelo método, e quem escreve a resposta é o próprio controller. Os **erros** continuam saindo pelo filtro da plataforma, no formato `{ erro }`, porque o caso de uso lança **antes** de qualquer byte ser escrito.

```ts
// http/enviar-arquivo.ts — escreve o arquivo na resposta (fiscal FIS-06 §4.2).
import type { Response } from 'express'
import type { ArquivoFiscal } from '../aplicacao/portas/arquivos-fiscais'

export function enviarArquivo(res: Response, arquivo: ArquivoFiscal): void {
  // XML é texto em UTF-8; PDF é binário (sem charset).
  const tipo = arquivo.tipoDeConteudo === 'application/xml' ? 'application/xml; charset=utf-8' : 'application/pdf'
  res
    .status(200)
    .set({
      'Content-Type': tipo,
      // "attachment" = baixar como arquivo. O nome já passou pela regra de nome seguro (§6.1).
      'Content-Disposition': `attachment; filename="${arquivo.nomeDoArquivo}"`,
      'Cache-Control': 'no-store', //            nenhum cache guarda documento fiscal
      'X-Content-Type-Options': 'nosniff', //    o navegador não troca o tipo
    })
    // Buffer.from(...) SEM conversão de texto: os bytes saem exatamente como chegaram.
    // O Express calcula o Content-Length sozinho a partir do Buffer.
    .send(Buffer.from(arquivo.bytes.buffer, arquivo.bytes.byteOffset, arquivo.bytes.byteLength))
}
```

```ts
// http/arquivos.controller.ts (trecho) — só o admin; sem envelope { data } (D-3).
@ApiTags('fiscal (painel)')
@Controller('v2/fiscal/nfe')
export class ArquivosController {
  constructor(private readonly baixarArquivo: BaixarArquivo) {}

  @Get(':ref/xml')
  @RotaDoAdmin()
  @ApiProduces('application/xml')
  @ApiResponse({ status: 200, description: 'procNFe (nota assinada + protocolo)', content: { 'application/xml': { schema: { type: 'string' } } } })
  async xmlDaNota(@Req() req: Request, @Param() p: ParametroDaRefDto, @Query() q: ConsultaPorCnpjDto, @Res() res: Response) {
    // "@Res()" sem passthrough: nós escrevemos a resposta. Se o caso de uso lançar erro,
    // nada foi escrito ainda e o filtro da plataforma responde { erro } normalmente.
    const arquivo = await this.baixarArquivo.executar({ ...contextoDaRequisicao(req), ref: p.ref, cnpj: q.cnpj, qual: { tipo: 'XML_DA_NOTA' } })
    enviarArquivo(res, arquivo)
  }

  // ... danfe ('application/pdf'), cancelamento/xml, carta-correcao/:sequencia/xml e /pdf no mesmo molde.
  // As da carta usam ParametroDaCartaDto: { ref, sequencia } com a sequência convertida
  // de texto (o caminho da URL é sempre texto) para inteiro de 1 a 20 (z.coerce.number()).
}
```

- As 5 rotas ficam num controller **separado** (`arquivos.controller.ts`), com o mesmo prefixo `v2/fiscal/nfe`. Não há conflito com o `GET v2/fiscal/nfe/:ref` da FIS-04: os caminhos têm mais pedaços.
- O OpenAPI documenta 200 com `application/xml` ou `application/pdf` e os erros em JSON (`RespostaV2` não se aplica ao 200 aqui). Conferir na implementação que o `ApiResponse` do `@nestjs/swagger` aceita `content` (checklist da skill `spec`: comportamento de biblioteca) e que o `openapi:conferir` passa.

### 6.7. Por que buffer limitado e não streaming (D-1)

| Critério | Buffer limitado (escolhido) | Streaming (repassar os pedaços enquanto chegam) |
|----------|-----------------------------|-----------------------------------------------|
| Erro no meio | Nada foi enviado ainda: o admin recebe um `{ erro }` limpo | O status 200 e os cabeçalhos já saíram; um erro no meio vira arquivo cortado, sem aviso |
| Conferir antes de entregar | Dá para conferir tipo, tamanho e começo do arquivo (§6.5) | Só o começo, e o resto passa sem conferência |
| Memória | Até 10 MB por pedido, só do admin, poucos pedidos por minuto (limite de 60/min da NotaBig) | Constante |
| Código e teste | Simples (um `Buffer`) | Encadear streams do `fetch` no Express, tratar fechamento dos dois lados |

Arquivos fiscais são pequenos e o uso é administrativo: a vantagem do streaming (memória) não aparece, e as desvantagens (erro no meio, sem conferência) aparecem. Reavaliar na ponte do ERP (FIS-09), se o volume crescer.

### 6.8. Logs e segurança

- **Só admin** (`@RotaDoAdmin()`): 401 sem token, 403 `SEM_PERMISSAO` sem papel `ADMIN`.
- O token da NotaBig fica no servidor: o admin nunca recebe URL da NotaBig.
- Linha da chamada: `rota` (padrão), `status`, `desfecho`, `requisicaoId`, `idNaNotabig`, `quem`, CNPJ **mascarado**, `ref`, `sequencia` (cartas), `tamanhoBytes`, `tipoDeConteudo`.
- **Nunca no log:** os bytes do arquivo (nem um pedaço, nem em `debug`), o nome do arquivo, a chave de acesso, o CNPJ inteiro, o token, a chave de teste.
- `Cache-Control: no-store`, `nosniff` e nome de arquivo filtrado (§6.1) contra injeção de cabeçalho.
- `ref` e `cnpj` sempre codificados na URL da NotaBig (`encodeURIComponent`); `sequencia` já é inteiro conferido pelo pipe.

## 7. Decisões desta spec

| # | Decisão | Motivo | Alternativa descartada |
|---|---------|--------|------------------------|
| D-1 | **Buffer com limite**, não streaming | §6.7: erro limpo, conferência antes de entregar, arquivos pequenos | Streaming |
| D-2 | Bytes repassados **sem alteração** | O XML é documento fiscal assinado: qualquer mudança invalida a assinatura | Reformatar ou recodificar o XML |
| D-3 | `@Res()` no controller, **sem** mexer no `EnvelopeInterceptor` | Mantém a mudança dentro do módulo (mexer em `plataforma/http` seria divergência de escopo, DV-45) | Ensinar o interceptor a deixar passar `StreamableFile` (mais limpo, mas toca a plataforma: decisão do usuário) |
| D-4 | Limite de **10 MB** (constante no domínio) e o mesmo `NOTABIG_TIMEOUT_MS` | Folga sobre o tamanho real; impede resposta estranha de encher a memória; sem variável nova | Variável de ambiente (nenhum caso pede ajuste fino agora) |
| D-5 | `Content-Type` **fixo por rota**, conferido contra o da NotaBig | O admin sempre recebe o tipo certo; resposta com tipo errado é sinal de problema | Repassar o `Content-Type` da NotaBig |
| D-6 | Não ler o registro local antes de pedir | A NotaBig é a fonte da verdade e o registro pode estar atrasado | Bloquear localmente notas não `AUTORIZADA` (falso 409) |
| D-7 | 500 do sha256 → **503 `NOTABIG_ARQUIVO_CORROMPIDO`** (classificado pelo texto) | "Tente de novo" não resolve; precisa ir ao suporte (DV-46) | `NOTABIG_SEM_RESPOSTA` (orientaria errado) |
| D-8 | `cnpj` obrigatório na query | Mesmo critério da consulta (FIS-04); evita o 409 "ref em mais de um CNPJ" | Opcional |
| D-9 | Nome do arquivo: o da NotaBig se for seguro; senão um padrão nosso | Preserva o nome oficial (`{chave}-procNFe.xml`) sem abrir brecha no cabeçalho | Sempre o nosso nome |
| D-10 | Parte A e parte B na **mesma spec**, implementáveis em momentos diferentes | O código é o mesmo molde; só a verificação real da B depende da FIS-05 | Duas specs |

## 8. Ajustes em outras specs

- **[FIS-01](./SPEC-01-BASE-FISCAL.md)** — o cliente HTTP ganha o método `baixar` (§6.2). Nota de revisão na FIS-01 §6.4 ao implementar: "respostas binárias pelo `baixar`; o `enviar` continua só JSON".
- **[FIS-05](./SPEC-05-EVENTOS-DA-NOTA-FISCAL.md)** — divide o `statusDevolvidos` (quem vier primeiro cria).
- **`testes/apoio/notabig-falsa.ts`** — passa a aceitar `corpo` do tipo `Buffer` (enviado como está, sem `JSON.stringify`) e o `Content-Type` nos `cabecalhos` da resposta falsa. Os testes atuais continuam iguais (objeto vira JSON, texto vai como texto).

## 9. Critérios de aceite

**Parte A — XML e DANFE da nota**

- [x] 1. `GET .../xml?cnpj=` com a NotaBig devolvendo um XML: **200**, `Content-Type: application/xml; charset=utf-8`, `Content-Disposition: attachment; filename="<nome>"`, `Cache-Control: no-store`, `X-Content-Type-Options: nosniff`, e o corpo **byte a byte igual** ao da NotaBig (sha256 igual), **sem** envelope `{ data }`. _(verificado: `rotas-v2-arquivos.test.ts` 1/2 e `arquivos-notabig.test.ts` 1)_
- [x] 2. `GET .../danfe?cnpj=` com um PDF de teste que contém **todos os 256 valores de byte** e sequências que não são UTF-8 válido: 200 `application/pdf` e o sha256 do corpo recebido igual ao do enviado. _(verificado: `arquivos-notabig.test.ts` 2 — 300 KB com os 256 valores de byte — e `rotas-v2-arquivos.test.ts` 1/2)_
- [x] 3. NotaBig 404 → 404 `NOTA_NAO_ENCONTRADA`; 409 → 409 `NOTA_SEM_ARQUIVO_AUTORIZADO` com a orientação; os dois em JSON `{ erro }` com `detalhes: null`. _(verificado: `rotas-v2-arquivos.test.ts` 3 e `baixar-arquivo.test.ts` 1)_
- [x] 4. NotaBig 500 com "não confere com o sha256" → 503 `NOTABIG_ARQUIVO_CORROMPIDO`; 500 sem esse texto e 502/503 → 503 `NOTABIG_SEM_RESPOSTA`. _(verificado: `rotas-v2-arquivos.test.ts` 4, `arquivos-notabig.test.ts` 4 e `baixar-arquivo.test.ts` 2/4)_
- [x] 5. 200 com `Content-Type: application/json`, com corpo vazio, com bytes que não começam com `<` (XML) ou `%PDF-` (PDF), ou maior que 10 MB (com e sem `Content-Length`) → 503 `NOTABIG_RESPOSTA_INESPERADA`; no caso grande, a leitura é interrompida (a NotaBig falsa vê a conexão fechada antes de mandar tudo). _(verificado: `arquivos-notabig.test.ts` 5 — os dois testes, inclusive a NotaBig falsa vendo a conexão fechar antes do fim — e `rotas-v2-arquivos.test.ts` 5)_
- [x] 6. Tempo esgotado no meio do envio dos bytes → 503 `NOTABIG_SEM_RESPOSTA`. _(verificado: `arquivos-notabig.test.ts` 6)_
- [x] 7. Nome sugerido pela NotaBig com aspas, barra, quebra de linha ou começando com ponto → nome padrão; nome seguro → mantido. _(verificado: `arquivos-notabig.test.ts` 7 e `arquivo.test.ts` 3)_
- [x] 8. `cnpj` ausente ou inválido, `ref` com 61 caracteres → 422 sem chamar. _(verificado: `rotas-v2-arquivos.test.ts` 8)_
- [x] 9. 401, 403 (`nfe:consultar` na mensagem) e 429 → tabela comum. _(verificado: `baixar-arquivo.test.ts` 9 e `rotas-v2-arquivos.test.ts` 9)_
- [x] 10. Nenhum log contém bytes do arquivo, o nome do arquivo, a chave de acesso, o token ou o CNPJ inteiro; a linha da chamada tem `tamanhoBytes`. _(verificado: `arquivos-notabig.test.ts` 10 e `rotas-v2-arquivos.test.ts` 10)_

**Parte B — arquivos dos eventos**

- [x] 11. As 3 rotas de evento repetem os critérios 1, 2 (PDF da carta), 4, 5 e 8 com os seus caminhos. _(verificado: `rotas-v2-arquivos.test.ts`, parte B, testes 11)_
- [x] 12. 404 → `CANCELAMENTO_NAO_ENCONTRADO` e `CARTA_NAO_ENCONTRADA` (com a sequência na mensagem); 409 → `EVENTO_SEM_COMPROVANTE`. _(verificado: `rotas-v2-arquivos.test.ts` 12 e `baixar-arquivo.test.ts` 1)_
- [x] 13. `sequencia` 0, 21, `abc` ou `1.5` → 422 sem chamar; `1` e `20` aceitos. _(verificado: `rotas-v2-arquivos.test.ts` 13 e 11)_

**Gerais**

- [x] 14. Sem token 401; não admin 403, nas 5 rotas. _(verificado: `rotas-v2-arquivos.test.ts` 14, nas 5 rotas)_
- [x] 15. `openapi.json` com as 5 rotas (200 como `application/xml` ou `application/pdf`); `typecheck`, `fronteiras`, `openapi:conferir` e a suíte inteira verdes; nenhum teste existente do `enviar` mudou de resultado. _(verificado: `openapi:conferir`, `typecheck`, `fronteiras` e a suíte inteira verdes; `cliente-http.test.ts` 1 a 10 sem mudança de resultado no `enviar`)_
- [ ] 16. **Teste real em homologação** (§11), com o usuário: parte A logo (o token já tem `nfe:consultar`); parte B depois da FIS-05 e da N3. _(**não verificado**: teste real é do usuário; parte A possível já, parte B depois da FIS-05 e da N3)_

## 10. Casos de teste

Sem banco e sem rede (NotaBig falsa local).

### 10.1. `testes/arquivo.test.ts` (domínio)

1. `tipoDeConteudoDe` para os 5 tipos.
2. `conteudoConfere`: PDF com `%PDF-`; PDF sem; XML com `<`, com BOM + `<`, com espaços + `<`; JSON `{...}`; vazio.
3. `nomeSeguro`: aceita `11222333000181-procNFe.xml`-like (fictício); recusa `a"b.xml`, `../x.xml`, `a\nb.pdf`, `.oculto`, 151 caracteres, `null`.
4. `nomePadrao` e `refParaNome` (ref `andre/0001 x` vira `andre_0001_x`).

### 10.2. `testes/baixar-arquivo.test.ts` (porta em memória)

1. Cada linha da tabela §4.3, por tipo de arquivo (404 e 409 mudam com o tipo).
2. `arquivoCorrompido` vence o desfecho.
3. NotaBig não configurada → zero chamadas.
4. Nenhuma leitura nem gravação no `RegistroDeNotas` (porta em memória conta as chamadas: zero).

### 10.3. Cliente e adaptador (servidor HTTP falso; testes de contrato com a NotaBig)

1. `baixar` manda `Accept: application/xml` ou `application/pdf`, `Authorization`, `X-Request-Id`, `X-Chave-Teste`; caminho com `ref` e `cnpj` codificados (`andre/0001` → `andre%2F0001`); `sequencia` no caminho das cartas.
2. **Integridade binária:** a NotaBig falsa responde 300 KB aleatórios (com os 256 valores de byte) como `application/pdf` com `%PDF-` no início; o `ArquivoFiscal.bytes` tem o mesmo sha256.
3. Limite: corpo de 10 MB + 1 byte com `Content-Length` (não lê) e **sem** `Content-Length`, em pedaços (cancela no meio) → `INCERTO`.
4. 404, 409, 401, 403, 429 em JSON → os desfechos do mapper atual; 500 com e sem "sha256" (e "SHA-256") → `arquivoCorrompido` certo; 502 → `INCERTO`.
5. 200 com `Content-Type` errado ou conteúdo que não confere → `INCERTO`.
6. `Content-Disposition` da NotaBig: `attachment; filename="X.xml"` lido; ausente → `null`.
7. Uma chamada por pedido (sem retentativa); linha de log com `tamanhoBytes` e sem bytes (varredura do log procura um trecho do arquivo e não acha).
8. `enviar` sem `statusDevolvidos` continua tratando 500 como `INCERTO` (nada mudou para as rotas JSON).

### 10.4. `testes/rotas-v2.test.ts` (acréscimos)

1. As 5 rotas com a porta em memória: 200, cabeçalhos da §4.2 e corpo igual aos bytes da porta (sem `{ data }`).
2. Erro da porta → JSON `{ erro: { codigo, mensagem, detalhes } }` com o status da tabela (o `@Res()` não impede o filtro).
3. Sem token 401; não admin 403.
4. Parâmetros inválidos → 422.

## 11. Verificação real em homologação (skill `verify`, com o usuário)

Pré-requisitos: `apps/api/.env` preenchido pelo usuário, janela da NotaBig aberta (até **2026-12-19**, ou N10), toda chamada confirmada pelo usuário. A parte A pode ser verificada **já**: o token tem `nfe:consultar`.

| # | Passo | Esperado |
|---|-------|----------|
| 1 | Uma nota `AUTORIZADA` de teste (emitida pela FIS-04, ref `andre-...`) | — |
| 2 | `GET /v2/fiscal/nfe/{ref}/xml?cnpj=` salvando em arquivo | 200; o arquivo abre como XML, tem `<nfeProc` e o protocolo; o nome do arquivo veio no cabeçalho |
| 3 | `GET /v2/fiscal/nfe/{ref}/danfe?cnpj=` | 200; o PDF abre e mostra **"SEM VALOR FISCAL"** |
| 4 | O mesmo para uma nota `REJEITADA` (ou ainda `PROCESSANDO`) | 409 `NOTA_SEM_ARQUIVO_AUTORIZADO`; anotar o texto real da NotaBig |
| 5 | Ref inexistente | 404 `NOTA_NAO_ENCONTRADA` |
| 6 | **Parte B, depois da FIS-05:** cancelar uma nota de teste e baixar `.../cancelamento/xml` | 200 XML do evento (`procEventoNFe`); o DANFE da mesma nota sai marcado como cancelada |
| 7 | **Parte B:** registrar uma carta e baixar `.../carta-correcao/1/xml` e `/pdf` | 200 nos dois |
| 8 | Log da sessão | Sem bytes, nome de arquivo, chave de acesso, token, chave de teste nem CNPJ inteiro |

## 12. O que depende do usuário ou da NotaBig

| # | Quem | O quê | Bloqueia |
|---|------|-------|----------|
| 1 | Usuário | Aprovar D-1 (buffer de até 10 MB) e **D-3** (`@Res()` no módulo em vez de mexer no `plataforma/http`) | Ativar a spec |
| 2 | Usuário → NotaBig | **N15 (nova):** o 500 "XML guardado não confere com o sha256" tem texto estável? Podem mandar um código (ex.: `ARQUIVO_CORROMPIDO`)? (DV-46, ligada à N1) | Não (premissa por texto) |
| 3 | Usuário → NotaBig | **N16 (nova):** tamanho máximo esperado de um DANFE e de um procNFe (para confirmar os 10 MB) e se o `Content-Disposition` sempre vem | Não |
| 4 | Usuário → NotaBig | **N3** e **N10** (para a parte B e para depois de 19/12) | Teste real da parte B |
| 5 | Usuário | Decidir, na ponte (FIS-09), se o ERP vai receber o arquivo por esta rota (com token do ERP) ou por link temporário | Ponte, não esta spec |
