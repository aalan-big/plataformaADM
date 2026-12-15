# Fiscal 13 — Ponte `legado-erp` do fiscal: todo o `/erp/fiscal/*` na plataforma nova, NF-e pela NotaBig

| Campo        | Valor |
|--------------|-------|
| Status       | Concluída (2026-12-15); construída e testada em homologação, **desligada** (o nginx ainda manda `/erp/fiscal/` ao legado); a virada e o teste real são do usuário. Em andamento desde 2026-12-14; [ADR-003](../../../docs/fiscal/adr/ADR-003-PONTE-LEGADO-ERP-DO-FISCAL-NFE-PELA-NOTABIG.md) aceita em 2026-12-14 |
| Lugar        | Sistema novo (`apps/api/src/modulos/legado-erp/fiscal/` + `apps/api/src/modulos/fiscal/`), com migração no schema `fiscal`. **Nada** no legado |
| Fase         | 3 · Fiscal, ponte (ADR-003, que muda a decisão 2.2 da [ADR-001](../../../docs/fiscal/adr/ADR-001-CONSTRUIR-ANTES-DAS-FASES-1-E-2.md)) |
| Dependências | FIS-01 a FIS-07 e FIS-09 (concluídas); testes de contrato (PLAT-07); backup BKP-05 (o adaptador que serve de modelo). Teste real: janela da NotaBig até 2026-12-19 |
| Bloqueia     | A **virada** no nginx (junto com FIS-10, FIS-11 e FIS-12, §8) |
| Referência   | [ADR-003](../../../docs/fiscal/adr/ADR-003-PONTE-LEGADO-ERP-DO-FISCAL-NFE-PELA-NOTABIG.md); [`api-contract`](../../../rules/api-contract.md) §8; [`strangler-migration`](../../../rules/strangler-migration.md) §2, §3, §6; skill `strangler`; [`docs/fiscal-v2/01`](../../../../docs/fiscal-v2/01-rotas-por-documento.md) §9; [`docs/erp-v2-padrao.md`](../../../../docs/erp-v2-padrao.md); adaptador de modelo `apps/api/src/modulos/legado-erp/backup/` |

> **Decisões do usuário (2026-12-14) que moldam esta spec:** só NF-e; toda a rota `/erp/fiscal/` vai para a plataforma nova; a Focus deixa de ser paga; **todas as lojas de uma vez** (sem chave por loja); produção na FIS-11; cota e franquia na FIS-10 **antes** da virada; a fase 2 está dispensada; **sem janela de transição** (sem repasse ao legado); 501 aceito para NFC-e/NFS-e; lojas já avisadas; URL de arquivo assinada, domínio da requisição; `serie` do ERP (ou `1`) e `numero` descartado. Uma versão anterior desta spec (provedor por loja, repasse ao legado) foi **descartada** antes de qualquer implementação.

> **Revisão (2026-12-15) — portões da virada revistos (decisão do usuário):** saem FIS-10, FIS-12 e Portão A; ficam FIS-11, a verificação do `infra/nginx/README.md`, o ERP com a `uf` e os contratos verdes ([ADR-003](../../../docs/fiscal/adr/ADR-003-PONTE-LEGADO-ERP-DO-FISCAL-NFE-PELA-NOTABIG.md) Revisão 1; [FIS-11](./SPEC-11-PRODUCAO-FISCAL.md)).

> **Revisão 1 (2026-12-14) — o que as 55 gravações do legado mostraram (passo 1 da §7):** (a) o erro do legado traz **sempre** `path`: `{ statusCode, path, message, codigo? }`; a validação 400 é `{ statusCode: 400, path, message: "Estrutura JSON inválida", detalhes: [{ campo, mensagem }] }` (a §4.1 dizia `erro:` em vez de `message:`; vale a gravação). (b) O erro da Focus passa **como veio**: `{ statusCode, path, message: <mensagem da Focus>, codigo: <código da Focus> }` com o status da Focus (422, 502...). (c) `ativacao` no legado exige `endereco.cidade` etc. só porque cadastra a empresa **na Focus** (`422 DADOS_INCOMPLETOS`); sem Focus, essa regra **cai** (a NotaBig só recebe o certificado) e o CNPJ da `ativacao` continua vindo do `emitente`. (d) `ativacao` de ficha nova nasce com `ambiente: 1` (produção, como o legado desde 06/10/2026), o que a FIS-11 libera. (e) `config` no legado traz a pendência do CSC; no sistema novo ela **some** (NFC-e acabou), e `tokenConfigurado` passa a significar "NotaBig configurada". (f) Divergências intencionais do adaptador, marcadas nos cenários (`diferenteNoAdaptador`): `csc` e `nfce/*` → 501; `Z2` (token com `modulos` sem NFE, mas a licença tem o NFE no banco) → o sistema novo olha o **banco** (D-10), não a claim do token. (g) A conta do hash de duplicidade foi copiada para o teste e **conferida contra a função do legado** (o teste passa).
>
> **Revisão 2 (2026-12-14) — `uf` obrigatória na inutilização (decisão do usuário):** a NotaBig exige `uf` para inutilizar e o ERP não a manda (a Focus a deduzia do CNPJ). Decidido: `POST /erp/fiscal/nfe/inutilizar` passa a **exigir `uf`** no corpo (duas letras, uma das 27 UFs, em maiúsculas); **o ERP será atualizado** para mandá-la. Sem `uf`: 400 `Estrutura JSON inválida` com `{ campo: "uf", mensagem: "A UF do emitente é obrigatória." }`. É a **única** mudança de contrato desta spec e só atinge a inutilização; o cenário `I1` e os demais de inutilização ganham `uf`. O resultado guardado na idempotência é o **neutro** (nossos nomes), não o `ResultadoNota`, e o adaptador o traduz ao ler (a §5.1 dizia "o `ResultadoNota`").
>
> **Revisão 3 (2026-12-15) — o que a implementação mostrou (spec concluída):**
> (a) **Carta recusada pela Sefaz:** o `CorrigirNota` lança `CARTA_RECUSADA_PELA_SEFAZ`, mas o ERP lia isso como resposta `201` com `erro_autorizacao`. Foi criado o caso de uso `aplicacao/corrigir-para-o-erp-antigo.ts` (`CorrigirParaOErpAntigo`), que chama o `CorrigirNota` e, na recusa da Sefaz, lê o código e o motivo no registro de eventos. Nenhum caso de uso das FIS-01 a FIS-09 mudou.
> (b) **Arquivos da carta:** a URL assinada ganhou os tipos `xml-carta` e `pdf-carta` (com `sequencia`), porque a resposta da carta leva as URLs **da carta**. O XML do cancelamento não tem link (o legado devolvia `url_xml: null` no cancelamento; aqui a nota cancelada leva o XML e o DANFE **da nota**, como diz a §4.2).
> (c) **O filtro de erros acha a rota pelo caminho**, não por carimbo no método: quando o erro vem do guard, o Nest ainda não informa qual método seria chamado (`getHandler()` vazio). O mapa fica em `legado-erp/fiscal/filtro-do-fiscal-legado.ts`.
> (d) **Diferenças de propósito em relação às gravações** (cada uma nomeada em `apps/api/testes/fiscal-legado-erp-contrato.test.ts`): `numero` e `serie` vêm preenchidos com a nota `processando` ou rejeitada (o contador é da plataforma); nota cancelada tem os links; as pendências do `config` perdem a do CSC; `inutilizar` com a chave repetida devolve o **mesmo** resultado da primeira vez (o legado devolvia um corpo torto, `status: "erro"`); a inutilização não tem `url_xml`; `E17`/`E18` (Focus fora do ar) e `K3`/`R3` (texto da Focus) só têm o status comparado; `S1` e `N1` são `501` de propósito. O cenário `Z7` (licença sem o módulo no banco) ficou coberto por `Z2` (a licença sem NFE no adaptador) e as gravações de inutilização **não foram regravadas** com `uf` (o legado ignora o campo; o `uf` entra no teste do adaptador e no teste "sem uf → 400").
> (e) **Mensagem do 503 da emissora:** "A emissora não respondeu agora. Tente novamente em instantes." e, na emissão, "...com a mesma ref: a nota não será emitida duas vezes." (a spec dizia "Nenhuma nota foi emitida", o que pode ser falso quando a NotaBig recebeu e a resposta se perdeu). **Para o suporte:** na emissão a mesma `ref` devolve a nota existente.
> (f) **`ativacao` e a ficha existente:** como a exceção de escrita é mínima (§5.3), a ativação de uma ficha que já existe **não** atualiza `razaoSocial`, `inscricaoEstadual` nem o endereço; só o certificado e o estado dele. O módulo exigido é o `NFE` (o legado aceitava `NFCE` e `NFSE`).
> (g) **Aviso de implantação:** com a NotaBig configurada, `FISCAL_URL_ASSINADA_SEGREDO` (32 caracteres ou mais) passa a ser **obrigatório**; sem ele a API nova não sobe. O `ENTITLEMENTS_ENFORCE` do legado deixa de importar: o sistema novo sempre confere o módulo na licença, lida do banco a cada chamada.
> (h) **Verificação:** tipos, fronteiras (359 módulos, 0 violações), `openapi:conferir` e `npm run test:api` (107 arquivos, 1177 testes, com PostgreSQL local descartável) verdes. **Não verificado:** a emissão real contra a NotaBig em homologação (do usuário, janela até 2026-12-19), e a virada no nginx.

## 1. Objetivo

Hoje o ERP chama `/erp/fiscal/*` e o legado emite pela Focus. Esta spec cria o **adaptador `legado-erp` do fiscal**: ele atende essas **mesmas** rotas, no **mesmo formato**, mas com a **NotaBig** por trás e **sem a Focus**:

- **NF-e** (`emitir`, `consultar`, `cancelar`, `inutilizar`, `carta-correcao`): o pedido da Focus entra, é traduzido para o da NotaBig, os casos de uso das FIS-03 a FIS-07 fazem o trabalho, e o `ResultadoNota` volta no formato que o ERP lê.
- **Configuração** (`config`, `certificado`, `ativacao`, `csc`): reimplementadas com a NotaBig no lugar da Focus.
- **NFC-e e NFS-e**: respondem 501 claro (deixam de ser emitidas).
- **`franquia` e `nfe/consumo`:** vêm com a FIS-10.

Em uma frase: **o ERP não muda; a plataforma nova responde tudo do fiscal, e só NF-e emite.**

## 2. Escopo

**Dentro do escopo**
- As 5 rotas de NF-e (§4.1), a tradução do pedido, do resultado e dos erros (§6.2, §6.3).
- `config`, `certificado`, `ativacao` e `csc` (§4.3).
- `nfce/*` e `nfse/*` respondendo 501 `DOCUMENTO_NAO_SUPORTADO`, e `nfe/consumo` e `franquia` marcadas como **pendentes da FIS-10** (§4.1).
- O que o ERP espera e a NotaBig não faz sozinha: **idempotência** por `X-Idempotency-Key`, **duplicidade suspeita** (`X-Confirmar-Duplicidade`) e **URL de arquivo** (`url_pdf`, `url_xml`).
- A **exceção de escrita** na ficha (decisão 4 da ADR-003), num arquivo.
- Testes de contrato (gravados do legado, com a Focus simulada) conferidos contra o adaptador.

**Fora do escopo** (registrado)
- **Cota, franquia, excedente, `emissao_log`** e as rotas `franquia` e `nfe/consumo`: FIS-10.
- **Produção** (`ambiente: 1`) e a ADR de troca de provedor: FIS-11. Aqui a emissão só vale em homologação (`FISCAL_AMBIENTES_LIBERADOS=2`).
- **Semente da numeração** a partir da última nota da Focus, **certificados** das lojas no cofre da NotaBig, mover a ficha para o schema `fiscal` e remover o fiscal do legado: FIS-12.
- **NFC-e** (FIS-08, adiada) e **NFS-e** (a NotaBig não faz).
- **Janela de transição / repasse ao legado:** descartada pelo usuário (ADR-003, decisão 5).
- **Virada no nginx**, cancelar a Focus, mudar o ERP, o legado, o `.env`: do usuário (§8).

## 3. Arquivos afetados

| Arquivo | Ação | O quê |
|---------|------|-------|
| `apps/api/src/modulos/legado-erp/fiscal/nfe-legado.controller.ts` | criar | As 5 rotas `/erp/fiscal/nfe/*` (§4.1) |
| `apps/api/src/modulos/legado-erp/fiscal/config-legado.controller.ts` | criar | `GET config`, `POST certificado`, `POST ativacao`, `POST csc` (§4.3) |
| `apps/api/src/modulos/legado-erp/fiscal/nao-suportado-legado.controller.ts` | criar | `nfce/*`, `nfse/*` → 501 (§4.1) |
| `apps/api/src/modulos/legado-erp/fiscal/arquivo-legado.controller.ts` | criar | `GET /erp/fiscal/nfe/arquivo/{assinatura}` (§6.6) |
| `apps/api/src/modulos/legado-erp/fiscal/esquemas-do-legado.ts` | criar | **Cópia** dos schemas Zod do legado (`refNotaSchema`, `chaveIdempotenciaSchema`, `emitirNotaSchema`, `cancelarNotaSchema`, `inutilizarSchema`, `cartaCorrecaoSchema`, `enviarCertificadoSchema`, `ativarEmissaoSchema`, `cadastrarCscSchema`), conferida por teste contra os originais (aprendizado `_arquitetura`: o `apps/api` compilado não carrega `@startbig/schemas`) |
| `apps/api/src/modulos/legado-erp/fiscal/traduzir-pedido.ts`, `traduzir-para-erp.ts` | criar | Pedido da Focus → NotaBig; resultado e erros → formato antigo (§6.2, §6.3) |
| `apps/api/src/modulos/legado-erp/legado-erp.module.ts` | alterar | Registra os controllers e as peças novas |
| `apps/api/src/modulos/fiscal/dominio/assinatura-da-nota.ts` | criar | Regra pura: quais campos do pedido entram na assinatura (§6.4). O hash (`node:crypto`) fica na aplicação (aprendizado `fiscal/learn/2026-12-13`) |
| `apps/api/src/modulos/fiscal/dominio/erros.ts` | alterar | Códigos novos (§4.4) |
| `apps/api/src/modulos/fiscal/aplicacao/portas/idempotencia-do-erp.ts`, `assinaturas-das-notas.ts`, `ficha-fiscal.ts` | criar | As três portas novas |
| `apps/api/src/modulos/fiscal/aplicacao/emitir-para-o-erp-antigo.ts` | criar | Idempotência + duplicidade + `EmitirNota`; devolve a **nota** também na rejeição da Sefaz |
| `apps/api/src/modulos/fiscal/aplicacao/consultar-config-do-erp-antigo.ts`, `enviar-certificado-do-erp.ts`, `ativar-emissao-do-erp.ts` | criar | Casos de uso de `config`, `certificado` e `ativacao` (§6.7) |
| `apps/api/src/modulos/fiscal/aplicacao/hash-da-assinatura.ts`, `assinar-url-de-arquivo.ts` | criar | sha256 da assinatura e HMAC da URL (usam `node:crypto`, por isso fora do domínio) |
| `apps/api/src/modulos/fiscal/infra/prisma/idempotencia-do-erp-prisma.ts`, `assinaturas-das-notas-prisma.ts` | criar | Portas em Prisma (schema `fiscal`) |
| `apps/api/src/modulos/fiscal/infra/legado/ficha-fiscal-sql.ts` | criar | **A exceção de escrita** (ADR-003, decisão 4): lê e grava as colunas da ficha. Cabeçalho do arquivo diz "some na FIS-12" |
| `apps/api/prisma/schema.prisma` + `apps/api/prisma/migrations/<data>_ponte_do_erp/` | alterar / criar | Models `IdempotenciaDoErp` e `AssinaturaDaNota` (§5). Skill `migration` |
| `apps/api/src/modulos/fiscal/fiscal.module.ts`, `index.ts` | alterar | Registra as peças; o `index.ts` exporta **só** o que o `legado-erp` usa |
| `apps/api/src/plataforma/config/configuracao.ts`, `apps/api/.env.example` | alterar | `FISCAL_URL_ASSINADA_SEGREDO` (§5.2). **Só os nomes** no `.env.example`; nenhum `.env` real é tocado |
| `apps/api/src/modulos/legado-erp/testes/contrato/fiscal/**` | criar | Gravações do legado (Focus simulada) e conferência contra o legado e contra o adaptador |
| `apps/api/src/modulos/fiscal/testes/**`, `legado-erp/testes/**` | criar | Casos da §10 |
| `docs/erp-fiscal-contrato.md` | criar | O contrato antigo, **como o ERP o lê**, extraído das gravações (hoje não existe documento) |
| `.agent/docs/fiscal/CHANGELOG.md`, `SUMMARY.md`; `.agent/docs/_arquitetura/SUMMARY.md`; `docs/erp-portas-de-entrada.md`; `infra/nginx/README.md` | alterar | Documentação (skill `doc` §7). O `infra/nginx/README.md` ganha **só o roteiro** de virada e de volta; nenhum arquivo `.conf` muda |

**Não muda:** `apps/server` (legado), `packages/database`, o `schema.prisma` do legado, o schema `public` **além da exceção de escrita da ficha**, `infra/nginx/*.conf`, qualquer `.env`, nenhum caso de uso das FIS-01 a FIS-09 (a ponte os **chama**), nenhuma rota `/v2` já publicada.

## 4. Contrato

### 4.1. As rotas antigas atendidas (formato do legado, sem `{ data }`)

Todas: `@RotaDoErpLegada()` (token RS256; `X-ERP-Versao` opcional) e `@FormatoLegado()`. `POST` responde **201** (o legado não troca o status do Nest), `GET` responde 200.

| Rota | Corpo / query | Cabeçalhos | Resposta |
|------|---------------|------------|----------|
| `POST /erp/fiscal/nfe/emitir` | `{ ref, payload }` (`payload` = pedido da Focus; ao menos 1 item) | `X-Idempotency-Key` (opcional, 8 a 200 caracteres), `X-Confirmar-Duplicidade: sim\|true\|1` | `ResultadoNota` (§4.2) |
| `GET /erp/fiscal/nfe/consultar?ref=` | `ref`: 1 a 50, `[A-Za-z0-9._-]` | | `ResultadoNota` |
| `POST /erp/fiscal/nfe/cancelar` | `{ ref, justificativa }` (≥ 15 após `trim`) | | `ResultadoNota` |
| `POST /erp/fiscal/nfe/inutilizar` | `{ serie, numero_inicial, numero_final, justificativa, ano? }` (**sem** `ref` e **sem** `cnpj`) | `X-Idempotency-Key` | `ResultadoNota` (faixa) |
| `POST /erp/fiscal/nfe/carta-correcao` | `{ ref, correcao }` (15 a 1000 após `trim`) | | Resposta da carta (§4.2) |
| `GET /erp/fiscal/config`, `POST .../certificado`, `POST .../ativacao`, `POST .../csc` | §4.3 | | §4.3 |
| **`GET /erp/fiscal/nfe/consumo`, `GET /erp/fiscal/franquia`** | — | | **FIS-10.** Até lá, respondem 503 `FRANQUIA_NAO_DISPONIVEL` no formato antigo. **Por isso a virada espera a FIS-10** |
| `* /erp/fiscal/nfce/*` e `* /erp/fiscal/nfse/*` (todas as rotas e métodos desses prefixos) | qualquer | | **501** `{ statusCode: 501, path, message, codigo: "DOCUMENTO_NAO_SUPORTADO" }`, com a `message` "A emissão de NFC-e e de NFS-e não está disponível nesta plataforma. Emita NF-e." Sem chamar nada, **nem depois** do token ser conferido: sem token continua 401 |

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
| `chave_acesso`, `protocolo`, `numero`, `serie` | Da nota (números como número; `null` se ausente) |
| `url_pdf`, `url_xml` | URL assinada (§6.6) quando a nota está `AUTORIZADA` ou `CANCELADA`; senão `null` |
| `qrcode`, `url_consulta` | Sempre `null` (só existem na NFC-e) |
| `codigo_sefaz` | `codigoSefaz` como número (`null` se não for numérico) |
| `mensagem_sefaz` | `motivo` |
| `erros` | `null` |

**Carta de correção** devolve o formato próprio do legado, **não** o `ResultadoNota`: `status` (`autorizado` ou `erro_autorizacao`), `status_focus`, `tipoDocumento: "NFE"`, `ambiente`, `ambienteNome`, `numero_carta_correcao`, `protocolo`, `url_pdf`, `url_xml` (os da **carta**), `codigo_sefaz`, `mensagem_sefaz`. `codigo_sefaz` só existe quando a Sefaz respondeu (é como o ERP separa "rejeitada" de "nem chegou a transmitir").

### 4.3. Configuração (formato do legado)

| Rota | Entrada | Resposta |
|------|---------|----------|
| `GET /erp/fiscal/config` (sem exigir módulo) | — | `{ configurado, cnpj, razaoSocial, inscricaoEstadual, ambiente, ambienteNome, tokenConfigurado, cscConfigurado, certificadoStatus, certificadoVencimento, pendencias: string[] }`. Sem ficha: `configurado: false`, tudo `null`/`false` e `pendencias: ["Nenhuma configuração fiscal vinculada a esta licença."]`. Com ficha: `tokenConfigurado` = a NotaBig está configurada nesta plataforma; `cscConfigurado` = o da ficha; as `pendencias` seguem o legado ("Certificado digital vencido.", "Certificado digital não informado.") **sem** a do CSC (NFC-e acabou) e com duas novas: "A emissão pela NotaBig não está configurada nesta plataforma." e "O ambiente de produção ainda não está liberado nesta plataforma." (ficha em ambiente não liberado). Lida da ficha: **não chama a NotaBig** |
| `POST /erp/fiscal/certificado` (sem exigir módulo) | `{ arquivo_base64, senha }` | `{ status: "ATIVO", habilitado: true, cnpj, valido_ate, mensagem: "Certificado cadastrado na emissora." }`. Envia o `.pfx` ao cofre da NotaBig (`CadastrarCertificado`, FIS-02) **no CNPJ da ficha**, e grava na ficha `certificadoStatus` e `certificadoVencimento` (exceção de escrita). Sem ficha: 404 `SEM_CONFIGURACAO_FISCAL`. Token da NotaBig recusado: **501** `PLATAFORMA_SEM_TOKEN_DA_CONTA` (o mesmo que o ERP já recebe do legado). **Senha, `.pfx` e o texto recebido nunca vão a log, a mensagem de erro ou resposta** |
| `POST /erp/fiscal/ativacao` (sem exigir módulo) | `{ emitente, email?, telefone?, arquivo_base64?, senha?, nfse_* }` | Mesmo formato de resposta do legado (gravação). Regras: CNPJ do `emitente` com 14 dígitos (senão 400 `EMITENTE_SEM_CNPJ`); **trava de custo:** só cria a ficha se a licença tem o módulo `NFE` (mesma trava do legado); CNPJ já ligado a **outro** cliente → 409 `CNPJ_DE_OUTRO_CLIENTE`; cria ou atualiza a ficha (exceção de escrita; `ambiente` **padrão 1**, como o legado, que a FIS-11 libera); se veio `.pfx`, envia ao cofre da NotaBig como no `certificado`. Os campos `nfse_*` são **ignorados** |
| `POST /erp/fiscal/csc` (sem exigir módulo) | `{ csc_id, csc_token }` | **501** `DOCUMENTO_NAO_SUPORTADO` (o CSC é só da NFC-e). O `csc_token` **nunca** vai a log |

As formas exatas das respostas de `ativacao` (que no legado têm vários desfechos) e dos erros saem **das gravações** (§7, passo 1); a tabela acima fixa a **regra**, e a gravação fixa o **formato**. Divergência vira nota de revisão antes do código.

### 4.4. Erros: do sistema novo para o formato antigo

O formato antigo é `{ statusCode, path, message, codigo?, ... }` (`@FormatoLegado()`). A coluna "Legado" é o que o ERP já recebe; **a gravação (§7, passo 1) confirma cada linha antes de implementar**.

| Situação | Erro do sistema novo | O que o ERP recebe (legado) |
|----------|----------------------|------------------------------|
| Sefaz **rejeitou** a nota | `NOTA_REJEITADA_PELA_SEFAZ` / `NUMERO_JA_USADO` / `NUMERO_INUTILIZADO` | **200** com `ResultadoNota` `status: "erro"`, `status_focus: "erro_autorizacao"`, `codigo_sefaz` e `mensagem_sefaz` (a Sefaz recusou; não é erro HTTP). O caso de uso `EmitirParaOErpAntigo` devolve a nota registrada nestes casos |
| Sefaz **denegou** | `NOTA_DENEGADA_PELA_SEFAZ` | 200 com `status: "erro"`, `status_focus: "denegado"` |
| Nota recusada **antes** da Sefaz (conferência) | `NOTA_RECUSADA_NA_CONTA` / `_NAS_REGRAS` / `_NA_CONFERENCIA` | O erro de validação da Focus (4xx com `codigo` e `mensagem`), como gravado |
| Licença sem módulo `NFE`, suspensa, vencida | `MODULO_FISCAL_NAO_CONTRATADO`, `LICENCA_<STATUS>` | **403**, "Sua licença não inclui o módulo NFE. Fale com o suporte para contratá-lo." (e o texto do status, no estilo do backup) |
| Máquina revogada | `LICENCA_HWID_REVOGADO` | 401, igual ao legado e ao backup |
| Sem ficha fiscal | `EMPRESA_FISCAL_NAO_CONFIGURADA` | **404** `SEM_CONFIGURACAO_FISCAL`, "Empresa não possui configuração fiscal ativa." |
| Licença não encontrada | `FISCAL_LICENCA_NAO_ENCONTRADA` | **404** `LICENCA_NAO_ENCONTRADA`, "Licença não encontrada no servidor." |
| CNPJ do `payload` diferente da ficha | `CNPJ_DIFERENTE_DA_LICENCA` | **400** "O CNPJ do emitente não corresponde à configuração fiscal desta licença." |
| Consulta de `ref` inexistente | `NOTA_NAO_ENCONTRADA` | **404** `codigo: "NOTA_NAO_ENCONTRADA_NA_EMISSORA"` e `ref`. **Só este código** autoriza o ERP a concluir que a nota não chegou à emissora (comentário do legado): nunca devolver 404 igual para outro motivo |
| NotaBig fora do ar / sem resposta / timeout | `NOTABIG_*` (503) | **503** "Não foi possível confirmar... Nenhuma nota foi emitida — tente novamente em instantes." |
| Ambiente da ficha não liberado | `AMBIENTE_NAO_LIBERADO` | **409** (não existe equivalente no legado; é o aviso novo) |
| Chave de idempotência reapresentada para outra operação | — (§6.4) | **409** "Esta chave de idempotência já foi usada para outra operação. Gere uma chave nova — repetir a anterior devolveria o resultado da operação errada." |
| Duplicidade suspeita | — (§6.4) | **409** `NOTA_DUPLICADA_SUSPEITA`, com `refAnterior` e a mensagem do legado |
| Cancelamento recusado, prazo etc. | `PRAZO_DE_CANCELAMENTO_ENCERRADO`, `CANCELAMENTO_RECUSADO_PELA_SEFAZ`... | O formato do legado para a recusa do cancelamento (da gravação) |
| Qualquer `ErroDeNegocio` sem linha acima | — | **Nunca** vaza o código do sistema novo ao ERP: vira o 4xx/5xx mais próximo **e** é registrado como lacuna (teste 28) |

Códigos **novos** (só no log, **nunca** ao ERP): `URL_ASSINADA_NAO_CONFIGURADA` (503).

## 5. Dados, configuração e eventos

### 5.1. Migração (schema `fiscal`, skill `migration`)

| Model / tabela | Colunas | Para quê |
|----------------|---------|----------|
| `IdempotenciaDoErp` / `fiscal.idempotencia_do_erp` | `licencaId`, `chave`, `operacao` (`EMISSAO`\|`INUTILIZACAO`), `ref` (texto: a `ref` ou a faixa), `resultado` (JSON, o `ResultadoNota`), `criadaEm`; PK (`licencaId`, `chave`) | A segunda trava do ERP (`X-Idempotency-Key`) |
| `AssinaturaDaNota` / `fiscal.assinatura_da_nota` | `id`, `licencaId`, `assinatura` (sha256), `ref`, `ambiente`, `criadaEm`; índice (`licencaId`, `assinatura`, `criadaEm`) | Duplicidade suspeita (janela de 1 hora) |

As tabelas `public.idempotencia_fiscal` e `public.emissao_log` do legado **não** são lidas nem escritas. Do `public`, o fiscal só **grava** a ficha (§5.3).

### 5.2. Variáveis de ambiente (nomes no `.env.example`; valores nunca)

| Variável | Padrão | Regra |
|----------|--------|-------|
| `FISCAL_URL_ASSINADA_SEGREDO` | — | Segredo das URLs de arquivo (§6.6). **Obrigatória e com mínimo de 32 caracteres quando `NOTABIG_URL_BASE` estiver preenchida** (senão a API não sobe). Padrão de leitura: o `vazioViraAusente` da configuração (aprendizado `fiscal/learn/2026-12-14`) |

### 5.3. Exceção de escrita no `public` (ADR-003, decisão 4)

Um único arquivo, `fiscal/infra/legado/ficha-fiscal-sql.ts`, com `SELECT` e estes comandos e **mais nenhum**:
- `UPDATE public.empresas_fiscal_config SET "certificadoStatus"=..., "certificadoVencimento"=..., "cscConfigurado"=false, "atualizadoEm"=now() WHERE "clienteId"=$1`;
- `INSERT ... (id, "clienteId", cnpj, "razaoSocial", "inscricaoEstadual", ambiente, "atualizadoEm")` na `ativacao`, com `ON CONFLICT ("clienteId") DO NOTHING` e conferência de CNPJ de outro cliente.
Um teste de integração prova que nenhuma outra tabela ou coluna do `public` muda (teste 35). Some na FIS-12.

### 5.4. Eventos

Nenhum publicado ou escutado.

## 6. Especificação técnica

### 6.1. Ordem das conferências nas rotas de NF-e

token (guard global) → **máquina revogada e direitos** (`ErpFiscalGuard` da FIS-09, que lê a licença a cada chamada) → corpo (`validarComoOLegado`) → caso de uso. `config`, `certificado`, `ativacao` e `csc` usam o guard sem exigir módulo (`@SemModuloFiscal()`), como o legado.

### 6.2. Tradução do pedido (`legado-erp/fiscal/traduzir-pedido.ts`)

```ts
// Traduz o pedido que o ERP monta para a Focus no pedido da NotaBig.
// A NotaBig aceita "o mesmo pedido da Focus, mais ambiente" (PedidoNota do OpenAPI): quase tudo passa como veio.
export function traduzirPedido(ref: string, payload: Record<string, unknown>, ficha: { cnpj: string; ambiente: number }): PedidoDeNota {
  // "numero" do ERP é DESCARTADO: a plataforma dá o próximo da série (decisão do usuário, Q-4). Vai ao log, sem o valor.
  const { numero: _descartado, ...resto } = payload
  const emitente = { ...(resto.emitente as object | undefined), cnpj: ficha.cnpj } // o emitente é o da FICHA (conferido antes; aqui só preenche)
  return {
    ...resto,                           // todo o resto passa SEM alteração (nada é apagado em silêncio)
    ref,
    ambiente: ficha.ambiente,           // o ambiente é da FICHA, nunca do ERP (o payload da Focus nem tem este campo)
    modelo: 55,                         // só NF-e
    serie: Number(payload.serie ?? 1),  // série do ERP se vier; senão 1 (decisão do usuário, Q-4)
    emitente,
  } as PedidoDeNota
}
```

Regras: (a) o `emitente.cnpj` do `payload`, se vier e for diferente da ficha, é recusado **antes** de qualquer chamada (400 do §4.4); (b) nenhum campo do `payload` é apagado nem renomeado nesta spec: a **lista de campos do ERP que a NotaBig recusa** só sai do teste real (pergunta N8 à NotaBig); cada diferença achada vira uma linha desta tradução, com teste, por nota de revisão; (c) valor com mais casas do que a NotaBig aceita volta 422 e vira o erro de validação do §4.4, nunca arredondado.

### 6.3. Tradução da resposta e dos erros (`traduzir-para-erp.ts`)

Funções **puras**: `paraResultadoNota(nota, ambiente, urls)`, `paraRespostaDaCarta(...)`, `paraErroAntigo(erro)`. A tabela do §4.2 é a regra da resposta; a do §4.4, a dos erros. Toda `ErroDeNegocio` passa por `paraErroAntigo`; a que não tem linha vira o status mais próximo pelo `tipo` **e** grava aviso no log com o código (teste 28 prova que nenhum código do sistema novo chega ao ERP sem tradução).

### 6.4. Idempotência e duplicidade (`aplicacao/emitir-para-o-erp-antigo.ts`)

Ordem exata (a do legado, `fiscal-emissao.service.ts`):

1. **Idempotência** (se veio `X-Idempotency-Key`): chave existente para a licença com a mesma operação e a mesma `ref` → devolve o `resultado` gravado (**antes de tudo**); outra operação ou `ref` → 409 do §4.4.
2. **CNPJ** do `payload` contra a ficha.
3. **Duplicidade suspeita:** a assinatura (`sha256` de `licencaId|NFE|<payload normalizado>`; saem da normalização os campos `data_*`, `numero`, `serie` e `ref`, e as chaves entram em ordem alfabética: **a mesma regra do legado**, para a mesma venda dar o mesmo hash) é procurada em `fiscal.assinatura_da_nota` da licença, no mesmo ambiente, com `ref` diferente e `criadaEm` na última hora. Achou e **não** veio `X-Confirmar-Duplicidade` (nem a `ref` já era conhecida: reenvio) → 409 `NOTA_DUPLICADA_SUSPEITA`.
4. `EmitirNota` (FIS-04/07). Rejeição ou denegação da Sefaz: devolve a nota registrada, não o erro (§4.4).
5. Nota aceita (`AUTORIZADA` ou `PROCESSANDO`): grava a assinatura. Grava a idempotência (qualquer resultado, como o legado).

Concorrência: a chave `(licencaId, chave)` é única; duas chamadas simultâneas com a mesma chave: a perdedora relê e devolve o resultado da vencedora (ou 409 se for outra operação). `inutilizar` usa a mesma idempotência com a faixa no lugar da `ref`.

### 6.5. `ref` desconhecida (sem janela de transição)

`consultar`, `cancelar` e `carta-correcao` de uma `ref` que **não** existe em `fiscal.nota` (do CNPJ da ficha) vão à NotaBig; se ela também não conhece, o ERP recebe o 404 `NOTA_NAO_ENCONTRADA_NA_EMISSORA` do §4.4. **Nada é repassado ao legado** (decisão do usuário). Isso inclui as notas emitidas pela Focus antes da virada; o risco e a mitigação operacional estão na decisão 5 da ADR-003 e no §8.

### 6.6. URL de arquivo (`url_pdf`, `url_xml`)

A Focus devolvia URLs **públicas**; os arquivos da NotaBig só saem com o token dela, que não sai do servidor. Para o ERP continuar baixando com um `GET` simples (decisão do usuário: URL assinada):
- `url_xml` e `url_pdf` são `<protocolo>://<host da requisição>/erp/fiscal/nfe/arquivo/<assinatura>`, com `<assinatura>` = `base64url(JSON{licencaId, ref, tipo: "xml"|"danfe", expiraEm})` + `.` + `HMAC-SHA256(FISCAL_URL_ASSINADA_SEGREDO)`; **validade de 24 h** (renovada a cada `consultar`). O endereço vem da própria requisição (`req.protocol` e `req.get('host')`, atrás do nginx com `trust proxy`): decisão do usuário.
- `GET /erp/fiscal/nfe/arquivo/{assinatura}` (`@RotaPublica`, `@FormatoLegado`): confere o HMAC (comparação em tempo constante) e a validade e entrega os bytes pelo `BaixarArquivo` (FIS-06), sem envelope, com os cabeçalhos da FIS-06 (`no-store`, `nosniff`). Assinatura inválida ou vencida → 404 sem dizer qual (sem pista).

### 6.7. Casos de uso e ligação

`EmitirParaOErpAntigo`, `ConsultarConfigDoErpAntigo`, `EnviarCertificadoDoErp` e `AtivarEmissaoDoErp` entram no `index.ts` do fiscal (a ponte só importa **pelo `index.ts`**). Para `consultar`, `cancelar`, `carta-correcao` e `inutilizar`, a ponte chama `ConsultarNota`, `CancelarNota`, `CorrigirNota` e `InutilizarNumeros` (FIS-04, 05, 07), com `quem` = id da licença (D-5 da FIS-09) e CNPJ e ambiente da ficha. `EnviarCertificadoDoErp` e `AtivarEmissaoDoErp` chamam `CadastrarCertificado` (FIS-02) e a porta `FichaFiscal`.

## 7. Ordem de implementação (skill `strangler`)

1. **Gravar o contrato do legado** (testes de contrato; a Focus simulada; nenhuma chave real): os cenários do §10.A. É o **primeiro** passo e **bloqueia os outros**: as gravações confirmam o §4.2, o §4.3 e o §4.4.
2. Domínio e casos de uso (§6.4, §6.7), com as portas em memória.
3. Migração e adaptadores Prisma; a porta `FichaFiscal` e o SQL dela.
4. Tradução (§6.2, §6.3) e a `ref` desconhecida (§6.5).
5. Controllers do `legado-erp` e a URL assinada (§6.6).
6. Contratos verdes contra o adaptador (§10.A) e o roteiro de virada e de volta em `infra/nginx/README.md` (**nenhum `.conf` muda**).

## 8. Virada e volta (do usuário; nada disto é feito pelo agente)

- **Portões (todos):** FIS-10 (cota, franquia, `franquia`, `nfe/consumo`), FIS-11 (produção), FIS-12 (semente da numeração de **cada** loja e certificado de **cada** loja no cofre da NotaBig), Portão A, contratos verdes contra o adaptador, **censo** de lojas que usam NFC-e ou NFS-e (`scripts/censo-fiscal.ts`, rodado **pelo usuário**) e aviso a essas lojas.
- **Ensaio antes (sem virar):** chamar o `api-nova` direto com um ERP de teste, em homologação, até emitir, consultar, cancelar e baixar o XML pelas rotas **antigas** (janela da NotaBig até 2026-12-19).
- **Virada:** (1) `FISCAL_URL_ASSINADA_SEGREDO` no `.env` do `apps/api` na VPS; (2) deploy; (3) conferir `GET /v2/saude`; (4) virar **`/erp/fiscal/`** inteiro para o `api-nova`; (5) observar uma semana (5xx, p95, versões do ERP) contra a semana anterior; (6) só então **cancelar a Focus**. **Antes da virada**, avisar as lojas (já avisadas, decisão do usuário) para não reconsultar nem cancelar pelo ERP as notas da Focus anteriores à virada: o ERP receberia `NOTA_NAO_ENCONTRADA_NA_EMISSORA` e poderia emitir a venda de novo.
- **Volta:** antes de cancelar a Focus, devolver `/erp/fiscal/` ao legado no nginx (conferir antes se há nota da NotaBig `PROCESSANDO`, que o legado não enxerga). Depois de cancelar a Focus **não há volta** (ADR-003 §5).
- **Sinais para observar:** 5xx do `legado-erp/fiscal`, `fiscal.nota` com `PROCESSANDO` parado, `NOTA_NAO_ENCONTRADA_NA_EMISSORA` inesperado (pode ser nota antiga da Focus).

## 9. Decisões desta spec

| # | Decisão | Motivo |
|---|---------|--------|
| D-1 | A plataforma nova atende **todo** `/erp/fiscal/*`; só NF-e emite | Decisão do usuário (deixar a Focus) |
| D-2 | Sem provedor por loja e sem repasse ao legado | Decisão do usuário (todas as lojas de uma vez) |
| D-3 | NFC-e e NFS-e e `csc` respondem **501** `DOCUMENTO_NAO_SUPORTADO` | O ERP já recebe um 501 com `codigo` quando um recurso "não está habilitado nesta plataforma"; erro claro em vez de silêncio |
| D-4 | O ambiente, o CNPJ e o número vêm da **ficha/plataforma**; o `numero` do ERP é descartado; `serie` do ERP ou `1` | Igual à FIS-09 (D-1, D-7); decisão do usuário (Q-4) |
| D-5 | `status_focus` usa os **nomes da Focus** | O ERP não precisa saber da troca; resolve a PE12 |
| D-6 | Rejeição da Sefaz volta **200 `status: "erro"`**, não erro HTTP | É o que o legado faz hoje |
| D-7 | Idempotência e duplicidade em tabelas **próprias** do `fiscal`, mesma regra e mesmo hash do legado | Não escrever no `public`; a mesma venda dá o mesmo hash |
| D-8 | Só homologação; cota e franquia na FIS-10, **antes** da virada | ADR-001 (decisão 3); decisão do usuário |
| D-9 | URL de arquivo **assinada** (HMAC, 24 h), domínio da requisição | O ERP baixa sem token (Q-3, Q-5 do usuário) |
| D-10 | O ERP perde a tolerância do `ModuloGuard` a "token sem módulos" | A licença é lida da base a cada chamada (D-2 da FIS-09) |
| D-11 | **Sem janela de transição** e sem repasse ao legado | Decisão do usuário. Risco conhecido: nota antiga da Focus responde "não encontrada" (ADR-003, decisão 5) |
| D-12 | Exceção de escrita na ficha, num arquivo, só nas colunas listadas | O painel e o legado leem a ficha; sai na FIS-12 |
| D-13 | Nada no legado, no nginx, no `.env` | Legado congelado; virada é do usuário |

## 10. Casos de teste

### 10.A. Contrato (`legado-erp/testes/contrato/fiscal/`): o legado responde igual à gravação **e** o adaptador também

Gravados do legado com a Focus simulada (nenhum dado de cliente real; CNPJ `11222333000181`). Coringas para `<url-assinada>`, `<data-iso>`, `<numero>`.

1. `emitir` autorizado, `processando`, `erro_autorizacao` (rejeição comum), `erro_autorizacao` 539 (número usado), `denegado`.
2. `emitir` com `X-Idempotency-Key` nova e repetida; chave repetida para outra `ref` (409); sem a chave; `ref` já existente na emissora.
3. `emitir` da mesma venda com `ref` diferente → 409 `NOTA_DUPLICADA_SUSPEITA`; com `X-Confirmar-Duplicidade: sim` → passa.
4. `emitir` com CNPJ de outro emitente (400); sem itens (400); sem `ref` (400).
5. `consultar` autorizado, `processando`, cancelado; `ref` inexistente (404 `NOTA_NAO_ENCONTRADA_NA_EMISSORA`); `ref` inválida (400).
6. `cancelar` ok; justificativa curta (400); nota inexistente.
7. `inutilizar` ok; repetida com a mesma chave; sem chave; faixa invertida (400).
8. `carta-correcao` autorizada, rejeitada (`erro_autorizacao`), nota não autorizada.
9. `config` sem ficha, com ficha, com certificado vencido e ausente; `certificado` ok, sem ficha (404), token da emissora recusado (501); `ativacao` ok, sem CNPJ (400), CNPJ de outro cliente (409), licença sem módulo (trava de custo); `csc`.
10. `nfce/*` e `nfse/*`: **gravadas só para documentar o que o ERP recebia**; o adaptador devolve o 501 novo (teste de contrato "intencionalmente diferente", marcado como tal).
11. Sem token (401), máquina revogada (401), sem módulo (403), sem ficha (404 `SEM_CONFIGURACAO_FISCAL`), licença inexistente (404).

### 10.B. Unidade e integração

**`fiscal/testes/assinatura-da-nota.test.ts`** (puro) e **`emitir-para-o-erp-antigo.test.ts`** (portas em memória)
12. A assinatura **ignora** `data_*`, `numero`, `serie`, `ref`; a ordem das chaves não muda o hash; outra licença muda o hash. 13. **O hash é o mesmo do legado** para o mesmo payload (teste que importa a função do legado só em `testes/`). 14. Idempotência: mesma chave+`ref` devolve o gravado sem chamar a NotaBig; outra operação ou `ref` → 409; duas chamadas simultâneas com a mesma chave fazem **uma** emissão. 15. Duplicidade: mesma venda com outra `ref` na última hora → 409; com confirmação passa; depois de 1 h passa; reenvio da mesma `ref` passa; nota rejeitada não conta como anterior. 16. Rejeição (comum, 539, 206) e denegação devolvem a **nota**, não lançam. 17. O `payload.numero` do ERP é descartado e o número vem do contador.

**`legado-erp/testes/traduzir-pedido.test.ts`, `traduzir-para-erp.test.ts`** (puros)
18. O pedido ganha `ambiente` (da ficha), `modelo: 55`, `serie` (do ERP ou 1) e o `emitente.cnpj` da ficha; o resto passa **sem alteração** (campo desconhecido continua lá). 19. `emitente.cnpj` diferente da ficha → 400, sem chamar. 20. Cada situação → `status` e `status_focus` do §4.2; os **16 campos** sempre presentes (inclusive `null`); numéricos como número; `ambienteNome` sem acento. 21. `url_pdf` e `url_xml` só com nota autorizada ou cancelada. 22. A carta devolve o formato próprio (`numero_carta_correcao`).

**`legado-erp/testes/nfe-legado.integracao.test.ts`** (app de verdade, NotaBig falsa, token RS256 de teste)
23. As 5 rotas: 401 sem token; **sem** `X-ERP-Versao` passa; `POST` responde 201 e `GET` 200. 24. Emissão feliz (201, `ResultadoNota`, número alocado pela plataforma, CNPJ da ficha enviado à NotaBig). 25. Máquina revogada → 401 mesmo com o corpo inválido; licença sem módulo → 403 do legado. 26. Uma loja não alcança a nota de outra (404 `NOTA_NAO_ENCONTRADA_NA_EMISSORA`). 27. `nfce/*` e `nfse/*` (vários métodos e caminhos): 401 sem token, e com token **501** `DOCUMENTO_NAO_SUPORTADO`, sem chamar a NotaBig. 28. Todo código de `ErroDeNegocio` das FIS-03 a FIS-07 e FIS-09 tem tradução ou cai no aviso (nenhum código novo vaza ao ERP).

**`legado-erp/testes/ref-desconhecida.test.ts`**
29. `consultar`, `cancelar` e `carta-correcao` de `ref` que nem a plataforma nem a NotaBig conhecem: 404 `NOTA_NAO_ENCONTRADA_NA_EMISSORA` (com a `ref`). 30. **Nenhuma** chamada de rede sai para o legado (o teste não configura endereço de legado e falha se a plataforma tentar). 31. O 404 `NOTA_NAO_ENCONTRADA_NA_EMISSORA` não é usado para nenhum outro motivo (ficha ausente e licença ausente têm os códigos próprios do §4.4).

**`legado-erp/testes/config-legado.integracao.test.ts`**
33. `config`: sem ficha, com ficha, certificado vencido e ausente, ficha em ambiente não liberado, NotaBig não configurada; **nunca chama a NotaBig**. 34. `certificado`: envia ao cofre no CNPJ **da ficha** (nunca de outro), grava `certificadoStatus` e `certificadoVencimento`, `valido_ate` da NotaBig; sem ficha 404; token recusado 501; senha, `.pfx` e `csc_token` **não** aparecem em log nem em resposta (varredura). 35. `ativacao`: trava de custo (sem `NFE` não cria ficha), CNPJ de outro cliente (409), ficha criada com `ambiente` 1, `nfse_*` ignorados. 36. `csc` → 501.

**`fiscal/testes/ficha-fiscal-sql.integracao.test.ts`** (PostgreSQL descartável)
37. **Só** as colunas permitidas mudam e só em `empresas_fiscal_config` (compara o estado do `public` antes e depois); `ON CONFLICT` não duplica; CNPJ de outro cliente não é gravado.

**`legado-erp/testes/arquivo-legado.test.ts`**
38. URL assinada válida entrega os bytes sem alteração; assinatura adulterada, vencida ou de outra `ref` → 404 sem pista; a URL **não** contém o token da NotaBig; o endereço vem da requisição.

**`fiscal/testes/idempotencia-do-erp-prisma.integracao.test.ts`**
39. Persistência das 2 tabelas; a PK impede a segunda gravação da mesma chave; o índice da duplicidade; nenhuma escrita no `public` fora da ficha.

**Regressão:** os testes das FIS-01 a FIS-09 e as 50 gravações do backup continuam verdes. O `openapi.json` **não muda** (as rotas antigas não entram nele).

## 11. Perguntas ao usuário

| # | Pergunta | Situação |
|---|----------|----------|
| Q-6 | Aceita a **ADR-003**, **inclusive a exceção de escrita na ficha** (`public.empresas_fiscal_config`, só as colunas da §5.3, num arquivo, até a FIS-12)? | **Respondida (2026-12-14): aceita** |
| Q-7 | Janela de transição? | **Respondida (2026-12-14): transição imediata, sem janela e sem repasse ao legado** (aplicada: §6.5, D-11, ADR-003 decisão 5) |
| Q-8 | Censo e aviso às lojas que usam NFC-e ou NFS-e | **Respondida: as lojas já foram avisadas** |
| Q-9 | O ERP lida com o 501 `DOCUMENTO_NAO_SUPORTADO` nas rotas `nfce/*` e `nfse/*`? | **Respondida: sim** |

(Respondidas antes: dispensa da fase 2; URL assinada; `serie`/`numero`; domínio da requisição; homologação agora e produção na FIS-11; FIS-10 antes da virada; `nfce/nfse` com erro claro e `config` na plataforma nova; todas as lojas de uma vez.)

## 12. Critérios de aceite

- [x] ADR-003 **aceita** (2026-12-14) e Q-6 a Q-9 respondidas
- [ ] Gravações do legado feitas **antes** de qualquer código e conferidas pelo próprio legado; §4.2 a §4.4 revisados por nota de revisão onde a gravação divergir
- [ ] As 5 rotas de NF-e e `config`, `certificado`, `ativacao` respondem **igual às gravações** (status, campos e códigos), com os 16 campos do `ResultadoNota` sempre presentes
- [ ] `nfce/*`, `nfse/*` e `csc` respondem 501 `DOCUMENTO_NAO_SUPORTADO`; `franquia` e `nfe/consumo` ficam marcadas como pendentes da FIS-10
- [ ] Emissão, consulta, cancelamento, inutilização e carta funcionam pela NotaBig falsa, com o CNPJ e o ambiente da ficha e o número alocado pela plataforma
- [ ] Idempotência (`X-Idempotency-Key`) e duplicidade (`X-Confirmar-Duplicidade`) iguais às do legado, inclusive o hash
- [ ] `ref` desconhecida responde 404 `NOTA_NAO_ENCONTRADA_NA_EMISSORA` e **nada** é repassado ao legado
- [ ] Nenhum código de erro do sistema novo chega ao ERP sem tradução
- [ ] Nenhum segredo (token da NotaBig, `Authorization`, senha e `.pfx`, `csc_token`, segredo da URL) em resposta ou log; a URL assinada não contém o token
- [ ] No `public` só a exceção da §5.3 grava; só homologação (ficha em ambiente não liberado é avisada na `config` e recusada na emissão)
- [ ] Nada alterado em `apps/server`, `infra/nginx/*.conf` ou `.env`; `docs/erp-fiscal-contrato.md` criado
- [ ] `npm run typecheck`, `fronteiras`, `openapi:conferir` e `npm run test:api` verdes, rodados uma vez ao fim
- [ ] **Verificação real (usuário):** um ERP de teste, em homologação, emitindo, consultando, cancelando e baixando o XML pelas rotas **antigas**, com a NotaBig de verdade, direto no `api-nova`, até 2026-12-19. **Não verificado** até lá
