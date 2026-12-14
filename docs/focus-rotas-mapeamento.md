# Mapa das rotas de acesso à Focus NFe (FocusAPI)

| Campo | Valor |
|-------|-------|
| Branch analisada | `feat/plataforma` (HEAD em `baca38b`) |
| Data | 2026-12-08 |
| Tipo | Leitura somente: nenhum arquivo do código foi alterado |
| Origem | Sessão Haiku 5.5 (`session_01JH4Pa4eRw7h4Mjqt3SorM5`), organizado depois pela sessão principal |

---

## 1. Resumo

| Indicador | Valor |
|-----------|-------|
| Endpoints distintos da Focus (método + caminho) | **21** |
| Caminhos-modelo distintos (NF-e e NFC-e contam como um só) | **17** |
| Rotas internas que disparam chamadas à Focus | **20** (17 do ERP + 3 do painel) |
| Rotas internas no legado (`apps/server`) | **20 de 20** |
| Rotas internas no sistema novo (`apps/api`) | **0** |
| Endpoints sem nenhuma rota interna (código morto) | **0** |
| Tarefas agendadas que chamam a Focus | **0** |

**Leitura principal:** toda a integração com a Focus está no legado. O `apps/api` não tem nenhuma chamada à Focus, então a migração fiscal ainda precisa criá-la do zero.

---

## 2. Onde fica a integração

| Parte | Arquivo | Observação |
|-------|---------|------------|
| Cliente HTTP da Focus | `apps/server/src/common/focus-nfe/focus-nfe.service.ts` | Todas as 21 chamadas são montadas aqui |
| Serviços fiscais que usam o cliente | `apps/server/src/features/fiscal/` | `fiscal-emissao`, `fiscal-nfse`, `fiscal-municipio`, `fiscal-onboarding`, `fiscal-saude` |
| Proxies do painel | `apps/web/src/app/api/fiscal/*` | Repassam para as rotas `/fiscal/*` do legado |

**Hosts usados por `focus-nfe.service.ts` (linhas 27 a 32):**

| Tipo de chamada | Ambiente de produção (`ambiente = 1`) | Outros ambientes |
|-----------------|---------------------------------------|------------------|
| Notas (`nfe`, `nfce`, `nfse`, `nfsen`) | `api.focusnfe.com.br` | `homologacao.focusnfe.com.br` |
| Município e cadastro de empresa | `api.focusnfe.com.br` | `api.focusnfe.com.br` (por decisão documentada no código, inclusive em homologação) |

**Fora do mapa:** `fiscal-comum.ts` (linhas 83 e 84) tem a função `urlAbsolutaFocus`, que só monta a URL de PDF e XML, sem fazer requisição. Por isso não entrou nas tabelas.

---

## 3. Chamadas que saem para a Focus

Números de linha referem-se a `focus-nfe.service.ts`, onde a URL é montada.

| # | Endpoint na Focus | Método | Arquivo:linha | Função que chama | Rotas internas (tabela 4) | Legado/Novo |
|---|-------------------|--------|---------------|------------------|---------------------------|-------------|
| 1 | `/v2/nfe?ref=` | POST | :120 `emitir` | `FiscalEmissaoService.emitir` (`fiscal-emissao.service.ts:136`) | E1 | Legado |
| 2 | `/v2/nfce?ref=` | POST | :120 `emitir` | `FiscalEmissaoService.emitir` (`:136`) | E2 | Legado |
| 3 | `/v2/nfe/{ref}?completa=1` | GET | :140 `consultar` | `emitir` (`:99`, trava de idempotência) e `consultar` (`:212`) | E1, E3 | Legado |
| 4 | `/v2/nfce/{ref}?completa=1` | GET | :140 `consultar` | `emitir` (`:99`) e `consultar` (`:212`) | E2, E4 | Legado |
| 5 | `/v2/nfe/{ref}/cancelamento` | POST | :152 `cancelar` | `FiscalEmissaoService.cancelar` (`:338`) | E5 | Legado |
| 6 | `/v2/nfce/{ref}/cancelamento` | POST | :152 `cancelar` | `FiscalEmissaoService.cancelar` (`:338`) | E6 | Legado |
| 7 | `/v2/nfe/{ref}/carta_correcao` | POST | :178 `cartaCorrecao` | `FiscalEmissaoService.cartaCorrecao` (`:394`) | E9 | Legado |
| 8 | `/v2/nfe/inutilizacao` | POST | :332 `inutilizar` | `FiscalEmissaoService.inutilizar` (`:478`) | E7 | Legado |
| 9 | `/v2/nfce/inutilizacao` | POST | :332 `inutilizar` | `FiscalEmissaoService.inutilizar` (`:478`) | E8 | Legado |
| 10 | `/v2/nfsen?ref=` | POST | :203 `emitirNfsen` | `FiscalNfseService.enviar` (`fiscal-nfse.service.ts:172`, ficha NACIONAL) | E10 | Legado |
| 11 | `/v2/nfsen/{ref}` | GET | :212 `consultarNfsen` | `FiscalNfseService.buscar` (`:154` e `:195`) | E10, E11 | Legado |
| 12 | `/v2/nfsen/{ref}` | DELETE | :225 `cancelarNfsen` | `FiscalNfseService.desfazer` (`:220`) | E12 | Legado |
| 13 | `/v2/nfse?ref=` | POST | :246 `emitirNfseMunicipal` | `FiscalNfseService.enviar` (`:172`, ficha MUNICIPAL) | E10 | Legado |
| 14 | `/v2/nfse/{ref}` | GET | :255 `consultarNfseMunicipal` | `FiscalNfseService.buscar` (`:154` e `:195`) | E10, E11 | Legado |
| 15 | `/v2/nfse/{ref}` | DELETE | :264 `cancelarNfseMunicipal` | `FiscalNfseService.desfazer` (`:220`) | E12 | Legado |
| 16 | `https://api.focusnfe.com.br/v2/municipios/{ibge}` | GET | :281 `consultarMunicipio` | `FiscalMunicipioService.obter` (`fiscal-municipio.service.ts:105`) | E13, E16, P1 | Legado |
| 17 | `https://api.focusnfe.com.br/v2/municipios?sigla_uf=&nome_municipio=` | GET | :300 `buscarMunicipioPorNome` | `FiscalMunicipioService.codigoDoEmitente` (`:81`) | E16 (só sem código IBGE) | Legado |
| 18 | `https://api.focusnfe.com.br/v2/empresas?cnpj=` | GET | :384 `buscarEmpresaPorCnpj` | `prepararCadastroNaFocus` (`fiscal-onboarding.service.ts:679`), `ativarEmissao` (`:369`), `lerFocus` (`fiscal-saude.service.ts:225`) | E14, E15, E16, E17, P3 (só sem id na ficha) | Legado |
| 19 | `https://api.focusnfe.com.br/v2/empresas` | POST | :424 `criarEmpresa` | `ativarEmissao` (`fiscal-onboarding.service.ts:425`) | E16 (só se a empresa não existe) | Legado |
| 20 | `https://api.focusnfe.com.br/v2/empresas/{id}` | GET | :438 `consultarEmpresa` | `lerFocus` (`fiscal-saude.service.ts:234`) | E14, P3 | Legado |
| 21 | `https://api.focusnfe.com.br/v2/empresas/{id}` | PUT | :451 `atualizarEmpresa` | `enviarCertificado` (`fiscal-onboarding.service.ts:180`), `ativarEmissao` (`:422`), `cadastrarCsc` (`:565`), `trocarRotaDaFicha` (`fiscal-municipio.service.ts:203`) | E15, E16, E17, P2 | Legado |

**Observação:** não há chamada HTTP à Focus fora de `focus-nfe.service.ts`.

---

## 4. Rotas internas que disparam chamadas

Legenda: **E*** = rota do ERP. **P*** = rota do painel. "Quem chama" das rotas E* é inferido pelo `@Public()` com `ErpLicencaGuard` e pelos comentários dos controllers. O código do ERP desktop não está neste repositório.

| Rota interna | Método | Quem chama | Legado/Novo | Controller → serviço | Chamadas à Focus (#) |
|--------------|--------|------------|-------------|----------------------|----------------------|
| E1 `/erp/fiscal/nfe/emitir` | POST | ERP | Legado | `fiscal.controller.ts:72-73` → `emitir` (`fiscal-emissao.service.ts:22`) | 3, 1 |
| E2 `/erp/fiscal/nfce/emitir` | POST | ERP | Legado | `fiscal.controller.ts:72-73` → `emitir` | 4, 2 |
| E3 `/erp/fiscal/nfe/consultar` | GET | ERP | Legado | `fiscal.controller.ts:90-91` → `consultar` (`:207`) | 3 |
| E4 `/erp/fiscal/nfce/consultar` | GET | ERP | Legado | `fiscal.controller.ts:90-91` → `consultar` | 4 |
| E5 `/erp/fiscal/nfe/cancelar` | POST | ERP | Legado | `fiscal.controller.ts:99-100` → `cancelar` (`:327`) | 5 |
| E6 `/erp/fiscal/nfce/cancelar` | POST | ERP | Legado | `fiscal.controller.ts:99-100` → `cancelar` | 6 |
| E7 `/erp/fiscal/nfe/inutilizar` | POST | ERP | Legado | `fiscal.controller.ts:116-117` → `inutilizar` (`:453`) | 8 |
| E8 `/erp/fiscal/nfce/inutilizar` | POST | ERP | Legado | `fiscal.controller.ts:116-117` → `inutilizar` | 9 |
| E9 `/erp/fiscal/nfe/carta-correcao` | POST | ERP | Legado | `fiscal.controller.ts:174-175` → `cartaCorrecao` (`:391`); só NF-e | 7 |
| E10 `/erp/fiscal/nfse/emitir` | POST | ERP | Legado | `fiscal-nfse.controller.ts:59-60` → `FiscalNfseService.emitir` (`fiscal-nfse.service.ts:115`) | 10 ou 13, junto de 11 ou 14 |
| E11 `/erp/fiscal/nfse/consultar` | GET | ERP | Legado | `fiscal-nfse.controller.ts:70-71` → `consultar` (`:191`) | 11 ou 14 |
| E12 `/erp/fiscal/nfse/cancelar` | POST | ERP | Legado | `fiscal-nfse.controller.ts:75-76` → `cancelar` (`:215`) | 12 ou 15 |
| E13 `/erp/fiscal/nfse/municipio` | GET | ERP | Legado | `fiscal-nfse.controller.ts:85-86` → `exigenciasDaLicenca` (`fiscal-municipio.service.ts:128`) → `obter` (`:133`); condicional (cache com mais de 1 dia ou inexistente) | 16 |
| E14 `/erp/fiscal/nfse/habilitacao` | GET | ERP | Legado | `fiscal-nfse.controller.ts:95-96` → `nfseDaLicenca` (`fiscal-saude.service.ts:171`) → `lerFocus` (`:179`) | 18 (sem id), 20 |
| E15 `/erp/fiscal/certificado` | POST | ERP | Legado | `fiscal.controller.ts:268-269` → `enviarCertificado` (`fiscal-onboarding.service.ts:172`) → `prepararCadastroNaFocus` (`:173`) | 18 (sem id), 21 |
| E16 `/erp/fiscal/ativacao` | POST | ERP | Legado | `fiscal.controller.ts:284-285` → `ativarEmissao` (`fiscal-onboarding.service.ts:294`) | 18 (`:369`), 17 e 16 (`cidadeDaNfse`, `:389`, só com módulo NFSE), 21 (`:422`) ou 19 (`:425`) |
| E17 `/erp/fiscal/csc` | POST | ERP | Legado | `fiscal.controller.ts:309-310` → `cadastrarCsc` (`fiscal-onboarding.service.ts:543`) → `prepararCadastroNaFocus` (`:544`) | 18 (sem id), 21 (`:565`) |
| P1 `/fiscal/municipios/:ibge/atualizar` | POST | Painel (`apps/web/src/app/api/fiscal/municipios/[ibge]/atualizar/route.ts`; tela em `apps/web/src/app/fiscal/municipios/page.tsx:104` e `:210`) | Legado | `fiscal-admin.controller.ts:156-158` → `obter({forcar: true})` (`fiscal-municipio.service.ts:96`, `:105`) | 16 |
| P2 `/fiscal/clientes/:id/nfse-rota` | POST | Painel (`apps/web/src/app/api/fiscal/clientes/[id]/nfse-rota/route.ts`; tela em `ModalPerfilCliente.tsx:781`) | Legado | `fiscal-admin.controller.ts:175-177` → `trocarRotaDaFicha` (`fiscal-municipio.service.ts:193`) | 21 (`:203`) |
| P3 `/fiscal/clientes/:id/saude` | GET | Painel (`apps/web/src/app/api/fiscal/clientes/[id]/saude/route.ts`; tela em `ModalPerfilCliente.tsx:864`) | Legado | `fiscal-admin.controller.ts:112-114` → `saudeDoCliente` (`fiscal-saude.service.ts:91`, `:110`) → `lerFocus` | 18 (sem id), 20 |

### Rotas que NÃO chamam a Focus (verificado no código)

- `GET /erp/fiscal/config`: lê só o banco.
- `GET /erp/fiscal/franquia`
- `GET /erp/fiscal/nfe/consumo`, `GET /erp/fiscal/nfce/consumo` e `GET /erp/fiscal/nfse/consumo`
- `GET /fiscal/municipios` (`listar`)
- `PATCH /fiscal/municipios/:ibge` (`decidir`)
- `GET /fiscal/licencas/:id/consumo` e `GET /fiscal/licencas/:id/franquia`
- `POST /fiscal/licencas/:id/notas-extras`
- `POST /fiscal/excedentes/fechar`

---

## 5. Endpoints sem rota interna

**Nenhum.** Os 21 endpoints têm pelo menos uma rota que os dispara, e os 17 métodos públicos de `FocusNfeService` têm chamador.

Três endpoints (#16, #17 e #19) só disparam em condições específicas: cache de município vencido, emitente sem código IBGE, ou empresa que ainda não existe na Focus. Isso é uso condicional, não código morto.

---

## 6. Tarefas agendadas

Nenhuma tarefa agendada chama a Focus. O único cron fiscal, `fiscal-excedente.service.ts:45` (`fecharMesAnterior`), fala com Stripe e e-mail.

---

## 7. O que não foi confirmado

| # | Ponto | Por que não foi confirmado |
|---|-------|----------------------------|
| 1 | Quem chama de fato as rotas E* | O ERP desktop não está neste repositório. A atribuição "ERP" vem do guard e dos comentários dos controllers. |
| 2 | Que os endpoints existem e se comportam assim na Focus | Confirmado só o que o código envia. Os comentários citam `doc.focusnfe.com.br`, mas a documentação não foi consultada. Caminhos, métodos e campos não foram validados. |
| 3 | Caminhos condicionais em produção | O banco de produção não foi consultado. Não se sabe quais fichas caem em `nfseRota`, `ambiente`, cache de município ou `focusEmpresaId` nulo, o que decide se #16, #17, #18 e #19 disparam. |
| 4 | Valor de `ambiente` por ficha | Assumido: `ambiente 1 = produção`, qualquer outro valor = homologação, conforme `getBaseUrl` e `ehMunicipal`. O valor real em produção não foi verificado. |
| 5 | Roteamento do nginx | Pela regra do `CLAUDE.md`, `/erp/*` e `/fiscal/*` vão para o legado. `infra/nginx/` não foi lido. |
| 6 | Testes | `apps/server/test/focus-nfe/` e `apps/server/test/fiscal/` mockam o serviço e ficaram fora do mapa. |

---

## 8. Implicações para a refatoração fiscal

- Como toda a integração está em `focus-nfe.service.ts`, o cliente pode ser portado como um único módulo, com os mappers e os testes já existentes.
- As 21 chamadas e as 20 rotas precisam de um mapeamento de rota a rota para a migração, porque o `apps/api` ainda não tem nenhuma delas.
- A NotaBig substitui a Focus (decisão registrada). Para isso, o contrato da NotaBig precisa cobrir ao menos os mesmos casos de uso: emissão, consulta, cancelamento, inutilização, carta de correção, NFS-e municipal e nacional, e cadastro de empresa.
- Os pontos da seção 7 (sobretudo 2, 3 e 4) precisam ser confirmados antes de a migração começar, porque afetam quais chamadas realmente acontecem em produção.
