# Fiscal v2 · 02. Planejamento e MVP de NF-e

| Campo | Valor |
|-------|-------|
| Tipo | Proposta para decisão. Nenhum código foi alterado |
| Data | 2026-12-09 |
| Base | `feat/plataforma` (após o merge com `b92f2c5`, que trouxe os documentos da NotaBig) |
| Insumos | Especificação NotaBig (`docs/notabig-especificacao-integracao.md`, decisões D1 a D5), lista de serviços (`docs/notabig-servicos.md`, pontos A1 a A4), exemplo de OpenAPI (`docs/notabig-openapi.exemplo.yaml`), Plano de Refatoração (25/11/2026), [`01-rotas-por-documento.md`](./01-rotas-por-documento.md) |
| Status | **Parcial.** E1 a E5 respondidas em 2026-12-11 (seção 8). Decisões 1 a 3 da seção 5: aceitas as recomendações (ADRs a escrever) |

**Convenção de nomes neste documento:** `D1…D5` são as decisões da **NotaBig**. `V1…V20` são as **divergências** entre plano, especificação, OpenAPI e código. `P1…P5` são as **pré-condições** do MVP.

---

## 0. Resumo

1. **Os três documentos compartilham o ciclo de vida da nota e diferem no conteúdo.** Recomendo um **núcleo compartilhado** (idempotência, cota, consulta, cancelamento, registro) com **tradução separada por tipo** (payload, carta, CSC, município). Não recomendo um serviço único para os três.
2. **A arquitetura cabe no plano**: um módulo `fiscal` no monólito modular (camadas `dominio/aplicacao/portas/infra/http`) e um adaptador `legado-erp` para as rotas de NF-e e as compartilhadas.
3. **O MVP de NF-e tem 8 etapas (M0 a M7).** O primeiro gargalo não é código: são as respostas da NotaBig e a decisão sobre a ordem. O código começa só depois de M0 e M1.
4. **Três pontos não estão no plano atual e pedem decisão formal (ADR):** troca de provedor (Focus → NotaBig), a fase do fiscal (o plano diz "por último", o harness diz fase 3) e o formato de erro.
5. **Risco novo que o plano não previa:** o rollback no nginx não desfaz a troca de provedor. Uma nota emitida na NotaBig não pode ser consultada pelo legado, que só conhece a Focus (§2.4).
6. **O OpenAPI de exemplo, que chegou depois da primeira versão deste documento, muda o quadro em três pontos:**
   - a **consulta da nota não devolve `protocolo`** (só a inutilização devolve), e o ERP usa o protocolo para imprimir e arquivar. **Bloqueia o MVP** (V11);
   - o **`Idempotency-Key` é obrigatório** na inutilização da NotaBig, então o adaptador sempre precisa mandar uma chave (V8). A regra de reserva deixa de ser opcional;
   - a **carta de correção vira assíncrona** (202), enquanto a Focus a devolve síncrona (V15). Isso muda a leitura do ERP.

---

## 1. Módulos compartilhados × específicos (passo 2)

### 1.1 Matriz

| Componente | NF-e | NFC-e | NFS-e | Veredito |
|------------|:----:|:-----:|:-----:|----------|
| Configuração da empresa (`EmpresaFiscalConfig`, ambiente, CNPJ) | ✔ | ✔ | ✔ | **Compartilhar** |
| Cadastro da empresa no provedor (criar, consultar, atualizar) | ✔ | ✔ | ✔ | **Compartilhar** (porta `ProvedorDeEmpresa`) |
| Certificado A1 e CSC (via `PUT /v1/empresas/{id}`) | ✔ | ✔ | ✔ | **Compartilhar** (CSC só faz sentido na NFC-e) |
| Rota da NFS-e (nacional ou municipal) | — | — | ✔ | Só NFS-e |
| Município e exigências | — | — | ✔ | Só NFS-e |
| Tradução do payload | ✔ | ✔ | ✔ (outro formato) | **Separar** (um mapper por tipo) |
| Idempotência por `ref` | ✔ | ✔ | ✔ | **Compartilhar** |
| Idempotência por cabeçalho de chave | ✔ | ✔ | ✔ | **Compartilhar** |
| Duplicidade (hash da venda) | ✔ | ✔ | ✔ | **Compartilhar** |
| Cota e franquia (`ConsumoFiscal` por `tipoDocumento`) | ✔ | ✔ | ✔ | **Compartilhar a lógica**, contador separado por tipo |
| Consulta e `ResultadoNota` | ✔ | ✔ | ✔ | **Compartilhar** |
| Cancelamento (justificativa de 15 a 255 caracteres) | ✔ | ✔ | ✔ | **Compartilhar o fluxo**; verbo e rota por tipo |
| Carta de correção | ✔ | — | — | Só NF-e |
| Inutilização | ✔ | ✔ | — | NF-e e NFC-e (mesma forma, rota por tipo) |
| Registro de evento (`EmissaoLog`) | ✔ | ✔ | ✔ | **Compartilhar** |
| Habilitação por tipo (REQ-14) | ✔ | ✔ | ✔ | **Compartilhar**, com resultado por tipo |
| Links de XML e PDF | ✔ | ✔ | ✔ (PDF) | **Compartilhar** |

**Resultado:** a maior parte é compartilhada (núcleo, cadastro, cota, registro); o que muda é a tradução de payload e as regras que só um tipo tem.

### 1.2 Por que não unificar tudo

- **Os payloads são de natureza diferente.** A NF-e tem `items`, impostos e pagamentos. A NFS-e tem um serviço, um código de tributação e um município. Um serviço genérico acabaria com `if (tipo === ...)` espalhado, e é o erro que o mapa `RECURSO_FOCUS` do código atual já evita.
- **As regras de cancelamento e de prazo são fiscais.** Mantê-las separadas evita que uma mudança na NFS-e municipal afete a NF-e.
- **Mas o núcleo não pode ser duplicado.** Três cópias de idempotência e de cota produzem o risco R6 do plano (nota perdida ou duplicada).

### 1.3 Por que não três módulos separados

O plano diz "um dono por dado". Com três módulos, `consumo_fiscal` e `emissao_log` teriam três donos. O correto é **um módulo `fiscal`** com núcleo e subpastas por documento.

---

## 2. Arquitetura (passo 3)

### 2.1 Opções avaliadas

| Opção | Descrição | Cabe no plano? | Risco R6 | Veredito |
|-------|-----------|----------------|----------|----------|
| **A. Núcleo + tradução por tipo** | Um módulo `fiscal` com núcleo compartilhado, portas, e um mapper por tipo | Sim (monólito modular, um dono por tabela) | Baixo | **Recomendada** |
| B. Três módulos independentes | `fiscal-nfe`, `fiscal-nfce`, `fiscal-nfse` | Não: três donos de `consumo_fiscal` | Alto (idempotência duplicada) | Rejeitada |
| C. Serviço genérico com `switch` | Um `EmissorFiscal` com `if` por tipo | Parcial | Médio (tipo errado, como o `'nfce'` escrito à mão que o `RECURSO_FOCUS` evita) | Rejeitada |
| D. Microsserviço separado | Processo próprio para o fiscal | Não: o plano pede monólito; a VPS tem risco R8 | Baixo | Adiada |
| E. Fila com pg-boss (complemento) | Emissão grava `processando`; um job consulta as pendentes | Sim (plano §3, pg-boss) | Baixo, com consulta de pendentes | **Usar junto com A** |

**Recomendação:** A + E. A NotaBig é **assíncrona** (a emissão responde `processando_autorizacao` com HTTP 202), e a fila com consulta de pendentes é o que cobre a "nota em processando sem desfecho" (indicador do plano §10).

### 2.2 Estrutura proposta

```
apps/api/src/modulos/fiscal/
├── index.ts                    API pública (só o que outros módulos importam)
├── dominio/                    regras puras, sem NestJS, Prisma nem HTTP
│   ├── tipo-documento.ts       NFE | NFCE | NFSE_NACIONAL | NFSE_MUNICIPAL (um só mapa)
│   ├── nota.ts                 estados e transições (ver 2.3)
│   ├── referencia.ts           até 60 caracteres, única por tipo
│   ├── cota.ts                 competência em America/Sao_Paulo, teto e cota extra
│   └── erros.ts                códigos próprios (prazo vencido, empresa não habilitada, certificado vencido)
├── aplicacao/                  um arquivo por ação
│   ├── portas/                 interfaces que a infraestrutura implementa (ver 2.4)
│   ├── emitir-nota.ts          NÚCLEO: usado por NF-e, NFC-e e NFS-e
│   ├── consultar-nota.ts       NÚCLEO
│   ├── cancelar-nota.ts        NÚCLEO
│   ├── consumo-mensal.ts       NÚCLEO
│   ├── ativar-emissao.ts       CONFIGURAÇÃO
│   ├── nfe/
│   │   ├── inutilizar-faixa.ts
│   │   └── carta-de-correcao.ts
│   └── tarefas/
│       └── conferir-pendentes.ts   consulta as notas em "processando"
├── infra/
│   ├── notabig/                cliente HTTP + mappers por tipo (única pasta que conhece a NotaBig)
│   ├── prisma/                 repositórios do schema `fiscal`
│   ├── legado/                 leitura da licença enquanto o módulo `licenca` não existe (ver 2.5)
│   └── agendador/              pg-boss
├── http/                       rotas /v2/fiscal/* (painel e ERP novo)
└── testes/
```

Adaptador de compatibilidade, fora do módulo, como o do backup:

```
apps/api/src/modulos/legado-erp/fiscal/
└── fiscal-legado.controller.ts  mantém /erp/fiscal/nfe/* com o formato que o ERP lê hoje
```

### 2.3 Estados da nota (domínio)

A tabela mostra o estado da **NotaBig** (cru) e o que o **ERP recebe** em `status` (normalizado). O OpenAPI de exemplo confirma o enum `processando_autorizacao`, `autorizado`, `erro_autorizacao`, `cancelado`, `inutilizado`, sem `denegado` (V5).

| Estado NotaBig (cru) | `status` que o ERP recebe | Terminal? | Transição permitida |
|----------------------|---------------------------|-----------|---------------------|
| `processando_autorizacao` | `processando` | Não | → `autorizado`, `erro_autorizacao`, `denegado` |
| `autorizado` | `autorizado` | Não | → `cancelado` |
| `erro_autorizacao` | `erro` | Sim, para a tentativa | Nova `ref` para reenviar |
| `denegado` (não está na NotaBig; o legado trata) | `erro` | Sim | Nenhuma |
| `cancelado` | `cancelado` | Sim | Nenhuma |
| `inutilizado` | — (só para faixas) | Sim | Nenhuma |

### 2.4 Provedor por empresa e por tipo

Esta é a decisão de arquitetura mais importante do MVP.

- **Problema 1 (mistura de provedores):** uma loja pode ter NF-e na NotaBig e NFC-e e NFS-e na Focus. O cadastro da empresa, o certificado e o CSC existiriam nos dois provedores. Ver §5, decisão 3.
- **Problema 2 (consulta de nota antiga):** uma nota emitida na Focus precisa ser consultada na Focus, mesmo depois da troca. O mesmo vale para a NotaBig.
- **Problema 3 (rollback):** se o nginx voltar `/erp/fiscal/nfe/*` para o legado, o legado **não sabe falar com a NotaBig**. As notas da NotaBig ficariam sem consulta nem cancelamento até a rota voltar.

**Proposta:**

1. O provedor fica **na ficha, por tipo**: `provedorNfe`, `provedorNfce`, `provedorNfse` (campos novos em `EmpresaFiscalConfig`, schema `fiscal`). Padrão: `focus`.
2. **Cada nota guarda o provedor que a emitiu.** Consulta, cancelamento e carta usam o provedor gravado na nota, e não o da ficha.
3. **Rollback:** as rotas de consulta e de cancelamento da NotaBig ficam no `apps/api` **mesmo depois de um rollback de emissão**. A alternativa, dar ao legado um cliente NotaBig de leitura, fere a regra de legado congelado, e por isso precisa de ADR.

### 2.5 Dependências entre módulos

| Precisa de | Módulo dono | Situação | Solução provisória |
|------------|-------------|----------|--------------------|
| Direitos da licença (status, módulos, cotas) | `licenca` (fase 5) | Não existe no `apps/api` | Porta `DireitosDaLicenca` com adaptador que lê a tabela `licenca` do schema `public`, pela regra da §5 do plano |
| Direitos do usuário do painel | `identidade` (fase 4) | Não existe | Guard já existente em `plataforma/seguranca` |
| Cobrança do excedente | `cobranca` (fase 6) | Não existe | Evento `ExcedenteFechado`. Hoje o fiscal ainda cobra direto (achado nº 1 do plano) |

**Ponto a observar:** o plano proíbe o fiscal de ler a tabela de licença direto. O adaptador provisório precisa ficar em **um** arquivo (`infra/legado/`), para ser trocado na fase 5 sem mexer no domínio.

---

## 3. MVP de NF-e (passo 4)

### 3.1 Escopo

**Dentro:**

| REQ | Descrição | Rotas do ERP | Obs. |
|-----|-----------|--------------|------|
| REQ-01 | Emissão de NF-e | N1 | Idempotência nativa da NotaBig (202 novo, 200 existente) |
| REQ-03 | Consulta de nota | N2 | Com `completa=true` (V17) e **protocolo** (V11) |
| REQ-04 | Cancelamento de NF-e | N3 | |
| REQ-05 | Carta de correção | N5 | Assíncrona na NotaBig (V15) |
| REQ-06 | Inutilização de NF-e | N4 | Chave sempre enviada (V8) e CNPJ do cadastro (V13) |
| REQ-10 | Cadastro de empresa (só o necessário para NF-e) | X4 | `PUT /v1/empresas/{id}` |
| REQ-11 | Certificado A1 | X3 | Com validade na resposta |
| REQ-14 | Habilitação de NF-e | **nova** (gap) | Sem caminho no OpenAPI (V9) |
| REQ-15 | Arquivos da nota | N2 | URL absoluta |
| — | Cota e consumo de NF-e | N6, X1, X2 | Continuam na plataforma |

**Fora:** NFC-e (REQ-02, REQ-12), NFS-e (REQ-07 a REQ-09, REQ-13), webhook (D5 da NotaBig), mudanças no painel, cobrança de excedente.

### 3.2 Pré-condições (bloqueantes)

| # | Condição | Situação | Quem resolve |
|---|----------|----------|--------------|
| P1 | Respostas de D1 (autenticação), D2 (inutilização), D3 (ambiente) e D4 (cancelamento) **por escrito** | Em aberto. Ver V18 sobre D1 | NotaBig |
| P2 | **Contrato oficial** da NotaBig (OpenAPI) | Parcial: existe o exemplo `docs/notabig-openapi.exemplo.yaml`, que o próprio arquivo diz **não ser o contrato** | NotaBig |
| P3 | Ambiente de **homologação** da NotaBig com credenciais | Em aberto | NotaBig e usuário |
| P4 | Confirmação de como o ERP trata `status = processando`, `erro`, a carta síncrona e o protocolo (V15, V16) | Em aberto. O código do ERP não está aqui | Time do ERP |
| P5 | ADRs: troca de provedor, ordem da fase, formato de erro (§5) | Em aberto | Usuário |

### 3.3 Etapas

Os tamanhos são relativos (P, M, G). Não estimei datas: não tenho base para isso sem as respostas de P1 a P4.

| Etapa | O que faz | Saída (critério de saída) | Tamanho |
|-------|-----------|---------------------------|---------|
| **M0. Insumos e decisões** | Fechar P1 a P5 | ADRs aceitas; D1 a D4 respondidos; V11 e V13 resolvidos com a NotaBig; spec do MVP aprovada (skill `spec`, `.agent/specs/fiscal/`) | Depende de terceiros |
| **M1. Gravar o contrato atual** | Gravar com a ferramenta de contrato (PLAT-07) as rotas N1 a N5, N6, X1 a X4 do legado. A Focus é **simulada** nos testes | Gravações conferidas pelo próprio legado | P |
| **M2. Núcleo em TDD** | Domínio (`nota`, `referencia`, `cota`), casos de uso, portas em memória, sem NotaBig real | Testes de unidade verdes; cobertura dos estados da §2.3 | M |
| **M3. Adaptador NotaBig NF-e** | `infra/notabig/`: cliente HTTP, mapper NF-e, mapper de status, timeout (como o `focus-nfe.service` faz). Sempre `completa=true`; sempre `Idempotency-Key` na inutilização | Testes com servidor HTTP falso. O mapper reaproveita os casos do `focus-payload.mapper.test.ts` quando forem compatíveis (o exemplo diz que a lista de campos ainda precisa ser fechada) | M |
| **M4. Adaptador `legado-erp`** | `/erp/fiscal/nfe/*` servido pelo `apps/api` com o formato antigo | Testes de contrato (M1) **verdes contra o adaptador**. Sem isso, a rota não vira (regra do plano) | G (etapa mais sensível) |
| **M5. Fila de pendentes** | Job pg-boss que consulta notas em `processando` e registra o desfecho | Nenhuma nota fica em `processando` sem consulta além de um intervalo definido | M |
| **M6. Homologação ponta a ponta** | Critérios de aceite da §3.4 contra a NotaBig em homologação | Ver §3.4 | M |
| **M7. Piloto** | Uma empresa de homologação e, depois, uma loja real, com `provedorNfe = notabig` | Decisão do usuário. Virar a rota no nginx é do usuário | — |

### 3.4 Critérios de aceite (NF-e)

Derivados da seção 8 da especificação e do OpenAPI, restritos a NF-e:

- [ ] Emitir, consultar e cancelar NF-e em homologação, com XML e PDF baixados
- [ ] **A consulta devolve o protocolo de autorização** (V11)
- [ ] Reenviar a mesma `ref` não cria segunda nota e devolve a existente (HTTP 200 da NotaBig)
- [ ] Os estados da §2.3 são devolvidos com o significado da especificação
- [ ] Certificado e CSC **nunca** aparecem em resposta, nem em log
- [ ] Inutilização: a primeira chamada inutiliza; repetir a mesma faixa **não** gera efeito novo, com ou sem a chave do ERP (V8)
- [ ] O CNPJ da inutilização vem da configuração da licença, e não do corpo da requisição (V13)
- [ ] Erro de validação devolve o campo que falhou
- [ ] M1 verde para todas as rotas N e X do MVP
- [ ] Nenhuma chamada à NotaBig de produção em teste (V6)

### 3.5 Riscos do MVP

| # | Risco | Sinal | Prevenção | Volta atrás |
|---|-------|-------|-----------|-------------|
| M-R1 | Consulta e cancelamento da NotaBig sem provedor no legado após rollback | Notas da NotaBig com erro ao consultar | Consulta e cancelamento ficam no `apps/api` (2.4, item 3) | Não precisa: a consulta nunca sai do `apps/api` |
| M-R2 | ERP recebe `processando` ou carta assíncrona e não sabe lidar | Relato de loja com nota "pendente" | P4 antes do M4; M5 fecha o ciclo | Flag por empresa (`provedorNfe`) |
| M-R3 | Mistura de provedores na mesma empresa | Certificado vencido em um provedor só | Só empresas que emitem apenas NF-e entram no MVP (decisão 3) | Voltar `provedorNfe` para `focus` |
| M-R4 | Emissão real durante teste | Nota de produção com `ref` de teste | Ambiente explícito em todo teste (V6) | — |
| M-R5 | Cota errada na troca de provedor (nota contada duas vezes) | Consumo divergente do `EmissaoLog` | `refJaAceita` e `ConsumoFiscal` continuam na plataforma | Conferir o consumo antes do piloto |
| M-R6 | Módulo `licenca` ainda não existe | Acesso direto à tabela | Adaptador provisório em `infra/legado/` (2.5) | Trocar na fase 5 |
| M-R7 | **Nota sem protocolo** no ERP (V11) | ERP sem protocolo para imprimir | Pedir o campo à NotaBig como bloqueante de M0 | Não iniciar M3 sem o campo |

---

## 4. Divergências encontradas

Cada uma foi conferida no texto ou no código. Nenhuma foi corrigida em silêncio. A coluna **Prioridade** indica se bloqueia o MVP.

### 4.1 Plano, especificação e código

| # | Fonte A | Fonte B | Divergência | Impacto | Prioridade | Sugestão |
|---|---------|---------|-------------|---------|------------|----------|
| V1 | Plano §4 e §5 ("cobrança e fiscal migram por último") | SUMMARY: fiscal é **fase 3** | O plano contradiz a própria ordem | Ordem das fases | Alta | ADR de exceção, ou mover o fiscal para depois da fase 5 |
| V2 | Plano §1 e §4 ("Focus NFe") | Especificação NotaBig | **Troca de provedor não está no plano** | Escopo, riscos | Alta | ADR de troca de provedor |
| V3 | Plano §8: erro `{ erro: { codigo, mensagem, detalhes } }` | OpenAPI `ErroPadrao` e especificação §4: `codigo`, `mensagem`, `detalhes` no mesmo nível | Formatos diferentes (o OpenAPI confirma o formato achatado) | Contrato `/v2` | Média | Escolher um. Recomendo o do plano, com o adaptador convertendo a NotaBig |
| V4 | Especificação D4: DELETE é "igual ao que o ERP já chama" | Código: o ERP chama `POST /erp/fiscal/nfse/cancelar`. O `DELETE` é o verbo da plataforma **na Focus** (`focus-nfe.service.ts:225` e `:264`). O OpenAPI também usa `DELETE` nas NFS-e | Justificativa do D4 está errada | O ERP não muda, qualquer que seja o verbo | Baixa | Corrigir o texto do D4 antes de assinar |
| V5 | Especificação §5: quatro estados | Código e OpenAPI: o legado trata `denegado`; o OpenAPI não tem `denegado` nem `erro_cancelamento` (que existe na NFS-e nacional da Focus) | Ramo "não reenviar" do ERP fica sem estado | Ramo do ERP | Alta | Incluir `denegado` no contrato |
| V6 | Plano e `CLAUDE.md`: ambiente padrão | Código: a ficha nasce em **produção** (`ambiente @default(1)`, desde 06/10/2026) | Teste pode emitir nota real | Segurança fiscal | Alta | Todo teste de integração força homologação |
| V7 | Especificação REQ-01: idempotência nativa | Código: faz **consulta prévia** na Focus antes de emitir (`fiscal-emissao.service.ts:99`) | Uma chamada a mais | Desempenho | Baixa | Com a NotaBig, a consulta prévia sai. A franquia de reenvio (`refJaAceita`) continua |
| V8 | Especificação D2 (b): chave derivada da faixa quando o ERP não envia | Código: sem `X-Idempotency-Key`, a inutilização **não tem proteção** (`fiscal-emissao.service.ts:~476`; o log avisa). **OpenAPI: `Idempotency-Key` é obrigatório** (8 a 100 caracteres) | A chave passa a ser obrigatória para a NotaBig | Repetição de inutilização chega à SEFAZ | **Alta** | O adaptador **sempre** manda chave: a do ERP, ou a derivada da faixa (D2 (b)). A regra de reserva deixa de ser opcional |
| V9 | Especificação REQ-14 (habilitação por tipo) | OpenAPI: não há caminho de habilitação. Serviços A4: ainda em aberto | NF-e não tem rota de habilitação para o ERP, e a NotaBig não a expõe | Gap no MVP | Alta | Calcular na plataforma (A4, opção a) ou pedir o caminho |
| V10 | Especificação Q1: "exemplo anexo" | Envio do usuário | O anexo chegou como `docs/notabig-openapi.exemplo.yaml`, mas o próprio arquivo diz que **não é o contrato** | Mapper depende do contrato oficial | Alta | Pedir o contrato oficial (P2) |

### 4.2 Itens novos, encontrados no OpenAPI e no legado

| # | Fonte A | Fonte B | Divergência | Impacto | Prioridade | Sugestão |
|---|---------|---------|-------------|---------|------------|----------|
| V11 | OpenAPI `NotaFiscalResposta`: campos `ref`, `status`, `status_sefaz`, `mensagem_sefaz`, `chave_nfe`, `numero`, `serie`, `caminho_xml`, `caminho_pdf`. **Sem `protocolo`** | Código: `ResultadoNota` tem `protocolo`, e o comentário do legado diz que sem protocolo o ERP "não tem o que imprimir nem o que arquivar". Só a inutilização da NotaBig devolve `protocolo` | **Protocolo de autorização não sai na consulta da nota** | ERP sem protocolo na emissão | **Bloqueante** | Pedir à NotaBig o campo `protocolo` na consulta e na emissão |
| V12 | `ResultadoNota` tem `qrcode` e `url_consulta` | OpenAPI: não existe `qrcode` nem `url_consulta` | Sem QR Code para a NFC-e (fase 2) | NFC-e impressa sem QR Code | Média (fase 2) | Pedir `qrcode` e `url_consulta` para a NFC-e |
| V13 | Legado: CNPJ da inutilização vem da **configuração**, "nunca do corpo" (`fiscal.controller.ts`, por segurança) | OpenAPI: `cnpj` é **obrigatório no corpo** da inutilização | Mudança de regra de segurança | Inutilizar numeração de outro CNPJ | **Alta** | Adaptador preenche o CNPJ da ficha e ignora o que vier do ERP |
| V14 | Legado: `inutilizarSchema` aceita `ano`, com aviso de risco de ano errado | OpenAPI: `Inutilizacao` **não tem `ano`** | Ano da inutilização pode ficar errado | Evento na SEFAZ no ano errado, que não se desfaz | Alta | Perguntar à NotaBig como o ano é definido |
| V15 | Legado: carta de correção **síncrona** (`focus-nfe.service.ts`, `cartaCorrecao`: o veredito da SEFAZ vem na resposta, com `status_sefaz`) | OpenAPI: `carta-correcao` responde **202** (assíncrona), como a especificação REQ-05 | O ERP passa a receber a carta sem veredito | Leitura do ERP muda | **Alta** | Confirmar com o ERP (P4). Ou o adaptador espera o desfecho antes de responder |
| V16 | Legado: o controller de emissão não define código HTTP; no NestJS, um `POST` sem `@HttpCode` responde **201** por padrão (não verifiquei se algum interceptor muda isso) | OpenAPI: **202** para nota nova e **200** para existente | O ERP pode ler o código HTTP. O adaptador precisa manter o que o ERP espera hoje | Ramo do ERP | Média | Confirmar com o ERP (P4) e testar o código real com a ferramenta de contrato (M1) |
| V17 | Legado: sempre chama consulta com `completa=1` | OpenAPI: `completa` é `false` por padrão, e `caminho_xml`/`caminho_pdf` "só vêm com `completa=true`" | Sem o parâmetro, o ERP não recebe XML nem PDF | XML e PDF ausentes | Alta | O adaptador sempre manda `completa=true` |
| V18 | Especificação D1: recomenda **(b)** Bearer por loja e parceiro | Serviços A1: recomenda **(c)** Bearer com chave por loja e por parceiro, separadas | Os dois documentos da NotaBig discordam | Forma de autenticação | Média | Pedir à NotaBig uma resposta só |
| V19 | Legado: `ref` com máximo de 50 caracteres | Especificação e OpenAPI: máximo de 60 | Diferença só amplia o aceito | Nenhuma quebra | Baixa | Alinhar em 60 |
| V20 | OpenAPI diz usar "o mesmo formato que o legado usa hoje" | Caminhos diferem: `/v1/...`, `carta-correcao` com hífen, `nfse/nacional` (no legado: `nfsen`, `carta_correcao`) | Mapeamento de caminho não é só trocar a URL base | Interno, mas afeta o mapper | Baixa | O mapper cuida disso (M3) |

Divergências do cadastro e da verificação da empresa (V21 a V24: habilitação ausente, validade do certificado ausente, token da loja ausente, ambiente único por empresa) estão em `04-empresa.md` §7.

---

## 5. Decisões que dependem de você

**Bloqueantes para começar o código:**

1. **Ordem (V1):** manter o fiscal na fase 3 com um ADR de exceção, ou adiá-lo para depois da licença (fase 5)? Minha recomendação: **manter a fase 3 com ADR**, porque a NF-e é urgente e o núcleo não depende da licença nova (usa o adaptador da §2.5). Mas o plano diz "por último", então a decisão é sua.
2. **Troca de provedor (V2):** confirmar que a NotaBig substitui a Focus para NF-e e que isso entra no plano, com ADR.
3. **Mistura de provedores:** o MVP atende **só empresas que emitem apenas NF-e**? Recomendo sim (§2.4). Para saber quantas são, é preciso rodar `scripts/censo-fiscal.ts` contra o banco. **Não rodei**: o harness exige confirmação para scripts que tocam dados. Confirme se posso rodá-lo em modo leitura.

**Pedidos para a NotaBig (bloqueantes de M0):**

4. **Protocolo** na consulta e na emissão (V11).
5. **Chave de inutilização** tratada como obrigatória, com a regra derivada da faixa (V8), e o **ano** da inutilização (V14).
6. **Uma resposta para a autenticação** (V18) e a **correção do D4** (V4).
7. **Contrato oficial** em lugar do exemplo (V10).

**Para confirmar com o time do ERP (P4):**

8. O que o ERP faz com `processando`, com a carta assíncrona (V15) e com a emissão 202 ou 200 (V16).
9. Se o ERP aceita o formato de erro atual ou precisa do formato do plano (V3).

**Recomendações que você pode aprovar de uma vez:**

10. **Rollback (2.4):** consulta e cancelamento da NotaBig ficam no `apps/api` mesmo depois de um rollback.
11. **Formato de erro (V3):** adotar o do plano no `/v2`, com o adaptador convertendo a NotaBig.

---

## 6. Melhorias no processo

Para que a próxima sessão renda mais:

1. **Separe a sessão em três.** (a) Decisões: fechar P1 a P5 e os ADRs. (b) Spec: `.agent/specs/fiscal/` com a skill `spec`, que é o que o harness exige antes de código. (c) Código: TDD, uma spec por vez.
2. **Peça o contrato oficial, não o exemplo.** O OpenAPI de exemplo já achou três bloqueios (V8, V11 e V13). O contrato oficial é o que faz esse trabalho acabar antes do código, e não durante.
3. **Traga o lado do ERP.** O repositório do ERP não está acessível aqui (o acesso GitHub cobre só `dzim-almeida/plataformaadm`). Quem tem o código do ERP precisa confirmar P4. Se preferir, pode me passar o trecho do ERP que trata `status`, carta e protocolo.
4. **Grave o contrato antes de escrever código.** É a regra do plano, e o M1 é a etapa mais barata que mais evita dano em loja.
5. **Mantenha a separação "verificado × não verificado"** em todo documento.
6. **Use o censo antes de decidir o escopo.** Os números de loja por tipo mudam a decisão 3.
7. **Resolva as duas versões da especificação.** Os documentos da NotaBig discordam em V18, e a numeração D/A não é a mesma entre `notabig-especificacao-integracao.md` e `notabig-servicos.md`. Um só documento de decisões evita que a NotaBig responda a uma versão e a gente implemente a outra.
8. **Registre cada divergência no lugar onde ela nasce.** O plano deve ganhar um ADR novo, em vez de texto escondido em outra pasta.
9. **Fixe o ambiente nos testes.** Teste de integração sem ambiente explícito é o caminho mais curto para uma nota real (V6).

---

## 7. Próximo passo proposto

Se as decisões 1 a 3 forem aprovadas:

1. Abrir o ADR de troca de provedor e o ADR de exceção de fase (M0).
2. Enviar à NotaBig os pedidos 4 a 7 da §5.
3. Escrever a spec do MVP com a skill `spec`, em `.agent/specs/fiscal/`.
4. Começar M1 (gravação de contratos), que **não depende da NotaBig**.

---

## 8. Atualização de 2026-12-11 (após a discussão do cadastro de empresa)

O desenho de arquivos e as portas da NotaBig para a emissão estão em [`08-emissao-nfe.md`](./08-emissao-nfe.md). Resumo do que mudou neste documento:

| # | Decisão | Resposta |
|---|---------|----------|
| E1 | Núcleo reaproveitável por NFC-e e NFS-e | Sim |
| E2 | Registrar antes, confirmar depois (estado `enviando`, cota contada na confirmação) | Aprovada. Tarefa de pendentes: cron do pg-boss |
| E3 | Certificado na emissão | A NotaBig decide. A API só monta a mensagem de aviso |
| E4 | Protocolo | Exigência de contrato com a NotaBig (V11). Sem contorno |
| E5 | Decisões 1 a 3 da seção 5 | Aceitas as recomendações |
| E6 | Base de dados do registro de notas | Opção (a): a primeira spec do fiscal inclui a base Prisma (2026-12-12) |

**Efeitos nas etapas:**
- **M2** passa a incluir `confirmar-nota` e o estado `enviando`.
- **M3** depende também do token da loja (R3 e R6 em [`07`](./07-pendencias-empresa.md)).
- **M5** vira a tarefa `fiscal.conferir-pendentes` (cron do pg-boss), que varre `enviando` e `processando`.
- **M6 e M7** dependem do cadastro de empresa (em standby).
- **Correção:** a §2.1 do planejamento sugeria que só a nota nova (HTTP 202) conta na cota. Depois de um timeout isso deixa a nota sem contagem; a cota passa a olhar o nosso registro (`cotaContada`).
