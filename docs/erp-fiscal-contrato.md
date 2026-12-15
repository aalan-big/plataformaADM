# Fiscal do ERP — o contrato das rotas antigas (`/erp/fiscal/*`)

O que o ERP instalado nas lojas manda e recebe do fiscal, **como ele lê hoje**. Extraído das gravações do legado (`apps/api/src/modulos/legado-erp/testes/contrato/fiscal/*.json`, 55 cenários com a Focus simulada) e conferido contra o adaptador do sistema novo (`apps/api/testes/fiscal-legado-erp-contrato.test.ts`). Quem emite por trás mudou (NotaBig no lugar da Focus); o formato, **não**. A [FIS-13](../.agent/specs/fiscal/completed/SPEC-13-PONTE-LEGADO-ERP-NFE-NOTABIG.md) fez a ponte e a [ADR-003](../.agent/docs/fiscal/adr/ADR-003-PONTE-LEGADO-ERP-DO-FISCAL-NFE-PELA-NOTABIG.md) registra as decisões.

> **Estado:** a ponte está **pronta e testada, mas desligada**: o nginx ainda manda `/erp/fiscal/` para o legado. A virada é do usuário e só depois das FIS-10, FIS-11 e FIS-12 (roteiro em [`infra/nginx/README.md`](../infra/nginx/README.md)).

## 1. Regras comuns

- **Autenticação:** `Authorization: Bearer <token da licença>` (RS256). `X-ERP-Versao` é opcional. Sem token: `401`.
- **Formato:** sem envelope `{ data }`. `POST` responde **201**, `GET` responde **200**.
- **Erro:** `{ "statusCode": 4xx, "path": "/erp/fiscal/...", "message": "...", "codigo": "..."? , "detalhes": [...]? }`. O ERP ramifica pelo `codigo` quando existe e mostra a `message`.
- **Validação (400):** `message: "Estrutura JSON inválida"` e `detalhes: [{ campo, mensagem }]`. O `campo` é o caminho com pontos (`payload.items`, `emitente.cnpj`); vazio quando o próprio valor é o problema (ex.: `ref` na query). Nunca devolve o valor recebido.
- **Ordem das conferências:** token → máquina revogada (`401 LICENCA_HWID_REVOGADO`) → licença, módulo `NFE` e ficha → corpo → regra. Uma máquina trocada recebe `401` mesmo com o corpo errado.
- **O emitente é o da ficha da licença.** O ERP não escolhe CNPJ nem ambiente; o `emitente.cnpj` do `payload`, se vier, é só conferido.

## 2. Rotas de NF-e

| Rota | Entrada | Resposta |
|------|---------|----------|
| `POST /erp/fiscal/nfe/emitir` | `{ ref, payload }`; `payload` é o pedido da Focus (ao menos 1 item). Cabeçalhos opcionais: `X-Idempotency-Key` (8 a 200 caracteres), `X-Confirmar-Duplicidade: sim\|true\|1` | `ResultadoNota` (§3) |
| `GET /erp/fiscal/nfe/consultar?ref=` | `ref`: 1 a 50 caracteres `[A-Za-z0-9._-]` | `ResultadoNota` |
| `POST /erp/fiscal/nfe/cancelar` | `{ ref, justificativa }` (≥ 15 caracteres) | `ResultadoNota` com `status: "cancelado"` |
| `POST /erp/fiscal/nfe/inutilizar` | `{ serie, numero_inicial, numero_final, justificativa (≥ 15), ano?, uf }`, mais `X-Idempotency-Key` opcional | `ResultadoNota` da faixa |
| `POST /erp/fiscal/nfe/carta-correcao` | `{ ref, correcao }` (15 a 1000 caracteres) | Resposta da carta (§4) |
| `GET /erp/fiscal/nfe/arquivo/{assinatura}` | sem token (a assinatura autoriza) | os bytes do XML ou PDF |

### O que muda para o ERP (a lista inteira)

1. **`uf` passou a ser obrigatória na inutilização** (a NotaBig exige; a Focus a deduzia do CNPJ). Sem ela: `400`, `detalhes: [{ campo: "uf", mensagem: "A UF do emitente é obrigatória." }]`. **O ERP precisa mandar a UF do emitente em maiúsculas (ex.: `"CE"`).** É a única mudança de contrato.
2. **`numero` do `payload` é descartado.** Quem dá o número é a plataforma (contador por série); `serie` vale a do ERP, ou 1.
3. **`numero` e `serie` vêm preenchidos já com a nota `processando` ou rejeitada** (a Focus só os dava depois).
4. **`url_pdf` e `url_xml` são links assinados da própria plataforma** (`https://<o host que o ERP usou>/erp/fiscal/nfe/arquivo/<assinatura>`), válidos por **24 horas** e renovados a cada `consultar`. Baixam com um `GET` simples, sem token. Assinatura falsa ou vencida: `404`, sem dizer qual. Nota **cancelada** também tem os links.
5. **Notas emitidas pela Focus antes da virada respondem "não encontrada"** (`404 NOTA_NAO_ENCONTRADA_NA_EMISSORA`) na consulta, no cancelamento e na carta: nada é repassado ao legado. O ERP não deve reemitir só por isso: consultar o histórico próprio antes.
6. **NFC-e e NFS-e acabaram:** `* /erp/fiscal/nfce/*` e `* /erp/fiscal/nfse/*` respondem `501` `DOCUMENTO_NAO_SUPORTADO`.
7. `GET /erp/fiscal/franquia` e `GET /erp/fiscal/nfe/consumo` respondem `503 FRANQUIA_NAO_DISPONIVEL` até a FIS-10 (cotas arquivadas em 2026-12-15, sem data para voltar). O ERP deve tratar o `503` como "consumo indisponível" e seguir emitindo.
8. **Ambiente:** a plataforma emite só nos ambientes liberados na configuração (`FISCAL_AMBIENTES_LIBERADOS`). Depois da virada ela emite **só em produção** (ambiente `1`, FIS-11): uma ficha em homologação (ambiente `2`) recebe `409` com a mensagem "Esta plataforma não emite no ambiente 2 (homologação) agora. Ambientes liberados: 1 (produção)."

## 3. `ResultadoNota` (16 campos, todos sempre presentes)

```json
{ "status": "autorizado", "status_focus": "autorizado", "tipoDocumento": "NFE", "ambiente": 2, "ambienteNome": "Homologacao",
  "chave_acesso": "…", "protocolo": "…", "numero": 10, "serie": 1, "url_pdf": "https://…", "url_xml": "https://…",
  "qrcode": null, "url_consulta": null, "codigo_sefaz": 100, "mensagem_sefaz": "Autorizado o uso da NF-e", "erros": null }
```

| Situação da nota | `status` | `status_focus` |
|------------------|----------|----------------|
| autorizada | `autorizado` | `autorizado` |
| processando | `processando` | `processando_autorizacao` |
| cancelada | `cancelado` | `cancelado` |
| rejeitada pela Sefaz | `erro` | `erro_autorizacao` |
| denegada | `erro` | `denegado` |

A rejeição e a denegação **não são erro HTTP**: voltam `201` com `status: "erro"`, `codigo_sefaz` e `mensagem_sefaz`. `ambienteNome` é `Producao` ou `Homologacao` (sem acento). `qrcode` e `url_consulta` são sempre `null` (só existiam na NFC-e). `url_pdf` e `url_xml` só vêm com a nota autorizada ou cancelada.

**Inutilização:** o mesmo molde, com `protocolo`, `codigo_sefaz` (102) e `mensagem_sefaz`; `chave_acesso`, `numero`, `serie` e as URLs vêm `null`.

## 4. Carta de correção (formato próprio)

```json
{ "status": "autorizado", "status_focus": "autorizado", "tipoDocumento": "NFE", "ambiente": 2, "ambienteNome": "Homologacao",
  "numero_carta_correcao": 1, "protocolo": "…", "url_pdf": "https://…", "url_xml": "https://…", "codigo_sefaz": 135, "mensagem_sefaz": "Evento registrado e vinculado a NF-e" }
```

Carta **recusada pela Sefaz** também volta `201`: `status` e `status_focus` = `erro_autorizacao`, `numero_carta_correcao`, `protocolo` e as URLs `null`, e o `codigo_sefaz` da recusa (é ele que separa "rejeitada" de "nem chegou a transmitir").

## 5. Idempotência e duplicidade (emitir)

1. Com `X-Idempotency-Key`: a mesma chave com a mesma `ref` devolve **o resultado gravado**, sem chamar a emissora; a mesma chave para **outra** `ref` (ou outra operação) é `409` ("Esta chave de idempotência já foi usada para outra operação…").
2. A mesma venda (mesmo conteúdo; saem `data_*`, `numero`, `serie`, `ref`) com **outra `ref`** na última hora é `409 NOTA_DUPLICADA_SUSPEITA`. O operador confirma enviando `X-Confirmar-Duplicidade: sim`.
3. Reenviar a **mesma `ref`** devolve a nota existente (`ja_existia`), sem emitir de novo.

## 6. Configuração (não exigem o módulo `NFE`)

| Rota | Resposta |
|------|----------|
| `GET /erp/fiscal/config` | `{ configurado, cnpj, razaoSocial, inscricaoEstadual, ambiente, ambienteNome, tokenConfigurado, cscConfigurado, certificadoStatus, certificadoVencimento, pendencias[] }`. Lê só a ficha; **nunca chama a emissora**. Sem ficha: `configurado: false`, tudo `null`/`false`. A pendência do CSC deixou de existir; surgem "A emissão pela NotaBig não está configurada nesta plataforma." e "O ambiente de produção ainda não está liberado nesta plataforma." |
| `POST /erp/fiscal/certificado` `{ arquivo_base64, senha }` | `{ status: "ATIVO", habilitado: true, cnpj, valido_ate, mensagem }`. Envia o `.pfx` ao cofre da emissora **no CNPJ da ficha**. Sem ficha: `404 SEM_CONFIGURACAO_FISCAL`. Plataforma sem acesso à emissora: `501 PLATAFORMA_SEM_TOKEN_DA_CONTA` |
| `POST /erp/fiscal/ativacao` `{ emitente, email?, telefone?, arquivo_base64, senha }` | `{ status: "ATIVO", habilitado: true, empresa: "CRIADA"\|"ATUALIZADA", cnpj, valido_ate, ambiente, ambienteNome, tokenConfigurado, cscConfigurado, nfse: null, nfse_exige_login: false, mensagem }`. Só cria a ficha se a licença tem o módulo `NFE`; a ficha nova nasce em **produção (`ambiente: 1`)**, que a plataforma ainda não libera. `nfse_*`, `email` e `telefone` são ignorados |
| `POST /erp/fiscal/csc` | `501 DOCUMENTO_NAO_SUPORTADO` (o CSC é só da NFC-e); o corpo é validado antes, como no legado |

Erros da ativação: `400 EMITENTE_SEM_CNPJ`, `409 CNPJ_DE_OUTRO_CLIENTE`, `422 CNPJ_DIVERGENTE` (CNPJ diferente do da ficha), `422 EMISSORA_RECUSOU` (a emissora recusou o certificado), `404 SEM_CONFIGURACAO_FISCAL` (licença sem ficha e sem o módulo).

## 7. Erros que o ERP pode receber

| Status | `codigo` | Quando |
|--------|----------|--------|
| 400 | — (`Estrutura JSON inválida`) | corpo, query ou cabeçalho fora do formato |
| 400 | — | `emitente.cnpj` do `payload` diferente do da ficha |
| 401 | `LICENCA_HWID_REVOGADO` | máquina que não é mais o servidor da licença |
| 403 | — | licença sem o módulo `NFE`, suspensa ou vencida |
| 404 | `SEM_CONFIGURACAO_FISCAL` | licença sem ficha fiscal |
| 404 | `LICENCA_NAO_ENCONTRADA` | licença do token não existe |
| 404 | `NOTA_NAO_ENCONTRADA_NA_EMISSORA` | a emissora não conhece a `ref` (**só** este motivo usa este código) |
| 409 | `NOTA_DUPLICADA_SUSPEITA` | a mesma venda com outra `ref` |
| 409 | — | chave de idempotência de outra operação; numeração sem semente; faixa com nota emitida; ambiente não liberado |
| 422 | `requisicao_invalida` | a emissora recusou o pedido antes da Sefaz (mensagem do campo) ou o cancelamento/carta (`Nota fiscal nao autorizada`) |
| 429 | — | muitos pedidos à emissora |
| 501 | `DOCUMENTO_NAO_SUPORTADO`, `PLATAFORMA_SEM_TOKEN_DA_CONTA` | NFC-e/NFS-e/CSC; plataforma sem acesso à emissora |
| 503 | — / `FRANQUIA_NAO_DISPONIVEL` | emissora fora do ar (na emissão: repita com a **mesma `ref`**, a nota não sai duas vezes); franquia ainda não disponível |

Nenhum código do sistema novo (`NOTABIG_*`, `NUMERACAO_*`, ...) chega ao ERP: o que não tem código antigo vai só com o status e a mensagem.
