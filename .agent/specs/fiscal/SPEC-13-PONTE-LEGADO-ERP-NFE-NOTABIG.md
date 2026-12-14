# Fiscal 13 — Ponte `legado-erp` da NF-e: as rotas antigas `/erp/fiscal/nfe/*` emitindo pela NotaBig

| Campo        | Valor |
|--------------|-------|
| Status       | Backlog (2026-12-14; **depende de aceitar a [ADR-003](../../docs/fiscal/adr/ADR-003-PONTE-LEGADO-ERP-DO-FISCAL-NFE-PELA-NOTABIG.md)** e de responder as perguntas Q-1 a Q-5 da §11) |
| Lugar        | Sistema novo (`apps/api/src/modulos/legado-erp/fiscal/` + `apps/api/src/modulos/fiscal/`), com migração no schema `fiscal`. **Nada** no legado |
| Fase         | 3 · Fiscal, ponte (ADR-003, que muda a decisão 2.2 da [ADR-001](../../docs/fiscal/adr/ADR-001-CONSTRUIR-ANTES-DAS-FASES-1-E-2.md)) |
| Dependências | FIS-01 a FIS-07 e FIS-09 (concluídas); testes de contrato (PLAT-07); backup BKP-05 (o adaptador que serve de modelo). Para o teste real: janela da NotaBig até 2026-12-19 |
| Bloqueia     | FIS-10 (cota e franquia na NotaBig), FIS-11 (produção), FIS-12 (virada da Focus) |
| Referência   | [ADR-003](../../docs/fiscal/adr/ADR-003-PONTE-LEGADO-ERP-DO-FISCAL-NFE-PELA-NOTABIG.md); [`api-contract`](../../rules/api-contract.md) §8; [`strangler-migration`](../../rules/strangler-migration.md) §2, §3, §6; skill `strangler`; [`docs/fiscal-v2/01`](../../../docs/fiscal-v2/01-rotas-por-documento.md) §9; [`docs/fiscal-v2/02`](../../../docs/fiscal-v2/02-planejamento-nfe-mvp.md) §2.4; [`docs/erp-v2-padrao.md`](../../../docs/erp-v2-padrao.md); adaptador de modelo `apps/api/src/modulos/legado-erp/backup/` |

## 1. Objetivo

Hoje o ERP chama `POST /erp/fiscal/nfe/emitir` e as outras quatro rotas de NF-e, e o legado emite pela Focus. Esta spec cria o **adaptador `legado-erp` da NF-e**: ele atende essas **mesmas** rotas, no **mesmo formato** (pedido da Focus entrando, `ResultadoNota` saindo), mas emite pela **NotaBig**, usando os casos de uso que já existem (FIS-03 a FIS-07).

Como o nginx escolhe pelo caminho e não pela loja, a ponte escolhe o provedor **por loja** (ADR-003): loja `FOCUS` (padrão) tem a chamada **repassada ao legado, sem alteração**; loja `NOTABIG` emite pela NotaBig. Assim cada loja pode ser testada, ligada e desligada sozinha.

Em uma frase: **o ERP não muda; a plataforma decide, por loja, se a nota sai pela Focus (como hoje) ou pela NotaBig.**

## 2. Escopo

**Dentro do escopo**
- As 5 rotas antigas de NF-e (§4.1), no formato antigo, para lojas em `NOTABIG`; e o **repasse sem alteração** ao legado para lojas em `FOCUS`.
- Tradução do pedido da Focus para o da NotaBig e da resposta da NotaBig para o `ResultadoNota`; tradução dos erros.
- Escolha do provedor por loja: tabela `fiscal.provedor_da_loja` e rotas de admin `GET/PUT /v2/fiscal/provedores/{licencaId}` (§4.3).
- O que o ERP já espera e a NotaBig não faz sozinha: **idempotência por `X-Idempotency-Key`**, **duplicidade suspeita** (`X-Confirmar-Duplicidade`) e **URL de arquivo** (`url_pdf`, `url_xml`).
- Testes de contrato (gravados do legado, com a Focus simulada) conferidos contra o adaptador.

**Fora do escopo** (registrado)
- **NFC-e** (`/erp/fiscal/nfce/*`) e **NFS-e** (`/erp/fiscal/nfse/*`): continuam no legado, pela Focus (decisão do usuário, 2026-12-14). NFC-e é a FIS-08.
- **`/erp/fiscal/nfe/consumo`, `/config`, `/franquia`, `/certificado`, `/ativacao`, `/csc`**: continuam no legado. O certificado da loja na NotaBig continua só pelo admin (`/v2/fiscal/certificados`, Q-3 da FIS-09).
- **Produção** (`ambiente: 1`), **cota, franquia, excedente e `emissao_log`** na NotaBig: FIS-10 e FIS-11 (ADR-001, decisão 3).
- **Semente da numeração** a partir da última nota da Focus: FIS-12. Nesta fase o admin semeia à mão (`PUT /v2/fiscal/numeracao/{cnpj}`) antes de ligar uma loja.
- **Virada no nginx** e **remoção do fiscal do legado**: decisão e execução do usuário (§8).
- **Mudar o ERP, o legado, o nginx ou o `.env`**.

## 3. Arquivos afetados

| Arquivo | Ação | O quê |
|---------|------|-------|
| `apps/api/src/modulos/legado-erp/fiscal/nfe-legado.controller.ts` | criar | As 5 rotas `/erp/fiscal/nfe/*`: valida o corpo como o legado, escolhe o provedor, chama o caso de uso e devolve o formato antigo |
| `apps/api/src/modulos/legado-erp/fiscal/arquivo-legado.controller.ts` | criar | `GET /erp/fiscal/nfe/arquivo/{assinatura}`: entrega XML ou DANFE por URL assinada (§6.6) |
| `apps/api/src/modulos/legado-erp/fiscal/esquemas-do-legado.ts` | criar | **Cópia** dos schemas Zod do legado (`refNotaSchema`, `chaveIdempotenciaSchema`, `emitirNotaSchema`, `cancelarNotaSchema`, `inutilizarSchema`, `cartaCorrecaoSchema`), conferida por teste contra os originais (aprendizado `_arquitetura`: o `apps/api` compilado não carrega `@startbig/schemas`) |
| `apps/api/src/modulos/legado-erp/fiscal/traduzir-pedido.ts` | criar | Pedido da Focus → pedido da NotaBig (§6.2) |
| `apps/api/src/modulos/legado-erp/fiscal/traduzir-para-erp.ts` | criar | Nota da NotaBig → `ResultadoNota`; erros → formato antigo (§6.3) |
| `apps/api/src/modulos/legado-erp/fiscal/repasse-ao-legado.ts` | criar | Repassa a chamada, sem alteração, ao legado por HTTP (§6.5) |
| `apps/api/src/modulos/legado-erp/legado-erp.module.ts` | alterar | Registra os controllers e as peças novas |
| `apps/api/src/modulos/fiscal/dominio/provedor.ts` | criar | `Provedor = 'FOCUS' \| 'NOTABIG'` e a regra "quem atende cada operação" (§6.1) |
| `apps/api/src/modulos/fiscal/dominio/assinatura-da-nota.ts` | criar | A regra pura de quais campos do pedido entram na assinatura da nota (§6.4). O hash (`node:crypto`) fica na aplicação (aprendizado `fiscal/learn/2026-12-13`) |
| `apps/api/src/modulos/fiscal/dominio/erros.ts` | alterar | Códigos novos (§4.4) |
| `apps/api/src/modulos/fiscal/aplicacao/portas/provedores-das-lojas.ts`, `idempotencia-do-erp.ts`, `assinaturas-das-notas.ts` | criar | As três portas novas |
| `apps/api/src/modulos/fiscal/aplicacao/escolher-provedor.ts` | criar | Caso de uso: loja + operação + `ref` → quem atende |
| `apps/api/src/modulos/fiscal/aplicacao/emitir-para-o-erp-antigo.ts` | criar | Caso de uso: idempotência + duplicidade + `EmitirNota`; devolve a **nota** também na rejeição da Sefaz |
| `apps/api/src/modulos/fiscal/aplicacao/definir-provedor.ts` | criar | Caso de uso do `PUT` de admin (§4.3) |
| `apps/api/src/modulos/fiscal/aplicacao/hash-da-assinatura.ts` | criar | sha256 da assinatura (usa `node:crypto`, por isso fora do domínio) |
| `apps/api/src/modulos/fiscal/aplicacao/assinar-url-de-arquivo.ts` | criar | Gera e confere a URL assinada (HMAC, usa `node:crypto`) |
| `apps/api/src/modulos/fiscal/infra/prisma/provedores-das-lojas-prisma.ts`, `idempotencia-do-erp-prisma.ts`, `assinaturas-das-notas-prisma.ts` | criar | Implementações das portas (Prisma, schema `fiscal`) |
| `apps/api/prisma/schema.prisma` + `apps/api/prisma/migrations/<data>_ponte_do_erp/` | alterar / criar | Models `ProvedorDaLoja`, `IdempotenciaDoErp`, `AssinaturaDaNota` (§5). Skill `migration` |
| `apps/api/src/modulos/fiscal/http/provedores.controller.ts`, `esquemas.ts` | criar / alterar | Rotas de admin do §4.3 e os esquemas dela |
| `apps/api/src/modulos/fiscal/fiscal.module.ts`, `index.ts` | alterar | Registra as peças; o `index.ts` exporta **só** o que o `legado-erp` usa (casos de uso, tipos e o guard) |
| `apps/api/src/plataforma/config/configuracao.ts`, `apps/api/.env.example` | alterar | `FISCAL_LEGADO_URL` e `FISCAL_URL_ASSINADA_SEGREDO` (§5.2). **Só os nomes** no `.env.example`; nenhum `.env` real é tocado |
| `apps/api/src/modulos/legado-erp/testes/contrato/fiscal/**` | criar | Gravações do legado (Focus simulada) e conferência contra o legado e contra o adaptador |
| `apps/api/src/modulos/fiscal/testes/**`, `legado-erp/testes/**` | criar | Casos da §10 |
| `apps/api/openapi.json` | regenerar | Só as rotas de admin do §4.3 entram (as rotas antigas não entram no OpenAPI do `/v2`), no mesmo commit |
| `docs/erp-fiscal-contrato.md` | criar | O contrato antigo das 5 rotas, **como o ERP o lê**, extraído das gravações (hoje não existe documento) |
| `.agent/docs/fiscal/CHANGELOG.md`, `SUMMARY.md`; `.agent/docs/_arquitetura/SUMMARY.md`; `docs/erp-portas-de-entrada.md`; `infra/nginx/README.md` | alterar | Documentação (skill `doc` §7); o `infra/nginx/README.md` ganha **só o roteiro** de virada e de volta (nenhum arquivo `.conf` muda) |

**Não muda:** `apps/server` (legado), `packages/database`, `prisma/schema.prisma` do legado, o schema `public`, `infra/nginx/*.conf`, qualquer `.env`, nenhum caso de uso das FIS-03 a FIS-09 (a ponte os **chama**), nenhuma rota `/v2` já publicada.

## 4. Contrato

### 4.1. As rotas antigas atendidas (formato do legado, sem `{ data }`)

Todas: `@RotaDoErpLegada()` (token RS256; `X-ERP-Versao` opcional) e `@FormatoLegado()` (erro no formato antigo). `POST` responde **201** (o legado não troca o status do Nest), `GET` responde 200.

| Rota | Corpo / query | Cabeçalhos | Resposta |
|------|---------------|------------|----------|
| `POST /erp/fiscal/nfe/emitir` | `{ ref, payload }` (`payload` = pedido da Focus; `payload.items` com ao menos 1 item) | `X-Idempotency-Key` (opcional, 8 a 200 caracteres), `X-Confirmar-Duplicidade: sim\|true\|1` | `ResultadoNota` (§4.2) |
| `GET /erp/fiscal/nfe/consultar?ref=` | `ref`: 1 a 50, `[A-Za-z0-9._-]` | | `ResultadoNota` |
| `POST /erp/fiscal/nfe/cancelar` | `{ ref, justificativa }` (justificativa ≥ 15 após `trim`) | | `ResultadoNota` |
| `POST /erp/fiscal/nfe/inutilizar` | `{ serie, numero_inicial, numero_final, justificativa, ano? }` (**sem** `ref` e **sem** `cnpj`) | `X-Idempotency-Key` | `ResultadoNota` (faixa) |
| `POST /erp/fiscal/nfe/carta-correcao` | `{ ref, correcao }` (15 a 1000 após `trim`) | | Resposta da carta (§4.2) |

Pedido inválido: **400**, mesmos campos e mensagens do legado (`{ erro: 'Estrutura JSON inválida', detalhes: [{ campo, mensagem }] }`, via `validarComoOLegado`). A forma exata sai da gravação (§7, passo 1), não de suposição.

### 4.2. A resposta (`ResultadoNota`, os 16 campos do legado, **todos sempre presentes**)

```json
{ "status": "autorizado", "status_focus": "autorizado", "tipoDocumento": "NFE", "ambiente": 2, "ambienteNome": "Homologacao",
  "chave_acesso": "23261211222333000181550010000000011341069524", "protocolo": "323260000000001", "numero": 10, "serie": 1,
  "url_pdf": "https://api.startbig.com.br/erp/fiscal/nfe/arquivo/<assinatura>", "url_xml": "https://api.startbig.com.br/erp/fiscal/nfe/arquivo/<assinatura>",
  "qrcode": null, "url_consulta": null, "codigo_sefaz": 100, "mensagem_sefaz": "Autorizado o uso da NF-e", "erros": null }
```

| Campo | Vem de |
|-------|--------|
| `status` | `AUTORIZADA`→`autorizado`; `PROCESSANDO`→`processando`; `CANCELADA`→`cancelado`; `REJEITADA` e `DENEGADA`→`erro` (os quatro valores que o ERP lê) |
| `status_focus` | Os **nomes da Focus**, para o ERP não perceber a troca: `AUTORIZADA`→`autorizado`; `PROCESSANDO`→`processando_autorizacao`; `CANCELADA`→`cancelado`; `REJEITADA`→`erro_autorizacao`; `DENEGADA`→`denegado` (D-6, resolve a PE12 do `08`) |
| `tipoDocumento` | Sempre `"NFE"` |
| `ambiente`, `ambienteNome` | Da nota; `1`→`"Producao"`, `2`→`"Homologacao"` (sem acento, como o legado) |
| `chave_acesso`, `protocolo`, `numero`, `serie` | Da nota (`numero` e `serie` como número; `null` se ausente) |
| `url_pdf`, `url_xml` | URL assinada (§6.6) quando a nota está `AUTORIZADA` ou `CANCELADA`; senão `null` |
| `qrcode`, `url_consulta` | Sempre `null` (só existem na NFC-e) |
| `codigo_sefaz` | `codigoSefaz` convertido para número (`null` se não for numérico) |
| `mensagem_sefaz` | `motivo` |
| `erros` | `null` |

**Carta de correção** (`carta-correcao`) devolve o formato próprio do legado, **não** o `ResultadoNota`: `status` (`autorizado` ou `erro_autorizacao`), `status_focus`, `tipoDocumento: "NFE"`, `ambiente`, `ambienteNome`, `numero_carta_correcao`, `protocolo`, `url_pdf`, `url_xml` (os da **carta**), `codigo_sefaz`, `mensagem_sefaz`. A regra que o ERP usa (`codigo_sefaz` só existe quando a Sefaz respondeu) vale igual.

### 4.3. Rotas novas de admin (`/v2`, `@RotaDoAdmin()`, formato `{ data }`)

| Rota | Sucesso | O que faz |
|------|---------|-----------|
| `GET /v2/fiscal/provedores/{licencaId}` | 200 | `{ licencaId, provedor, atualizadoEm }` (`FOCUS` se a loja nunca foi configurada) |
| `PUT /v2/fiscal/provedores/{licencaId}` | 200 | Corpo `{ provedor: "FOCUS" \| "NOTABIG" }`. Para `NOTABIG`, confere (nesta ordem): a licença existe; direito fiscal (`exigirDireitoFiscal`, com módulo); a ficha está num ambiente liberado; o segredo das URLs está configurado; a numeração da série 1, modelo 55, ambiente da ficha **foi semeada** (senão a primeira emissão daria `NUMERACAO_NAO_INICIADA`). Para `FOCUS`, não confere nada (sempre se pode voltar) |

### 4.4. Erros: do sistema novo para o formato antigo

O formato antigo é `{ statusCode, path, message, codigo?, ... }` (`@FormatoLegado()`). A coluna "Legado" é o que o ERP já recebe; **a gravação (§7, passo 1) confirma cada linha antes de implementar**. Linha que a gravação desmentir muda aqui, por nota de revisão, antes do código.

| Situação | Erro do sistema novo | O que o ERP recebe (legado) |
|----------|----------------------|------------------------------|
| Sefaz **rejeitou** a nota | `NOTA_REJEITADA_PELA_SEFAZ` / `NUMERO_JA_USADO` / `NUMERO_INUTILIZADO` | **200** com `ResultadoNota` `status: "erro"`, `status_focus: "erro_autorizacao"`, `codigo_sefaz` e `mensagem_sefaz` (a Focus aceita e a Sefaz recusa; não é erro HTTP). O caso de uso `EmitirParaOErpAntigo` devolve a nota registrada nestes casos |
| Sefaz **denegou** | `NOTA_DENEGADA_PELA_SEFAZ` | 200 com `status: "erro"`, `status_focus: "denegado"` |
| Nota recusada **antes** da Sefaz (conferência) | `NOTA_RECUSADA_NA_CONTA` / `_NAS_REGRAS` / `_NA_CONFERENCIA` | O erro de validação da Focus (4xx com `codigo` e `mensagem`), como gravado |
| Licença sem módulo `NFE`, suspensa, vencida | `MODULO_FISCAL_NAO_CONTRATADO`, `LICENCA_<STATUS>` | **403**, mensagem do legado: "Sua licença não inclui o módulo NFE. Fale com o suporte para contratá-lo." (e a do status, no estilo do backup) |
| Máquina revogada | `LICENCA_HWID_REVOGADO` | 401, igual ao legado e ao backup |
| Sem ficha fiscal | `EMPRESA_FISCAL_NAO_CONFIGURADA` | **404** `SEM_CONFIGURACAO_FISCAL`, "Empresa não possui configuração fiscal ativa." |
| Licença não encontrada | `FISCAL_LICENCA_NAO_ENCONTRADA` | **404** `LICENCA_NAO_ENCONTRADA`, "Licença não encontrada no servidor." |
| CNPJ do `payload` diferente da ficha | `CNPJ_DIFERENTE_DA_LICENCA` | **400** "O CNPJ do emitente não corresponde à configuração fiscal desta licença." |
| Consulta de ref inexistente | `NOTA_NAO_ENCONTRADA` | **404** com `codigo: "NOTA_NAO_ENCONTRADA_NA_EMISSORA"` e `ref`. **Só este código** autoriza o ERP a concluir que a nota não chegou à emissora (comentário do legado, `fiscal-emissao.service.ts`): nunca devolver 404 igual para outro motivo |
| NotaBig fora do ar / sem resposta / timeout | `NOTABIG_*` (503) | **503** "Não foi possível confirmar... Nenhuma nota foi emitida — tente novamente em instantes." (na emissão, quando não se sabe se a ref existe, o legado também devolve 503) |
| Ambiente da ficha não liberado | `AMBIENTE_NAO_LIBERADO` | **409**, texto do erro novo (não existe equivalente no legado) |
| Chave de idempotência reapresentada para outra operação | — (novo, §6.4) | **409** "Esta chave de idempotência já foi usada para outra operação. Gere uma chave nova — repetir a anterior devolveria o resultado da operação errada." |
| Duplicidade suspeita | — (novo, §6.4) | **409** `NOTA_DUPLICADA_SUSPEITA`, com `refAnterior` e a mensagem do legado |
| Cancelamento fora do prazo etc. | `PRAZO_DE_CANCELAMENTO_ENCERRADO`, `CANCELAMENTO_RECUSADO_PELA_SEFAZ`... | O formato do legado para a recusa do cancelamento (da gravação) |
| Qualquer erro do `ErroDeNegocio` sem linha acima | — | **Nunca** vaza o código do sistema novo ao ERP: vira o 4xx/5xx mais próximo **e** é registrado como lacuna (teste 28) |

Códigos **novos** do sistema novo (só no admin e no log; **nunca** ao ERP): `URL_ASSINADA_NAO_CONFIGURADA` (503). As rotas de admin reaproveitam os da FIS-09 (`LICENCA_<STATUS>`, `MODULO_FISCAL_NAO_CONTRATADO`, `EMPRESA_FISCAL_NAO_CONFIGURADA`) e da FIS-07 (`AMBIENTE_NAO_LIBERADO`, `NUMERACAO_NAO_INICIADA`).

## 5. Dados, configuração e eventos

### 5.1. Migração (schema `fiscal`, skill `migration`; **nada no `public`**)

| Model / tabela | Colunas | Para quê |
|----------------|---------|----------|
| `ProvedorDaLoja` / `fiscal.provedor_da_loja` | `licencaId` (PK, texto), `provedor` (`FOCUS`\|`NOTABIG`, padrão `FOCUS`), `atualizadoEm`, `atualizadoPor` | Qual provedor atende a loja |
| `IdempotenciaDoErp` / `fiscal.idempotencia_do_erp` | `licencaId`, `chave`, `operacao` (`EMISSAO`\|`INUTILIZACAO`), `ref` (texto, a `ref` ou a faixa), `resultado` (JSON, o `ResultadoNota`), `criadaEm`; PK (`licencaId`, `chave`) | A segunda trava do ERP (`X-Idempotency-Key`) |
| `AssinaturaDaNota` / `fiscal.assinatura_da_nota` | `id`, `licencaId`, `assinatura` (sha256), `ref`, `ambiente`, `criadaEm`; índice (`licencaId`, `assinatura`, `criadaEm`) | Duplicidade suspeita (janela de 1 hora) |

Nenhuma escrita no `public`. As tabelas `public.idempotencia_fiscal` e `public.emissao_log` do legado **não** são lidas nem escritas.

### 5.2. Variáveis de ambiente (nomes no `.env.example`; valores nunca)

| Variável | Padrão | Regra |
|----------|--------|-------|
| `FISCAL_LEGADO_URL` | `http://127.0.0.1:3001` | Onde está o legado, para o repasse (§6.5). Tem de ser `http`/`https` |
| `FISCAL_URL_ASSINADA_SEGREDO` | — | Segredo das URLs de arquivo (§6.6). Opcional na configuração, mas **mínimo de 32 caracteres** se vier (senão a API não sobe). Vazio: o `PUT ... NOTABIG` recusa (503 `URL_ASSINADA_NAO_CONFIGURADA`) e a emissão de loja `NOTABIG` também, antes de chamar a NotaBig |

### 5.3. Eventos

Nenhum publicado ou escutado. A ponte lê a licença e a ficha pelo adaptador da FIS-09 (`LicencasDoFiscal`), sem tabela nova do legado.

## 6. Especificação técnica

### 6.1. Escolha do provedor (`dominio/provedor.ts` + `aplicacao/escolher-provedor.ts`)

```ts
// Quem atende uma operação da ponte. Regra pura (sem banco, sem Nest).
export type Provedor = 'FOCUS' | 'NOTABIG'
export type Operacao = 'EMITIR' | 'INUTILIZAR' | 'CONSULTAR' | 'CANCELAR' | 'CARTA'

// "provedorDaLoja": o que está em fiscal.provedor_da_loja (FOCUS se não houver linha).
// "notaDaNotabig": a ref existe em fiscal.nota para o CNPJ desta licença?
export function quemAtende(operacao: Operacao, provedorDaLoja: Provedor, notaDaNotabig: boolean): Provedor {
  // Emitir e inutilizar seguem a escolha ATUAL da loja: são operações novas.
  if (operacao === 'EMITIR' || operacao === 'INUTILIZAR') return provedorDaLoja
  // Consultar, cancelar e corrigir seguem QUEM EMITIU a nota (decisão 4 da ADR-003): assim,
  // voltar uma loja para FOCUS não deixa as notas dela na NotaBig sem consulta nem cancelamento.
  if (notaDaNotabig) return 'NOTABIG'
  return 'FOCUS'
}
```

Notas: uma loja `NOTABIG` consultando uma `ref` que **não** está em `fiscal.nota` recebe o repasse ao legado também (pode ser uma nota antiga da Focus, de antes da troca). O legado responde o que sempre respondeu (inclusive o 404 `NOTA_NAO_ENCONTRADA_NA_EMISSORA`).

### 6.2. Tradução do pedido (`legado-erp/fiscal/traduzir-pedido.ts`)

Entrada: `{ ref, payload }` da Focus + a ficha (`cnpj`, `ambiente`). Saída: o `PedidoDeNota` da NotaBig (o mesmo tipo do `POST /v2/fiscal/nfe`).

```ts
// Traduz o pedido que o ERP monta para a Focus no pedido da NotaBig.
// A NotaBig aceita "o mesmo pedido da Focus, mais ambiente" (PedidoNota do OpenAPI): quase tudo passa como veio.
export function traduzirPedido(ref: string, payload: Record<string, unknown>, ficha: { ambiente: number }): PedidoDeNota {
  // "numero" do ERP é IGNORADO: a plataforma dá o próximo da série (U2, D-7 da FIS-09). O descarte vai para o log, sem o valor.
  const { numero: _ignorado, ...resto } = payload
  return {
    ...resto,                         // todo o resto passa SEM alteração (nada é descartado em silêncio)
    ref,
    ambiente: ficha.ambiente,         // o ambiente é da FICHA, nunca do ERP (o payload da Focus nem tem este campo)
    modelo: 55,                       // esta ponte só atende NF-e
    serie: Number(payload.serie ?? 1), // a série vem do ERP se ele mandar; senão, 1 (padrão da Focus)
  } as PedidoDeNota
}
```

Regras: (a) o `emitente.cnpj` do `payload`, se vier, é conferido contra a ficha **antes** de qualquer chamada (400 do §4.4); se não vier, a ponte **preenche** com o CNPJ da ficha (a Focus também preenche pelo token). (b) Nenhum campo do `payload` é apagado nem renomeado nesta spec: a **lista de campos do ERP que a NotaBig recusa** só sai do teste real (pergunta N8 à NotaBig); cada diferença achada vira uma linha nesta tradução, com teste, por nota de revisão. (c) `valor` com mais casas que a NotaBig aceita volta 422 da NotaBig e vira o erro de validação do §4.4, nunca arredondado.

### 6.3. Tradução da resposta e dos erros (`traduzir-para-erp.ts`)

Funções **puras**: `paraResultadoNota(nota, ambiente, urls)`, `paraRespostaDaCarta(...)`, `paraErroAntigo(erro)`. A tabela do §4.2 é a regra; a do §4.4 é a dos erros. Toda `ErroDeNegocio` passa por `paraErroAntigo`; a que não tem linha na tabela vira o status mais próximo pelo `tipo` **e** grava um aviso no log com o código (teste 28 prova que nenhum código do sistema novo chega ao ERP sem tradução).

### 6.4. Idempotência e duplicidade (`aplicacao/emitir-para-o-erp-antigo.ts`)

Ordem exata (a do legado, `fiscal-emissao.service.ts`):

1. **Idempotência** (se veio `X-Idempotency-Key`): se a chave existe para a licença: mesma operação e mesma `ref` → devolve o `resultado` gravado (**antes de tudo**, até da duplicidade); outra operação ou `ref` → 409 do §4.4.
2. **CNPJ** do `payload` contra a ficha (§6.2a).
3. **Duplicidade suspeita**: a assinatura (`sha256` de `licencaId|NFE|<payload normalizado>`; saem da normalização os campos `data_*`, `numero`, `serie` e `ref`, e as chaves entram em ordem alfabética: **a mesma regra do legado**, para a mesma venda dar o mesmo hash) é procurada em `fiscal.assinatura_da_nota` da licença, no mesmo ambiente, com `ref` diferente e `criadaEm` na última hora. Achou e **não** veio `X-Confirmar-Duplicidade` (`sim`, `true` ou `1`) nem a `ref` já era conhecida (reenvio) → 409 `NOTA_DUPLICADA_SUSPEITA`.
4. `EmitirNota` (FIS-04/07). Rejeição da Sefaz: devolve a nota registrada, não o erro (§4.4).
5. Se a nota foi aceita (`AUTORIZADA` ou `PROCESSANDO`): grava a assinatura. Grava a idempotência (qualquer resultado, como o legado).

Concorrência: a chave `(licencaId, chave)` é única; duas chamadas simultâneas com a mesma chave: a perdedora relê e devolve o resultado da vencedora (ou 409 se for outra operação).

### 6.5. Repasse ao legado (`repasse-ao-legado.ts`)

Para loja `FOCUS` (ou nota que não é da NotaBig): reenviar **método, caminho, query, corpo (bytes) e os cabeçalhos** `Authorization`, `Content-Type`, `X-ERP-Versao`, `X-Idempotency-Key`, `X-Confirmar-Duplicidade` para `FISCAL_LEGADO_URL` + o mesmo caminho, com `fetch` do Node (nenhuma dependência nova), tempo máximo de 60 s, **sem seguir redirecionamento**; devolver **status, `Content-Type` e corpo exatamente como vierem**. Sem `Authorization` o repasse não acontece (o guard global já recusou). Falha de rede/tempo esgotado → 503 no formato antigo, sem nunca inventar um 200. O repasse **nunca** loga corpo nem `Authorization`. A rota repassada para o legado leva também o `X-Request-Id`.

### 6.6. URL de arquivo (`url_pdf`, `url_xml`)

A Focus devolve URLs **públicas**; os arquivos da NotaBig só saem com o token dela (que não sai do servidor). Para o ERP continuar baixando como hoje (um `GET` sem ensinar nada novo ao ERP):

- `url_xml` e `url_pdf` são `https://<host>/erp/fiscal/nfe/arquivo/<assinatura>`, onde `<assinatura>` = `base64url(JSON{licencaId, ref, tipo: "xml"|"danfe", expiraEm})` + `.` + `HMAC-SHA256(segredo)`; **validade de 24 h** (renova a cada `consultar`).
- `GET /erp/fiscal/nfe/arquivo/{assinatura}` (`@RotaPublica`, `@FormatoLegado`): confere o HMAC (comparação em tempo constante) e a validade, e entrega os bytes pelo `BaixarArquivo` (FIS-06), sem envelope, com os cabeçalhos da FIS-06 (`no-store`, `nosniff`). Assinatura inválida ou vencida → 404 sem dizer qual (sem pista).
- O endereço (protocolo e host) vem da própria requisição (`req.protocol` e `req.get('host')`, atrás do nginx com `trust proxy`). Se o time preferir um domínio fixo, é a Q-5.

> Se o time do ERP confirmar que o ERP **já** baixa com `Authorization`, a URL pode apontar direto para `/v2/erp/fiscal/nfe/{ref}/danfe` (FIS-09), e esta seção cai (Q-3).

### 6.7. Casos de uso e ligação

`EmitirParaOErpAntigo`, `EscolherProvedor` e `DefinirProvedor` entram no `index.ts` do fiscal (a ponte só importa **pelo `index.ts`**). Para `consultar`, `cancelar`, `carta` e `inutilizar`, a ponte chama `ConsultarNota`, `CancelarNota`, `CorrigirNota` e `InutilizarNumeros` (FIS-04, 05, 07), com `quem` = id da licença (D-5 da FIS-09) e CNPJ/ambiente da ficha. Guards da ponte: o guard global (token) → `ErpFiscalGuard` (FIS-09; máquina revogada e direitos) **só quando o provedor é `NOTABIG`**; para o repasse, a ponte **não** aplica regra de licença (quem decide é o legado, com as regras dele).

## 7. Ordem de implementação (skill `strangler`)

1. **Gravar o contrato do legado** (testes de contrato; a Focus simulada; nenhuma chave real): os cenários do §10.A. É o **primeiro** passo e **bloqueia os outros**: as gravações confirmam o §4.4 e o §4.2.
2. Domínio e casos de uso (§6.1, §6.4), com as portas em memória.
3. Migração e adaptadores Prisma.
4. Rotas de admin do §4.3.
5. Tradução (§6.2 e §6.3) e o repasse (§6.5).
6. O adaptador `legado-erp` (controllers) e a URL assinada (§6.6).
7. Contratos verdes contra o adaptador (§10.A) e o roteiro de virada e de volta em `infra/nginx/README.md` (**nenhum `.conf` muda**).

## 8. Virada e volta (do usuário; nada disto é feito pelo agente)

- **Pré-requisitos da virada** (`strangler-migration` §2 e ADR-001 §2.2): contratos verdes contra o adaptador; Portão A (ERP mandando `X-ERP-Versao`); aceite da pergunta Q-2 (a fase 2 é dispensada?).
- **Roteiro:** (1) `FISCAL_LEGADO_URL` e `FISCAL_URL_ASSINADA_SEGREDO` no `.env` do `apps/api` na VPS; (2) deploy; (3) conferir `GET /v2/saude`; (4) virar no nginx **só os 5 caminhos** `/erp/fiscal/nfe/{emitir,consultar,cancelar,inutilizar,carta-correcao}` e `/erp/fiscal/nfe/arquivo/` para o `api-nova` (todas as lojas estão em `FOCUS`: o repasse faz o resto, o comportamento não muda); (5) observar uma semana (5xx, p95, versões do ERP) comparando com a semana anterior; (6) só então, **uma loja de teste** em homologação: semear a numeração, `PUT /v2/fiscal/provedores/{licencaId}` → `NOTABIG`.
- **Volta:** por loja, `PUT ... FOCUS`; geral, devolver os 5 caminhos ao legado (conferir antes se há loja em `NOTABIG` com nota `PROCESSANDO`; ADR-003 §5).
- **Sinais para observar:** o log do repasse (status e tempo), `fiscal.nota` com `PROCESSANDO` parado, o `NOTA_NAO_ENCONTRADA_NA_EMISSORA` inesperado.

## 9. Decisões desta spec

| # | Decisão | Motivo |
|---|---------|--------|
| D-1 | A ponte só atende NF-e; NFC-e e NFS-e e as rotas de configuração ficam no legado | Pedido do usuário; a NotaBig não faz NFS-e e a NFC-e é a FIS-08 |
| D-2 | Provedor **por loja** em tabela do `fiscal`; padrão `FOCUS` | O nginx não escolhe por loja; piloto e volta sem deploy (ADR-003) |
| D-3 | `FOCUS` = repasse ao legado **sem alteração** | Garante que nenhuma loja muda de comportamento só porque a rota virou |
| D-4 | Quem emitiu decide quem consulta e cancela | Resolve o "rollback" (`02` §2.4, problema 3) |
| D-5 | O ambiente, o CNPJ e o número vêm da **ficha/plataforma**, nunca do ERP; o `numero` do ERP é descartado | Igual à FIS-09 (D-1, D-7) |
| D-6 | `status_focus` usa os **nomes da Focus** | O ERP não precisa saber da troca; resolve a PE12 |
| D-7 | Rejeição da Sefaz volta **200 `status: "erro"`**, não erro HTTP | É o que o legado faz hoje (a Focus aceita, a Sefaz recusa) |
| D-8 | Idempotência e duplicidade em tabelas **próprias** do `fiscal`, mesma regra do legado | Não escrever no `public`; o hash fica igual para a mesma venda |
| D-9 | Só homologação; sem cota nem franquia | ADR-001 (decisão 3); no legado a cota só barra em produção |
| D-10 | URL de arquivo **assinada** (HMAC, 24 h), sem exigir cabeçalho novo do ERP | A Focus devolve URL pública; o ERP baixa sem token |
| D-11 | Lojas `NOTABIG` perdem a tolerância do `ModuloGuard` a "token sem módulos" | A licença é lida da base a cada chamada (D-2 da FIS-09) |
| D-12 | Nada no legado, no nginx, no `.env` | Legado congelado; virada é do usuário |

## 10. Casos de teste

### 10.A. Contrato (`legado-erp/testes/contrato/fiscal/`): o legado responde igual à gravação **e** o adaptador também

Gravados do legado com a Focus simulada (o simulador responde o que a Focus documenta; nenhum dado de cliente real; CNPJ `11222333000181`). Coringas para `<url-assinada>`, `<data-iso>`, `<numero>`.

1. `emitir` autorizado, `processando`, `erro_autorizacao` (rejeição comum), `erro_autorizacao` 539 (número usado), `denegado`.
2. `emitir` com `X-Idempotency-Key` nova e repetida; chave repetida para outra `ref` (409); sem a chave (a `ref` é a trava); `ref` já existente na emissora.
3. `emitir` com a mesma venda e `ref` diferente → 409 `NOTA_DUPLICADA_SUSPEITA`; com `X-Confirmar-Duplicidade: sim` → passa.
4. `emitir` com CNPJ de outro emitente (400); sem itens (400, validação); sem `ref` (400).
5. `consultar` autorizado, `processando`, cancelado; ref inexistente (404 `NOTA_NAO_ENCONTRADA_NA_EMISSORA`); `ref` inválida (400).
6. `cancelar` ok; justificativa curta (400); nota inexistente.
7. `inutilizar` ok; repetida com a mesma chave; sem chave; faixa invertida (400).
8. `carta-correcao` autorizada, rejeitada (`erro_autorizacao`), nota não autorizada.
9. Sem token (401), máquina revogada (401), sem módulo (403), sem ficha (404 `SEM_CONFIGURACAO_FISCAL`), licença inexistente (404).

### 10.B. Unidade e integração

**`fiscal/testes/provedor.test.ts`** (puro)
10. `EMITIR` e `INUTILIZAR` seguem o provedor da loja; `CONSULTAR`, `CANCELAR` e `CARTA` seguem a nota (NotaBig se existe em `fiscal.nota`, senão Focus), nos dois provedores.

**`fiscal/testes/escolher-provedor.test.ts`, `definir-provedor.test.ts`** (portas em memória)
11. Loja sem linha = `FOCUS`. 12. `PUT NOTABIG` recusa: sem licença; sem direito fiscal; ficha em ambiente não liberado (409 `AMBIENTE_NAO_LIBERADO`); numeração não semeada (409 `NUMERACAO_NAO_INICIADA`). 13. `PUT FOCUS` sempre passa. 14. Voltar para `FOCUS` não muda a consulta de nota que existe em `fiscal.nota`.

**`fiscal/testes/assinatura-da-nota.test.ts`** (puro) e **`emitir-para-o-erp-antigo.test.ts`**
15. A assinatura **ignora** `data_*`, `numero`, `serie`, `ref`; a ordem das chaves não muda o hash; outra licença muda o hash. 16. **O hash é o mesmo que o do legado** para o mesmo payload (teste que importa a função do legado só em `testes/`). 17. Idempotência: mesma chave+ref devolve o gravado sem chamar a NotaBig; outra operação/ref → 409; duas chamadas simultâneas com a mesma chave fazem **uma** emissão. 18. Duplicidade: mesma venda com outra `ref` na última hora → 409; com confirmação passa; depois de 1 h passa; `ref` já conhecida (reenvio) passa; rejeitada não conta como anterior. 19. Rejeição da Sefaz (comum, 539, 206) e denegação devolvem a **nota** (não lançam). 20. O `payload.numero` do ERP é ignorado e o número vem do contador.

**`legado-erp/testes/traduzir-pedido.test.ts`, `traduzir-para-erp.test.ts`** (puros)
21. O pedido da Focus ganha `ambiente` (da ficha), `modelo: 55`, `serie`; o resto passa **sem alteração** (um campo desconhecido continua lá). 22. `emitente.cnpj` ausente é preenchido; diferente da ficha → 400, sem chamar. 23. Cada situação → `status` e `status_focus` do §4.2; os **16 campos** sempre presentes (inclusive `null`); `numero`/`serie`/`codigo_sefaz` numéricos; `ambienteNome` sem acento. 24. `url_pdf`/`url_xml` só com nota autorizada/cancelada. 25. A carta devolve o formato próprio (`numero_carta_correcao`), não o `ResultadoNota`.

**`legado-erp/testes/nfe-legado.integracao.test.ts`** (app de verdade, NotaBig falsa, legado falso para o repasse, token RS256 de teste)
26. As 5 rotas: 401 sem token; **sem** `X-ERP-Versao` passa (rota antiga); `POST` responde 201 e `GET` 200. 27. Loja `FOCUS`: o legado falso recebe **a mesma requisição** (método, caminho, query, corpo em bytes e os 5 cabeçalhos) e a resposta volta idêntica (status, `Content-Type`, corpo); sem repasse a NotaBig nunca é chamada; o log não tem corpo nem `Authorization`; erro de rede → 503 antigo. 28. Todo código de `ErroDeNegocio` das FIS-03 a FIS-07 e FIS-09 tem tradução ou cai no aviso (nenhum código novo vaza ao ERP). 29. Loja `NOTABIG`: emissão feliz (201, `ResultadoNota`, número alocado pela plataforma, CNPJ da ficha enviado à NotaBig). 30. Máquina revogada → 401 mesmo com corpo inválido; licença sem módulo → 403 do legado. 31. Consulta de `ref` da NotaBig por loja que voltou a `FOCUS` → NotaBig; `ref` desconhecida em loja `NOTABIG` → repasse ao legado. 32. Uma loja não alcança a nota de outra (404 `NOTA_NAO_ENCONTRADA_NA_EMISSORA`).

**`legado-erp/testes/arquivo-legado.test.ts`**
33. URL assinada válida entrega os bytes sem alteração; assinatura adulterada, vencida ou de outra `ref` → 404 sem pista; comparação em tempo constante; a URL **não** contém o token da NotaBig; segredo vazio → a emissão responde 503 em vez de gerar URL.

**`fiscal/testes/provedores-das-lojas-prisma.integracao.test.ts`** (PostgreSQL descartável)
34. Persistência das 3 tabelas; PK de idempotência impede a segunda gravação; índice da duplicidade; nenhuma escrita no `public` (confere pelo catálogo).

**Rotas de admin** (`fiscal/testes/rotas-v2-provedores.test.ts`)
35. 401, 403 `SEM_PERMISSAO` (não admin), 422 (`provedor` inválido), 200, e o `GET` de loja nunca configurada = `FOCUS`.

**Regressão:** os testes das FIS-01 a FIS-09 e as 50 gravações do backup continuam verdes; o `openapi.json` só ganha as rotas do §4.3.

## 11. Perguntas ao usuário (resolver antes de ativar)

| # | Pergunta | Recomendação |
|---|----------|--------------|
| Q-1 | Aceita a **ADR-003** (ponte antes da ordem das fases; provedor por loja; repasse ao legado por HTTP)? | Sim |
| Q-2 | A exigência "fase 2 (`comunicacao`) pronta" da ADR-001 §2.2 é **dispensada** para virar os 5 caminhos de NF-e? (só o usuário pode dispensar) | Dispensar, mantendo Portão A e contratos verdes: o repasse faz com que nenhuma loja mude sozinha |
| Q-3 | O ERP baixa `url_pdf` e `url_xml` **com** `Authorization` ou com um `GET` simples? (só o time do ERP sabe; o código dele não está aqui) | Seguir a URL assinada (§6.6): funciona nos dois casos |
| Q-4 | A `serie` da NF-e: o ERP manda no `payload`? Se não, pode ser `1`? E o `numero` do ERP pode ser descartado? | `serie` do ERP se vier, senão `1`; `numero` descartado (a plataforma aloca) |
| Q-5 | O domínio das URLs assinadas é fixo (`https://api.startbig.com.br`) ou o da requisição? | O da requisição, atrás do nginx já com `trust proxy` |

## 12. Critérios de aceite

- [ ] ADR-003 **aceita** e Q-1 a Q-5 respondidas antes de ativar
- [ ] Gravações do legado feitas **antes** de qualquer código e conferidas pelo próprio legado; o §4.4 revisado por nota de revisão onde a gravação divergir
- [ ] As 5 rotas respondem **igual às gravações** (status, campos e códigos), com os 16 campos do `ResultadoNota` sempre presentes
- [ ] Loja `FOCUS`: o legado recebe a mesma requisição e a resposta volta idêntica; a NotaBig não é chamada
- [ ] Loja `NOTABIG`: emissão, consulta, cancelamento, inutilização e carta funcionam pela NotaBig falsa, com o CNPJ e o ambiente da ficha e o número alocado pela plataforma
- [ ] Voltar a loja para `FOCUS` não deixa uma nota da NotaBig sem consulta e cancelamento
- [ ] Idempotência (`X-Idempotency-Key`) e duplicidade (`X-Confirmar-Duplicidade`) iguais às do legado, inclusive o hash
- [ ] Nenhum código de erro do sistema novo chega ao ERP sem tradução
- [ ] Nenhum segredo (token da NotaBig, `Authorization`, segredo da URL) em resposta ou log; URL assinada não contém o token
- [ ] Nenhuma escrita no `public`; só homologação (ficha em ambiente não liberado é recusada no `PUT`)
- [ ] Nada alterado em `apps/server`, `infra/nginx/*.conf` ou `.env`; `docs/erp-fiscal-contrato.md` criado
- [ ] `npm run typecheck`, `fronteiras`, `openapi:conferir` e `npm run test:api` verdes, rodados uma vez ao fim
- [ ] **Verificação real (usuário):** uma loja de teste em `NOTABIG` emitindo, consultando e cancelando em homologação pelas rotas **antigas**, com a NotaBig de verdade, na janela até 2026-12-19. Marcado como **não verificado** até lá
