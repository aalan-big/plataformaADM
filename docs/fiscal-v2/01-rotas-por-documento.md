# Fiscal v2 · 01. Rotas por documento

| Campo | Valor |
|-------|-------|
| Tipo | Levantamento (somente leitura: nenhum código foi alterado) |
| Base | `feat/plataforma`, commit `b7aa5fa` |
| Fontes | Controllers e serviços do legado (`apps/server/src/features/fiscal/`), `apps/server/src/common/focus-nfe/focus-nfe.service.ts`, [`docs/focus-rotas-mapeamento.md`](../focus-rotas-mapeamento.md), especificação NotaBig (REQ-01 a REQ-15) |
| Complementa | [`02-planejamento-nfe-mvp.md`](./02-planejamento-nfe-mvp.md) |

**Como ler:** "Focus" é a chamada que o legado faz hoje. "NotaBig" é o requisito equivalente na especificação. "Destino" é onde a rota deve ficar na v2. Linhas no formato `arquivo:linha`.

---

## 1. Visão geral

| Grupo | Rotas do ERP | Rotas do painel | Observação |
|-------|--------------|-----------------|------------|
| NF-e (módulo `NFE`) | 6 | — | Única com carta de correção |
| NFC-e (módulo `NFCE`) | 5 | — | Sem carta de correção (a legislação não tem o evento) |
| NFS-e (módulo `NFSE`) | 6 | — | Duas rotas na Focus, escolhidas pela ficha (nacional ou municipal) |
| Compartilhadas (sem módulo de documento) | 5 | — | Configuração, certificado, ativação e CSC |
| Painel (`/fiscal/*` e cadastro de cliente) | — | 10 | Franquia, excedentes, saúde, municípios |
| **Total** | **22** | **10** | |

Chamadas à Focus: **21 endpoints distintos** (método + caminho), que dão **17 caminhos-modelo** quando NF-e e NFC-e são contados como um só. Esse número vem do mapa já existente em `docs/focus-rotas-mapeamento.md`.

---

## 2. NF-e (módulo `NFE`)

Controller: `FiscalController` em `@Controller('erp/fiscal/nfe')` (`fiscal.controller.ts:160`). Guards: `ErpLicencaGuard` e `ModuloGuard`, com `@RequerModulo(MODULO_NFE)`. A classe-base `FiscalErpControllerBase` dá as cinco primeiras rotas, e a carta de correção fica só na NF-e.

| # | Rota do ERP | Método | Handler (arquivo:linha) | Chamadas à Focus | Requisito NotaBig | Destino v2 |
|---|-------------|--------|--------------------------|------------------|-------------------|------------|
| N1 | `/erp/fiscal/nfe/emitir` | POST | `fiscal.controller.ts:72` → `FiscalEmissaoService.emitir` (`fiscal-emissao.service.ts:22`) | 1. `GET /v2/nfe/{ref}?completa=1` (trava de idempotência, `:99`). 2. `POST /v2/nfe?ref=` (`:136`) | REQ-01 | **MVP** |
| N2 | `/erp/fiscal/nfe/consultar?ref=` | GET | `:90` → `consultar` (`:207`) | `GET /v2/nfe/{ref}?completa=1` (`:212`) | REQ-03 | **MVP** |
| N3 | `/erp/fiscal/nfe/cancelar` | POST | `:99` → `cancelar` (`:327`) | `POST /v2/nfe/{ref}/cancelamento` (`:338`) | REQ-04 | **MVP** |
| N4 | `/erp/fiscal/nfe/inutilizar` | POST | `:116` → `inutilizar` (`:453`) | `POST /v2/nfe/inutilizacao` (`:478`) | REQ-06 | **MVP** |
| N5 | `/erp/fiscal/nfe/carta-correcao` | POST | `:174` → `cartaCorrecao` (`:391`) | `POST /v2/nfe/{ref}/carta_correcao` (`:394`) | REQ-05 | **MVP** |
| N6 | `/erp/fiscal/nfe/consumo` | GET | `:141` → `FiscalCotaService.consumoMensal` | Nenhuma (só banco) | Fora da NotaBig (franquia fica na plataforma) | Fica na plataforma, módulo `fiscal` |

**Regras que estas rotas carregam (e que a v2 precisa manter):**

- `emitir` confere se o CNPJ do emitente bate com a ficha (`fiscal-emissao.service.ts:~50`). Um ERP adulterado não emite em nome de outro CNPJ.
- A ordem é: idempotência (`X-Idempotency-Key`) → cota → franquia → duplicidade (hash da venda, `X-Confirmar-Duplicidade`) → trava na Focus. A cota vem depois da idempotência de propósito: reenviar uma nota já aceita não pode ser barrado por cota.
- Cota só é cobrada em **produção** (`AMBIENTE_PRODUCAO`). Homologação passa direto.
- `inutilizar` não tem `ref`. Sua proteção depende só do cabeçalho `X-Idempotency-Key` (ver §9).

---

## 3. NFC-e (módulo `NFCE`)

Controller: `FiscalNfceController` em `@Controller('erp/fiscal/nfce')` (`fiscal.controller.ts:191`). Herda da mesma classe-base da NF-e, com `RequerModulo(MODULO_NFCE)`. Cota e módulo são **separados** da NF-e: uma nota de balcão não pode consumir a franquia de NF-e.

| # | Rota do ERP | Método | Handler | Chamadas à Focus | Requisito NotaBig | Destino v2 |
|---|-------------|--------|---------|------------------|-------------------|------------|
| C1 | `/erp/fiscal/nfce/emitir` | POST | Herdado (`fiscal.controller.ts:72`) → `emitir` | `GET /v2/nfce/{ref}?completa=1` e `POST /v2/nfce?ref=` | REQ-02 | Fase 2 (depois do MVP) |
| C2 | `/erp/fiscal/nfce/consultar` | GET | Herdado (`:90`) | `GET /v2/nfce/{ref}?completa=1` | REQ-03 | Fase 2 |
| C3 | `/erp/fiscal/nfce/cancelar` | POST | Herdado (`:99`) | `POST /v2/nfce/{ref}/cancelamento` | REQ-04 | Fase 2 |
| C4 | `/erp/fiscal/nfce/inutilizar` | POST | Herdado (`:116`) | `POST /v2/nfce/inutilizacao` | REQ-06 | Fase 2 |
| C5 | `/erp/fiscal/nfce/consumo` | GET | Herdado (`:141`) | Nenhuma | — | Plataforma |

**Diferenças da NFC-e que não aparecem nas rotas:**

- **CSC** (`csc_id` e `csc_token`): cadastrado pela rota compartilhada `POST /erp/fiscal/csc` (§5). A Focus guarda o CSC na empresa (`PUT /v2/empresas/{id}`), e a plataforma não guarda. A NotaBig pede o mesmo (REQ-12).
- **Emitente**: vem em `cnpj_emitente`, e não em `emitente.cnpj` como na NF-e (`fiscal-emissao.service.ts:~55`). O mapper precisa tratar os dois.
- **Sem carta de correção**: a rota não existe de propósito, para o ERP não ler um 404 como "a plataforma ainda não recebe carta".

---

## 4. NFS-e (módulo `NFSE`)

Controller: `FiscalNfseController` em `@Controller('erp/fiscal/nfse')` (`fiscal-nfse.controller.ts:30`). **Não herda** da classe-base da NF-e (a NFS-e não tem inutilização nem carta).

| # | Rota do ERP | Método | Handler | Chamadas à Focus | Requisito NotaBig | Destino v2 |
|---|-------------|--------|---------|------------------|-------------------|------------|
| S1 | `/erp/fiscal/nfse/emitir` | POST | `fiscal-nfse.controller.ts:59` → `FiscalNfseService.emitir` (`fiscal-nfse.service.ts:115`) | Nacional: `POST /v2/nfsen?ref=`. Municipal: `POST /v2/nfse?ref=` (`fiscal-nfse.service.ts:99-100`) | REQ-07 / REQ-08 | Fase 4 |
| S2 | `/erp/fiscal/nfse/consultar?ref=` | GET | `:70` → `consultar` (`:191`) | Nacional: `GET /v2/nfsen/{ref}`. Municipal: `GET /v2/nfse/{ref}` (`:105-106`) | REQ-07 / REQ-08 | Fase 4 |
| S3 | `/erp/fiscal/nfse/cancelar` | POST | `:75` → `cancelar` (`:215`) | Nacional: `DELETE /v2/nfsen/{ref}`. Municipal: `DELETE /v2/nfse/{ref}` (`:111-112`) | REQ-07 / REQ-08 (decisão D4) | Fase 4 |
| S4 | `/erp/fiscal/nfse/municipio` | GET | `:85` → `FiscalMunicipioService.exigenciasDaLicenca` (`fiscal-municipio.service.ts:128`) | `GET /v2/municipios/{ibge}` (só com cache vencido, `:105`) | REQ-09 | Fase 4 |
| S5 | `/erp/fiscal/nfse/habilitacao` | GET | `:95` → `FiscalSaudeService.nfseDaLicenca` (`fiscal-saude.service.ts:171`) | `GET /v2/empresas/{id}` (`:234`) | REQ-14 | Fase 4 |
| S6 | `/erp/fiscal/nfse/consumo` | GET | `:100` → `consumoMensal(MODULO_NFSE)` | Nenhuma | — | Plataforma |

**Diferenças da NFS-e:**

- **Rota por empresa, não por nota**: o campo `nfseRota` (`nacional` ou `municipal`) fica na ficha. Trocar a rota não muda notas já emitidas (REQ-13).
- **Payload diferente**: a DPS (nacional) e o RPS (municipal) não têm `items`. Têm `descricao_servico` e `valor_servico` (`fiscal.schema.ts`, `emitirNfseSchema`). Por isso a validação do ERP não reusa a da NF-e.
- **Código de tributação e alíquota** variam por município, e a rota `municipio` (S4) é que diz quais campos são exigidos.
- O cancelamento usa **`POST` no ERP** e **`DELETE` na Focus**. Ver a divergência V4 em `02-planejamento-nfe-mvp.md` §4.

---

## 5. Compartilhadas (sem módulo de documento)

Controller: `FiscalConfigController` em `@Controller('erp/fiscal')` (`fiscal.controller.ts:210`). Guard só `ErpLicencaGuard`, **sem** `ModuloGuard`. Isso é de propósito: quem ainda não emite é quem mais precisa dessas rotas, e um 403 de módulo chegaria ao ERP como recusa do certificado ou do CSC.

| # | Rota do ERP | Método | Handler | Chamadas à Focus | Requisito NotaBig | Destino v2 |
|---|-------------|--------|---------|------------------|-------------------|------------|
| X1 | `/erp/fiscal/config` | GET | `:217` → `FiscalOnboardingService.configFiscal` | Nenhuma | REQ-10 (leitura) | Fase 3 (núcleo) |
| X2 | `/erp/fiscal/franquia` | GET | `:227` → `FiscalFranquiaService.situacao` | Nenhuma | Fora da NotaBig | Plataforma |
| X3 | `/erp/fiscal/certificado` | POST | `:268` → `enviarCertificado` (`fiscal-onboarding.service.ts:172`) | `GET /v2/empresas?cnpj=` (sem id na ficha) e `PUT /v2/empresas/{id}` (`:180`) | REQ-11 | **MVP** (para NF-e) |
| X4 | `/erp/fiscal/ativacao` | POST | `:284` → `ativarEmissao` (`fiscal-onboarding.service.ts:294`) | Até 4 chamadas: `GET /v2/empresas?cnpj=`, `GET /v2/municipios?...` (só NFS-e), `PUT` ou `POST /v2/empresas` | REQ-10, REQ-11, REQ-14 | **MVP** (para NF-e), com cuidado (§9) |
| X5 | `/erp/fiscal/csc` | POST | `:309` → `cadastrarCsc` (`:543`) | `GET /v2/empresas?cnpj=` e `PUT /v2/empresas/{id}` (`:565`) | REQ-12 | Fase 2 (NFC-e) |

---

## 6. Painel (admin, `/fiscal/*`)

O painel nunca chama a Focus direto. Estas rotas usam os mesmos serviços, com o token do cookie.

| # | Rota | Método | Handler (arquivo:linha) | Focus | Destino v2 |
|---|------|--------|--------------------------|-------|------------|
| A1 | `/fiscal/licencas/:id/consumo` | GET | `fiscal-admin.controller.ts:56` | Não | Plataforma |
| A2 | `/fiscal/licencas/:id/notas-extras` | POST | `:63` | Não | Plataforma |
| A3 | `/fiscal/licencas/:id/franquia` | GET | `:70` | Não | Plataforma |
| A4 | `/fiscal/excedentes/fechar` | POST | `:96` | Não (fala com Stripe e e-mail) | Cobrança |
| A5 | `/fiscal/clientes/:id/saude` | GET | `:112` (`FiscalSaudeController`) | `GET /v2/empresas/{id}` | Fiscal (painel) |
| A6 | `/fiscal/clientes/:id/nfse-rota` | POST | `:175` (`FiscalRotaNfseController`) | `PUT /v2/empresas/{id}` | Fiscal (painel) |
| A7 | `/fiscal/municipios` | GET | `:150` | Não | Fiscal (painel) |
| A8 | `/fiscal/municipios/:ibge/atualizar` | POST | `:156` | `GET /v2/municipios/{ibge}` | Fiscal |
| A9 | `/fiscal/municipios/:ibge` | PATCH | `:161` | Não | Fiscal |
| A10 | `/clientes/:id/configuracao-fiscal` | PATCH | Controller de cliente (fora de `features/fiscal/`) | Não confirmado | Identidade ou fiscal (decidir) |

---

## 7. Endpoints da Focus usados, por documento

| Documento | Endpoint | Método | Quem usa (rota interna) |
|-----------|----------|--------|-------------------------|
| NF-e | `/v2/nfe?ref=` | POST | N1 |
| NF-e | `/v2/nfe/{ref}?completa=1` | GET | N1 (trava), N2 |
| NF-e | `/v2/nfe/{ref}/cancelamento` | POST | N3 |
| NF-e | `/v2/nfe/inutilizacao` | POST | N4 |
| NF-e | `/v2/nfe/{ref}/carta_correcao` | POST | N5 |
| NFC-e | `/v2/nfce?ref=` | POST | C1 |
| NFC-e | `/v2/nfce/{ref}?completa=1` | GET | C1 (trava), C2 |
| NFC-e | `/v2/nfce/{ref}/cancelamento` | POST | C3 |
| NFC-e | `/v2/nfce/inutilizacao` | POST | C4 |
| NFS-e nacional | `/v2/nfsen?ref=` | POST | S1 |
| NFS-e nacional | `/v2/nfsen/{ref}` | GET | S2 |
| NFS-e nacional | `/v2/nfsen/{ref}` | DELETE | S3 |
| NFS-e municipal | `/v2/nfse?ref=` | POST | S1 |
| NFS-e municipal | `/v2/nfse/{ref}` | GET | S2 |
| NFS-e municipal | `/v2/nfse/{ref}` | DELETE | S3 |
| Município | `/v2/municipios/{ibge}` | GET | S4, A8 |
| Município | `/v2/municipios?sigla_uf=&nome_municipio=` | GET | S4 (só sem IBGE) |
| Empresa | `/v2/empresas?cnpj=` | GET | X3, X4, X5, A5 |
| Empresa | `/v2/empresas` | POST | X4 (só se a empresa não existe) |
| Empresa | `/v2/empresas/{id}` | GET | S5, A5 |
| Empresa | `/v2/empresas/{id}` | PUT | X3, X4, X5, A6 |

Detalhe por caminho e linha: [`docs/focus-rotas-mapeamento.md`](../focus-rotas-mapeamento.md).

---

## 8. Matriz: rota × documento

| Rota | NF-e | NFC-e | NFS-e | Compartilhada |
|------|:----:|:-----:|:-----:|:-------------:|
| emitir | ✔ | ✔ | ✔ | |
| consultar | ✔ | ✔ | ✔ | |
| cancelar | ✔ | ✔ | ✔ | |
| inutilizar | ✔ | ✔ | — | |
| carta-correcao | ✔ | — | — | |
| consumo | ✔ | ✔ | ✔ | |
| municipio | — | — | ✔ | |
| habilitacao | — (falta) | — (falta) | ✔ | |
| config / franquia | | | | ✔ |
| certificado / ativacao / csc | | | | ✔ |

**Lacuna:** a habilitação por tipo (REQ-14) só existe para NFS-e. NF-e e NFC-e não têm rota de habilitação para o ERP.

---

## 9. O que o ERP depende e não pode mudar

Estes pontos são contrato com as lojas (`CLAUDE.md`: o ERP não atualiza junto com o repositório).

| Item | Valor atual | Observação |
|------|-------------|------------|
| Campos de `ResultadoNota` | `status`, `status_focus`, `tipoDocumento`, `ambiente`, `ambienteNome`, `chave_acesso`, `protocolo`, `numero`, `serie`, `url_pdf`, `url_xml`, `qrcode`, `url_consulta`, `codigo_sefaz`, `mensagem_sefaz`, `erros` | Fonte: `fiscal-comum.ts` |
| Valores de `status` | `processando`, `autorizado`, `cancelado`, `erro` | **Normalizados**. A Focus manda `processando_autorizacao`, `denegado`, `erro_autorizacao` etc. em `status_focus` |
| Erro de validação | HTTP 400, `{ erro: 'Estrutura JSON inválida', detalhes: [{ campo, mensagem }] }` | Não tem `codigo` |
| Cota esgotada | HTTP 402 | Mensagem em português |
| Duplicidade suspeita | HTTP 409 `NOTA_DUPLICADA_SUSPEITA` | Confirmação por `X-Confirmar-Duplicidade: sim` |
| Idempotência | Cabeçalho `X-Idempotency-Key` (opcional, mínimo 8 caracteres) | Sem o cabeçalho, a `ref` é a trava |
| Ambiente | `1` = produção, `2` = homologação | Padrão da ficha é **produção** desde 06/10/2026 |
| URLs de XML e PDF | Absolutas, com o domínio da Focus | Com a NotaBig, o domínio muda para notas novas |

---

## 10. O que não foi confirmado

| # | Ponto | Por que não foi confirmado |
|---|-------|----------------------------|
| 1 | Quem chama as rotas `/erp/*` e o que o ERP faz com `status = processando` | O código do ERP (Python) não está neste repositório |
| 2 | Quantas lojas usam cada documento (NF-e só, NFC-e, NFS-e) | Exige rodar `scripts/censo-fiscal.ts` contra o banco. Não rodei: o harness proíbe script que fala com dados sem confirmação |
| 3 | Contrato da NotaBig | Chegou um **exemplo** de OpenAPI (`docs/notabig-openapi.exemplo.yaml`), que o próprio arquivo diz não ser o contrato oficial. Usado na §11 |
| 4 | Valor real de `ambiente` nas fichas de produção | Não consultei o banco |
| 5 | Comportamento do Focus para ref já `erro_autorizacao` | O código devolve a nota existente, mesmo com erro. Isto bate com o que a especificação NotaBig pede (§5) |

---

## 11. Equivalência com o exemplo de OpenAPI da NotaBig

Fonte: `docs/notabig-openapi.exemplo.yaml` (exemplo, **não** contrato). A tabela mostra o caminho que o mapper da NotaBig teria de chamar para cada rota de hoje.

| Rota do ERP (hoje) | Caminho no exemplo da NotaBig | Método | Diferença que o mapper precisa tratar |
|--------------------|-------------------------------|--------|----------------------------------------|
| N1 `nfe/emitir` | `/v1/nfe` | POST | `ref` vai na query (`Referencia`). Resposta 202 (nova) ou 200 (existente) |
| N2 `nfe/consultar` | `/v1/nfe/{ref}` | GET | Precisa de `completa=true` para XML e PDF. **Sem `protocolo`** (V11) |
| N3 `nfe/cancelar` | `/v1/nfe/{ref}/cancelamento` | POST | Justificativa de 15 a 255 caracteres |
| N4 `nfe/inutilizar` | `/v1/nfe/inutilizacao` | POST | `Idempotency-Key` obrigatório; `cnpj` no corpo, vindo da ficha (V13) |
| N5 `nfe/carta-correcao` | `/v1/nfe/{ref}/carta-correcao` | POST | **202**, assíncrona (V15). Hífen, e não `_` |
| C1 a C4 (NFC-e) | `/v1/nfce`, `/v1/nfce/{ref}`, `/v1/nfce/{ref}/cancelamento`, `/v1/nfce/inutilizacao` | — | Sem `qrcode` na resposta (V12) |
| S1 `nfse/emitir` | `/v1/nfse/nacional` ou `/v1/nfse/municipal` | POST | Duas rotas, escolhidas pela ficha (`rota_nfse`) |
| S2 `nfse/consultar` | `/v1/nfse/nacional/{ref}` ou `/v1/nfse/municipal/{ref}` | GET | Igual ao anterior |
| S3 `nfse/cancelar` | `/v1/nfse/nacional/{ref}` ou `/v1/nfse/municipal/{ref}` | DELETE | Verbo `DELETE` (ver V4 em `02-planejamento-nfe-mvp.md`) |
| S4 `nfse/municipio` | `/v1/municipios/{codigo_ibge}` | GET | Também `/v1/municipios` (busca por nome e UF) |
| X3 `certificado` | `/v1/empresas/{id}` | PUT | Certificado é campo da empresa, só de escrita |
| X4 `ativacao` | `/v1/empresas` (GET e POST) e `/v1/empresas/{id}` (GET e PUT) | — | Sem caminho de habilitação (V9) |
| X5 `csc` | `/v1/empresas/{id}` | PUT | CSC é campo da empresa, só de escrita |

**Leitura:** certificado e CSC não precisam de caminho próprio na NotaBig: entram pelo cadastro da empresa. A habilitação (REQ-14) é o que falta no exemplo.
