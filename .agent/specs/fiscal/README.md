# Specs do Fiscal (`fiscal`) — plataformaADM

Primeira entrega fiscal no sistema novo, pela **NotaBig**: certificado A1, conferência e emissão/consulta de NF-e (modelo 55), sempre em **homologação**, chamadas só pelo admin (`/v2/fiscal/...`). O código nasce em `apps/api/src/modulos/fiscal/`, com a tabela de notas no schema `fiscal` (Prisma). Fase **3 · Fiscal**, em **construção antecipada** ([ADR-001 do fiscal](../../docs/fiscal/adr/ADR-001-CONSTRUIR-ANTES-DAS-FASES-1-E-2.md), aceita em 2026-12-12). Fonte: [`docs/fiscal-v2/09-plano-primeira-entrega-notabig.md`](../../../docs/fiscal-v2/09-plano-primeira-entrega-notabig.md).

> **Revisão 1 (2026-12-12) — série escrita de uma vez (pedido do usuário):** as 4 specs foram escritas juntas, para revisão no fim, em vez de uma aprovada por vez (skill `spec` §2.5), como no backup. Todas em **Backlog**. Nenhuma foi ativada.
>
> **Proposta de divisão (DV-02):** separar a base Prisma da FIS-01. **Decidido em 2026-12-12: manter as 4 specs** do `09` §1.5.
>
> **Revisão 2 (2026-12-12) — pré-requisitos cumpridos (usuário):** ADR-001 do fiscal aceita e dependência Prisma 7.8.0 aprovada. A DV-02 perde o motivo principal (a espera pela aprovação).
>
> **Revisão 3 (2026-12-12) — formato da `api-contract` e recomendações aceitas (usuário):** as respostas das 6 rotas passaram a seguir a regra [`api-contract`](../../rules/api-contract.md) (`camelCase` em PT-BR, opcional como `null`, `detalhes` `null` ou lista de campos, 201 ao criar, 409 para regra de negócio), em vez de repassar os nomes da NotaBig. Situações da nota em maiúsculas. Aceitas as recomendações das DV-02, 11, 16, 19, 28 e 33. Cada spec tem a sua nota de revisão.
>
> **Revisão 4 (2026-12-13) — segunda série escrita (FIS-05 a FIS-07, em Backlog):** eventos da nota (cancelamento e carta de correção), arquivos da nota (XML e PDF) e numeração/inutilização/reconciliação, a partir do OpenAPI oficial da NotaBig (cópia de referência com dados fictícios na `feat/plataforma`). Os ajustes A1 a A5 de 2026-12-13 são **premissa** das três. A **FIS-07** adota a recomendação da U2 ("a plataforma aloca o número") como premissa **pendente de decisão** do usuário (DV-47). Divergências novas: DV-40 a DV-54 (§7). As FIS-08 a FIS-12 estão **planejadas, ainda não escritas**. Nenhuma spec antiga foi editada: as contradições viraram divergência e "ajustes em outras specs" (§8 de cada spec nova), a aplicar na implementação.

> **Revisão 5 (2026-12-14) — segunda série implementada:** FIS-06 (parte A e B), FIS-05 e FIS-07 (partes c, b e a) concluídas na `feat/fiscal`, na ordem do roteiro §7.2, testadas sem rede (NotaBig falsa, portas em memória e PostgreSQL local descartável). Decisões do usuário aplicadas: todas as D-x das três specs, com **U2 = a plataforma aloca o número** (DV-47 resolvida). As notas de revisão da FIS-07 §8 foram aplicadas na FIS-01 (Revisão 6), FIS-03 (Revisão 5) e FIS-04 (Revisões 4 e 5). A verificação real em homologação continua com o usuário ([ROTEIRO](./ROTEIRO-IMPLEMENTACAO.md) §7.7).

> **Revisão 6 (2026-12-14) — interface do ERP no `/v2` proposta (FIS-09, Backlog):** pedido do usuário: padronizar as requisições do ERP e aplicá-las ao backup e ao fiscal. Escrita a [FIS-09](./completed/SPEC-09-INTERFACE-ERP-FISCAL.md) (rotas `/v2/erp/fiscal/*` + padrão comum com o backup) e a [ADR-002 do fiscal](../../docs/fiscal/adr/ADR-002-ROTAS-V2-DO-ERP-ANTES-DA-ORDEM.md) (Proposta), porque a ADR-001 (decisão 2.1) só permite rotas de admin. A antiga "FIS-09 Ponte com o ERP (`/erp/fiscal/*`)" passa a **FIS-13** (§1.1), por depender da FIS-09 e da ordem das fases. Nada foi ativado nem implementado.

> **Revisão 7 (2026-12-14) — FIS-09 implementada:** padrão único das rotas do ERP (`@LicencaDoErp()`, `docs/erp-v2-padrao.md`, teste de conformidade em `apps/api/testes/`, fora do `src/` por causa da regra `plataforma-nao-conhece-modulos`) e as 12 rotas `/v2/erp/fiscal/*`. Decisões e desvios na Revisão 3 da própria spec. A FIS-13 (ponte `legado-erp`) continua planejada.

> **Revisão 8 (2026-12-14) — ponte `legado-erp` do fiscal escrita (FIS-13, Backlog) e reescrita no mesmo dia:** pedido do usuário: emitir pela NotaBig recebendo e devolvendo tudo no padrão antigo. A primeira versão (provedor por loja, repasse ao legado, só 5 rotas) e a janela de transição foram **descartadas** antes de qualquer implementação, por decisão do usuário: **só NF-e, todo `/erp/fiscal/` na plataforma nova, a Focus deixa de ser paga, todas as lojas de uma vez**, fase 2 dispensada, produção na FIS-11, cota e franquia na FIS-10 **antes** da virada. Escritas a [FIS-13](./completed/SPEC-13-PONTE-LEGADO-ERP-NFE-NOTABIG.md) e a [ADR-003 do fiscal](../../docs/fiscal/adr/ADR-003-PONTE-LEGADO-ERP-DO-FISCAL-NFE-PELA-NOTABIG.md) (**Proposta**). **Portões da virada no nginx:** FIS-10 (inclui as rotas antigas `franquia` e `nfe/consumo`), FIS-11 (produção), FIS-12 (semente da numeração e certificados de cada loja no cofre da NotaBig), Portão A e contratos verdes. Nada foi ativado nem implementado.

> **Revisão 9 (2026-12-14) — ADR-003 aceita:** o usuário aceitou a ADR-003, inclusive a exceção de escrita na ficha (`public.empresas_fiscal_config`, colunas da §5.3 da FIS-13, até a FIS-12). A FIS-13 está pronta para ativar (as perguntas Q-6 a Q-9 estão respondidas).

> **Revisão 10 (2026-12-15) — FIS-11 escrita e implementada; portões da virada revistos (decisão do usuário):** a API nova roda na mesma VPS da NotaBig e, depois da virada, emite **só em produção**; a numeração e os certificados das lojas já estão preparados; as **cotas ficam arquivadas** (FIS-10 fora dos portões). Portões que ficam: FIS-11 (concluída), a verificação do `infra/nginx/README.md` §"Fiscal", o ERP com a `uf` e os contratos verdes ([ADR-003](../../docs/fiscal/adr/ADR-003-PONTE-LEGADO-ERP-DO-FISCAL-NFE-PELA-NOTABIG.md) Revisão 1).

## 1. Mapa das specs

| Spec | Arquivo | Lugar | Situação | O que entrega |
|------|---------|-------|----------|---------------|
| FIS-01 | [`SPEC-01-BASE-FISCAL.md`](./completed/SPEC-01-BASE-FISCAL.md) | Sistema novo (+ plataforma, CI, deploy) | Concluída (2026-12-12) | Configuração e cliente da NotaBig, tradução de erros, `GET /v2/fiscal/eu` e a base Prisma do `apps/api` (Spec A do `09`) |
| FIS-02 | [`SPEC-02-CERTIFICADO-FISCAL.md`](./completed/SPEC-02-CERTIFICADO-FISCAL.md) | Sistema novo | Concluída (2026-12-12) | Enviar e conferir o certificado A1 (Spec B) |
| FIS-03 | [`SPEC-03-CONFERENCIA-FISCAL.md`](./completed/SPEC-03-CONFERENCIA-FISCAL.md) | Sistema novo | Concluída (2026-12-12) | Conferir a nota sem emitir; formato do pedido; porta `EmissorFiscal` (Spec C) |
| FIS-04 | [`SPEC-04-EMISSAO-CONSULTA-FISCAL.md`](./completed/SPEC-04-EMISSAO-CONSULTA-FISCAL.md) | Sistema novo (+ migração) | Concluída (2026-12-12) | Emitir e consultar NF-e; tabela `fiscal.nota`; situações e `confirmar-nota` (Spec D) |
| FIS-05 | [`SPEC-05-EVENTOS-DA-NOTA-FISCAL.md`](./completed/SPEC-05-EVENTOS-DA-NOTA-FISCAL.md) | Sistema novo (+ migração) | Concluída (2026-12-13) | Cancelamento e carta de correção; tabela `fiscal.evento_da_nota`; 501 da Sefaz traduzido para 409 próprio |
| FIS-06 | [`SPEC-06-ARQUIVOS-DA-NOTA-FISCAL.md`](./completed/SPEC-06-ARQUIVOS-DA-NOTA-FISCAL.md) | Sistema novo (sem migração) | Concluída (2026-12-13) | XML e DANFE da nota (parte A, independente) e arquivos dos eventos (parte B); proxy autenticado com buffer limitado |
| FIS-07 | [`SPEC-07-NUMERACAO-E-INTEGRIDADE-FISCAL.md`](./completed/SPEC-07-NUMERACAO-E-INTEGRIDADE-FISCAL.md) | Sistema novo (+ migração, + 2 variáveis de ambiente) | Concluída (2026-12-14) | (a) contador atômico e `numero` opcional (U2: a plataforma aloca); (b) inutilização; (c) tarefa que reconcilia notas `ENVIANDO`/`PROCESSANDO` |
| FIS-09 | [`SPEC-09-INTERFACE-ERP-FISCAL.md`](./completed/SPEC-09-INTERFACE-ERP-FISCAL.md) | Sistema novo (+ `plataforma/seguranca`, + backup sem mudar resposta) | Concluída (2026-12-14); verificação real em homologação pendente (usuário) | Padrão único das rotas do ERP (`@LicencaDoErp()`, `docs/erp-v2-padrao.md`, teste de conformidade) e 12 rotas `/v2/erp/fiscal/*` (NF-e, NotaBig, homologação) com CNPJ e direitos vindos da licença |
| FIS-13 | [`SPEC-13-PONTE-LEGADO-ERP-NFE-NOTABIG.md`](./completed/SPEC-13-PONTE-LEGADO-ERP-NFE-NOTABIG.md) | Sistema novo (`legado-erp/fiscal` + `fiscal`, com migração) | Concluída (2026-12-15); desligada até a virada (FIS-10, 11 e 12). Em andamento desde 2026-12-14; [ADR-003](../../docs/fiscal/adr/ADR-003-PONTE-LEGADO-ERP-DO-FISCAL-NFE-PELA-NOTABIG.md) aceita) | Todo `/erp/fiscal/*` atendido pela plataforma nova no formato antigo: NF-e (5 rotas) pela NotaBig, `config`, `certificado`, `ativacao`; NFC-e, NFS-e e `csc` respondem 501. Sem Focus e sem repasse ao legado (transição imediata). **Construída em homologação; a virada espera a FIS-10, 11 e 12** |
| FIS-11 | [`SPEC-11-PRODUCAO-FISCAL.md`](./completed/SPEC-11-PRODUCAO-FISCAL.md) | Sistema novo (`plataforma/config` + `fiscal`; docs) | Concluída (2026-12-15); verificação em produção pendente (usuário) | `FISCAL_AMBIENTES_LIBERADOS=1` (só produção), trava de boot contra a chave de teste em produção, mensagem do 409 pela lista liberada, vigia diária do token da NotaBig e o roteiro de virada revisto |

### 1.1. Planejadas, ainda não escritas

| Spec | Tema | O que deve cobrir (resumo, sem decisão tomada) |
|------|------|------------------------------------------------|
| FIS-08 | NFC-e (modelo 65) | Abrir o modelo 65 na conferência e na emissão; `qrcode` e `url_consulta`; regras de `presenca_comprador` e `tipo_integracao`; DANFCE pela rota da FIS-06 |
| FIS-10 | Franquia, cota e excedente | `consumo_fiscal`, `emissao_log`, `fatura_excedente_fiscal`, `aviso_fiscal` no sistema novo; o limite conhecido Prisma × `UnidadeDeTrabalho`; **mais as rotas antigas `/erp/fiscal/franquia` e `/erp/fiscal/nfe/consumo` no formato do legado** (gravadas lá). **Arquivada por enquanto (2026-12-15); deixou de ser portão da virada** |
| FIS-12 | Virada da Focus | Semente da numeração a partir da Focus e **certificado de cada loja no cofre da NotaBig** (**já feitos pelo usuário em 2026-12-15; deixou de ser portão**); mover a ficha para o schema `fiscal` (some a exceção de escrita da FIS-13); remoção do legado fiscal e cancelamento da Focus |

> Spec ativa: o link passa a ser `../active/SPEC-NN-....md`. Spec concluída: o link passa a ser `./completed/SPEC-NN-....md` e a situação, `Concluída (AAAA-MM-DD)`.

## 2. Dependências

```mermaid
graph TD
    PLAT1[Plataforma PLAT-01..07 · concluídas] --> S01
    ADR([ADR-001 do fiscal · aceita]) --> S01
    PRISMA([Dependência Prisma 7.8.0 · aprovada]) --> S01P
    S01[01 · Base: config, cliente NotaBig, erros, /eu] --> S02[02 · Certificado]
    S01 --> S03[03 · Conferência]
    S01P[01 · parte Prisma] --> S04
    S01 --- S01P
    S03 --> S04[04 · Emissão e consulta]
    BKP09[backup SPEC-09 · também cria a base Prisma] -.quem vier primeiro cria; o outro reaproveita.- S01P
    N3([NotaBig: token com certificados:gerir · N3]) -.teste real.-> S02
    N10([NotaBig: .pfx de teste novo · N10]) -.teste real.-> S02
```

Ordem recomendada: **01 (sem Prisma) → 03 → 02 → 01 (parte Prisma) → 04**. A conferência vem antes da emissão porque não grava nada nem vai à Sefaz (`09` §1.5). A 02 pode ir em paralelo à 03; o teste **real** dela depende da NotaBig (N3 e N10). Detalhes e prazos no [`ROTEIRO-IMPLEMENTACAO.md`](./ROTEIRO-IMPLEMENTACAO.md).

Dependência **entre módulos**: só a base Prisma, dividida com a [backup SPEC-09](../backup/SPEC-09-SCHEMA-PROPRIO-BACKUP.md) (FIS-01 §6.10.1). O fiscal não chama outro módulo nesta série (licença, cota e franquia ficam para a ponte do ERP).

### 2.1. Segunda série (FIS-05 a FIS-07)

```mermaid
graph TD
    S04[04 · Emissão e consulta · concluída] --> S06A[06 parte A · XML e DANFE da nota]
    S04 --> S05[05 · Cancelamento e carta]
    S04 --> S07B[07 b · Inutilização]
    S04 --> S07C[07 c · Reconciliação]
    S05 --> S06B[06 parte B · arquivos dos eventos]
    S06A --- S06B
    S07B --> S07A[07 a · Numeração]
    U2([Usuário: decisão U2 · a plataforma aloca]) -.decidida.-> S07A
    N3([NotaBig: nfe:cancelar, nfe:corrigir, nfe:inutilizar · N3]) -.teste real.-> S05
    N3 -.teste real.-> S07B
    S05 -.só a verificação real.-> S06B
```

Ordem recomendada: **06 A → 05 → 06 B → 07 c → 07 b → 07 a**. A FIS-06 parte A só lê (sem tabela) e usa `nfe:consultar`, que o token de teste já tem: dá para verificar em homologação dentro da janela (até 2026-12-19). A 05 e a 07 b dependem da N3 para o teste real. A 07 a fica por último porque depende da decisão U2. Detalhes no [`ROTEIRO-IMPLEMENTACAO.md`](./ROTEIRO-IMPLEMENTACAO.md) §7.

O `statusDevolvidos` do cliente HTTP é dividido entre a FIS-05 e a FIS-06: quem for implementada primeiro cria.

## 3. Roteamento por tarefa

| Preciso... | Spec | Seção |
|------------|------|-------|
| Saber quais variáveis de ambiente o fiscal usa e os padrões | 01 | §6.1 |
| Entender um erro `NOTABIG_*` (401, 403, 404, 429, tempo esgotado) | 01 | §4.2 |
| Mexer nos cabeçalhos, no tempo máximo ou no 429 da NotaBig | 01 | §6.4 |
| Entender o `X-Request-Id` que vai à NotaBig | 01 | §6.4.2 |
| Ver as permissões e o vencimento do token | 01 | §4.1 e §6.8 |
| Mexer no Prisma do `apps/api` (config, scripts, CI, deploy) | 01 | §6.10 |
| Traduzir um campo da NotaBig para o nosso nome (`camelCase`) | 01 §6.6, 02 §6.5, 03 §6.4, 04 §6.7 (`mapper-resposta.ts`) | |
| Mudar a validação do certificado (CNPJ, base64, 50 KB, senha) | 02 | §4.1 e §6.6 |
| Mudar o texto do aviso de vencimento | 01 §6.8 (token), 02 §6.4 (certificado) | |
| Esconder um segredo dos logs | 02 | §6.2 (`Segredo`) |
| Mudar o que a plataforma confere no corpo da nota | 03 | §6.5 |
| Liberar a NFC-e ou a produção | 03 | §6.1 (`MODELOS_LIBERADOS`; `FISCAL_AMBIENTES_LIBERADOS`) |
| Entender a recusa da conferência (códigos por camada e lista de `detalhes`) | 03 | §4.2 e §4.3 |
| Entender o que acontece com o registro em cada resposta da emissão | 04 | §4.3 e §6.5 |
| Mudar as situações ou as transições da nota | 04 | §6.1 |
| Mexer na tabela `fiscal.nota` | 04 | §5 |
| Reclassificar um 422 da NotaBig pelo texto | 04 | §6.7 |
| Cancelar uma nota ou mandar carta de correção | 05 | §4 e §6.4–§6.5 |
| Entender o 501 do cancelamento (`PRAZO_DE_CANCELAMENTO_ENCERRADO`) | 05 | §4.3 e D-7 |
| Deixar um 5xx específico chegar ao adaptador (`statusDevolvidos`) | 05 §6.6, 06 §6.2 | |
| Servir XML ou PDF ao admin (proxy, limite, cabeçalhos) | 06 | §4.2, §6.2 e §6.6 |
| Mudar o limite de tamanho dos arquivos | 06 | §6.1 (`TAMANHO_MAXIMO_DO_ARQUIVO`) |
| Dar o próximo número da nota / semear o contador | 07 | §4.1–§4.3 e §6.1 |
| Saber quais números precisam ser inutilizados | 07 | §6.1.5 |
| Inutilizar uma faixa | 07 | §4.4 e §6.2 |
| Ligar ou calibrar a reconciliação de notas pendentes | 07 | §6.3.2 |
| Entender a gravação condicional do `ConfirmarNota` | 07 | §6.3.4 |

## 4. Roteamento por arquivo

| Arquivo | Spec que o define ou altera |
|---------|------------------------------|
| `apps/api/src/plataforma/config/configuracao.ts`, `apps/api/.env.example` | 01 |
| `apps/api/prisma.config.ts`, `apps/api/src/plataforma/banco/prisma.ts`, `.dependency-cruiser.cjs`, `.github/workflows/api.yml`, `infra/deploy.sh`, `testes/apoio/banco-descartavel.ts` | 01 |
| `apps/api/prisma/schema.prisma` | 01 (base), 04 (model `Nota`) |
| `apps/api/prisma/migrations/` | 04 (primeira migração) |
| `modulos/fiscal/index.ts`, `fiscal.module.ts` | 01 (cria); 02, 03, 04 (registram as peças) |
| `modulos/fiscal/dominio/erros.ts` | 01 (comum); 02, 03, 04 (códigos de cada rota) |
| `modulos/fiscal/dominio/aviso-de-vencimento.ts` | 01 (token), 02 (certificado) |
| `modulos/fiscal/dominio/cnpj.ts` | 02 |
| `modulos/fiscal/dominio/tipo-documento.ts`, `ambiente.ts`, `referencia.ts` | 03 |
| `modulos/fiscal/dominio/nota.ts` | 04 |
| `modulos/fiscal/aplicacao/opcoes-do-fiscal.ts`, `portas/relogio.ts`, `portas/consulta-do-token.ts`, `consultar-token.ts` | 01 |
| `modulos/fiscal/aplicacao/portas/cofre-de-certificados.ts`, `certificado/*` | 02 |
| `modulos/fiscal/aplicacao/portas/emissor-fiscal.ts` | 03 (`conferir`), 04 (`emitir`, `consultar`) |
| `modulos/fiscal/aplicacao/conferir-nota.ts` | 03 |
| `modulos/fiscal/aplicacao/portas/registro-de-notas.ts`, `portas/diario.ts`, `emitir-nota.ts`, `confirmar-nota.ts`, `consultar-nota.ts` | 04 |
| `modulos/fiscal/infra/notabig/cliente-http.ts`, `token-notabig.ts`, `infra/relogio-do-sistema.ts` | 01 |
| `modulos/fiscal/infra/notabig/mapper-erros.ts`, `mapper-resposta.ts` | 01 (comum); 02, 03, 04 (acréscimos) |
| `modulos/fiscal/infra/notabig/cofre-notabig.ts` | 02 |
| `modulos/fiscal/infra/notabig/emissor-notabig.ts` | 03 (`conferir`), 04 (`emitir`, `consultar`) |
| `modulos/fiscal/infra/prisma/registro-de-notas-prisma.ts`, `infra/diario-pino.ts` | 04 |
| `modulos/fiscal/http/id-da-requisicao.ts`, `eu.controller.ts` | 01 |
| `modulos/fiscal/http/certificados.controller.ts` | 02 |
| `modulos/fiscal/http/nfe.controller.ts` | 03 (conferir), 04 (emitir, consultar) |
| `modulos/fiscal/http/esquemas.ts` | 01, 02, 03, 04 |
| `modulos/fiscal/testes/` | a seção 10 de cada spec |
| `apps/api/prisma/schema.prisma` e `migrations/` (segunda série) | 05 (`EventoDaNota`), 07 (`Numeracao`, `Inutilizacao`, índices de `Nota`) |
| `modulos/fiscal/dominio/evento.ts`, `aplicacao/hash-do-texto.ts`, `aplicacao/resultado-do-evento.ts` | 05 |
| `modulos/fiscal/dominio/arquivo.ts` | 06 |
| `modulos/fiscal/dominio/numeracao.ts`, `inutilizacao.ts` | 07 |
| `modulos/fiscal/aplicacao/cancelar-nota.ts`, `corrigir-nota.ts`, `portas/registro-de-eventos.ts` | 05 |
| `modulos/fiscal/aplicacao/baixar-arquivo.ts`, `portas/arquivos-fiscais.ts` | 06 |
| `modulos/fiscal/aplicacao/inutilizar-numeros.ts`, `numeracao/*`, `tarefas/reconciliar-notas-pendentes.ts`, `portas/numeracao.ts`, `portas/registro-de-inutilizacoes.ts` | 07 |
| `modulos/fiscal/aplicacao/confirmar-nota.ts`, `emitir-nota.ts` | 04 (cria); 07 (gravação condicional e alocação do número) |
| `modulos/fiscal/infra/notabig/cliente-http.ts` | 01 (cria); 05 (`statusDevolvidos`); 06 (`baixar`) |
| `modulos/fiscal/infra/notabig/arquivos-notabig.ts` | 06 |
| `modulos/fiscal/infra/prisma/registro-de-eventos-prisma.ts` | 05 |
| `modulos/fiscal/infra/prisma/numeracao-prisma.ts`, `registro-de-inutilizacoes-prisma.ts`, `infra/tarefas-agendadas.ts` | 07 |
| `modulos/fiscal/http/eventos.controller.ts` | 05 |
| `modulos/fiscal/http/arquivos.controller.ts`, `enviar-arquivo.ts`, `respostas-de-erro.ts` | 06 (o `respostas-de-erro.ts` é usado também pelas rotas da 05 e da 07) |
| `modulos/fiscal/http/numeracao.controller.ts`, `inutilizacao.controller.ts` | 07 |
| `apps/api/src/plataforma/config/configuracao.ts` (`FISCAL_RECONCILIACAO_*`) | 07 |

## 5. Rotas

| Método e rota | Quem chama · segurança | NotaBig (permissão) | Spec |
|---------------|------------------------|---------------------|------|
| `GET /v2/fiscal/eu` | Painel/teste · admin | `GET /eu` (nenhuma) | 01 §4.1 |
| `POST /v2/fiscal/certificados` | Painel/teste · admin | `POST /certificados` (`certificados:gerir`) | 02 §4.1 |
| `GET /v2/fiscal/certificados/{cnpj}` | Painel/teste · admin | `GET /certificados/{cnpj}` (`certificados:gerir`) | 02 §4.2 |
| `POST /v2/fiscal/nfe/conferir` | Painel/teste · admin | `POST /nfe/conferir` (`nfe:emitir`) | 03 §4.1 |
| `POST /v2/fiscal/nfe` | Painel/teste · admin | `POST /nfe` (`nfe:emitir`) | 04 §4.1 (`numero` opcional desde a 07) |
| `GET /v2/fiscal/nfe/{ref}?cnpj=` | Painel/teste · admin | `GET /nfe/{ref}` (`nfe:consultar`) | 04 §4.2 |
| `POST /v2/fiscal/nfe/{ref}/cancelamento` | Painel/teste · admin | `POST /nfe/{ref}/cancelamento` (`nfe:cancelar`) | 05 §4.1 |
| `POST /v2/fiscal/nfe/{ref}/carta-correcao` | Painel/teste · admin | `POST /nfe/{ref}/carta-correcao` (`nfe:corrigir`) | 05 §4.2 |
| `GET /v2/fiscal/nfe/{ref}/xml?cnpj=`, `/danfe?cnpj=` | Painel/teste · admin | `GET /nfe/{ref}/xml`, `/danfe` (`nfe:consultar`) | 06 §4.1, parte A |
| `GET /v2/fiscal/nfe/{ref}/cancelamento/xml?cnpj=`, `/carta-correcao/{sequencia}/xml?cnpj=`, `/pdf?cnpj=` | Painel/teste · admin | as mesmas da NotaBig (`nfe:consultar`) | 06 §4.1, parte B |
| `GET /v2/fiscal/numeracao/{cnpj}?ambiente=&modelo=&serie=`, `PUT /v2/fiscal/numeracao/{cnpj}` | Painel/teste · admin | nenhuma (local) | 07 §4.2–§4.3 |
| `POST /v2/fiscal/nfe/inutilizacao` | Painel/teste · admin | `POST /nfe/inutilizacao` (`nfe:inutilizar`) | 07 §4.4 |
| Tarefa `fiscal.reconciliar-notas-pendentes` (pg-boss, a cada 10 min; nasce desligada) | Interna | `GET /eu` + `GET /nfe/{ref}` (`nfe:consultar`) | 07 §6.3 |

Nenhuma rota antiga (`/erp/fiscal/*`) muda nesta série: o legado continua atendendo o ERP pela Focus. Sem teste de contrato nem `legado-erp` aqui (skill `strangler`: isso vem com a ponte, `09` §6).

### Telas do painel

Nenhuma nesta série. O admin usa as rotas pela API ou por teste.

## 6. Referências

- Plano (faz o papel do acordo de decisões): [`09-plano-primeira-entrega-notabig.md`](../../../docs/fiscal-v2/09-plano-primeira-entrega-notabig.md)
- Pendências e recomendações usadas como premissa: [`10-pendencias-e-divergencias-notabig.md`](../../../docs/fiscal-v2/10-pendencias-e-divergencias-notabig.md) §5
- Contexto: [`06-estrutura-consolidada.md`](../../../docs/fiscal-v2/06-estrutura-consolidada.md), [`08-emissao-nfe.md`](../../../docs/fiscal-v2/08-emissao-nfe.md) (E1 a E6). Os documentos `05` e `07` estão superados
- Visão do módulo: [`docs/fiscal/README.md`](../../docs/fiscal/README.md)
- Exceção de fase: [ADR-001 do fiscal](../../docs/fiscal/adr/ADR-001-CONSTRUIR-ANTES-DAS-FASES-1-E-2.md) (aceita em 2026-12-12)
- Plano de Refatoração: [`docs/_arquitetura/README.md`](../../docs/_arquitetura/README.md); fase atual em [`SUMMARY.md`](../../docs/_arquitetura/SUMMARY.md)
- Base Prisma compartilhada: [backup SPEC-09](../backup/SPEC-09-SCHEMA-PROPRIO-BACKUP.md)
- Contrato da NotaBig usado na segunda série: cópia de referência do OpenAPI, com dados fictícios, em `docs/fiscal-v2/notabig-openapi-referencia.yml` da branch `feat/plataforma` (a fonte oficial é o arquivo recebido da NotaBig)

## 7. Divergências e lacunas encontradas

Encontradas ao escrever as specs, em 2026-12-12 (DV-01 a DV-34), nos ajustes de 2026-12-13 (DV-35 a DV-39) e ao escrever a segunda série, em 2026-12-13 (DV-40 a DV-54). **Nenhuma foi corrigida em silêncio** no planejamento: cada uma ficou registrada aqui e tratada na spec indicada, como premissa ou como decisão do usuário. Situação atualizada em 2026-12-12, depois das decisões do usuário (ADR, Prisma, formato da `api-contract` e recomendações).

| # | O quê | Fonte | Como as specs tratam | Situação |
|---|-------|-------|----------------------|----------|
| DV-01 | O fiscal é a fase 3; a fase 1 está em construção e a fase 2 nem começou. A regra `strangler-migration` §1 exige **ADR** para pular fase (a V1, "a escrever" no `08` PE9) | Regra × `09` | Pré-requisito P-1 da FIS-01; nenhuma spec pode ser ativada sem a ADR. Escrita em 2026-12-12: [ADR-001 do fiscal](../../docs/fiscal/adr/ADR-001-CONSTRUIR-ANTES-DAS-FASES-1-E-2.md) (**aceita em 2026-12-12**) | Resolvido |
| DV-02 | A base Prisma na FIS-01 faria a FIS-02 e a FIS-03 esperarem a aprovação da dependência | `09` §1.5 | Proposta de divisão registrada; com o Prisma aprovado, **decidido manter as 4 specs** do `09` (2026-12-12) | Resolvido (usuário) |
| DV-03 | "Regra de ouro": campos da NotaBig (`snake_case`) dentro de `data`; a regra `api-contract` §4 pede `camelCase` em PT-BR | `09` §1.1 × regra | **Traduzido para a `api-contract`** (2026-12-12): respostas em `camelCase` com schema fechado; a tradução fica só em `infra/notabig/` (FIS-01 D-11). A entrada da NF-e segue o formato da NotaBig (FIS-03 D-7) | Resolvido (usuário) |
| DV-04 | `detalhes` como **objeto** nos 422 da conferência e da Sefaz; a `api-contract` §5 prevê `null` ou lista de campos | `09` §4.5 e §5.1 × regra | **Traduzido:** recusa da conferência em três códigos com lista de campos (FIS-03 D-5); Sefaz com código e motivo na mensagem; demais erros com `detalhes: null` | Resolvido (usuário) |
| DV-05 | `POST /v2/fiscal/nfe` respondia 200/202 (repasse); a `api-contract` §3 pede 201 ao criar | `09` §4.3 × regra | **Traduzido:** 201 quando cria o registro, 200 quando já existia, no padrão do backup (FIS-04 D-7) | Resolvido (usuário) |
| DV-06 | `/v2/fiscal/nfe` e `/v2/fiscal/eu` não seguem o "recurso no plural" da `api-contract` §2 | `09` × regra | Mantidos como no `09` (siglas e espelho da NotaBig) | Observação |
| DV-07 | O `09` §3.2 pede o CNPJ no log; a `backend-architecture` §6 proíbe CNPJ inteiro | `09` × regra | CNPJ **mascarado** (`11**********81`) | Resolvido na spec |
| DV-08 | O `Segredo` do `09` §3.2 vazaria no `console.log` (o Node usa `util.inspect`) | `09` | Campo privado `#` + `inspect` personalizado (FIS-02 §6.2) | Resolvido na spec |
| DV-09 | "Redigir certificado e senha no pino" exigiria mexer em `plataforma/logs` | `09` §3.4 | Não mexer; o módulo nunca loga corpo; teste varre o log (FIS-01 D-6) | Resolvido na spec |
| DV-10 | `idDaRequisicao @db.Uuid`, mas o `$request_id` do nginx tem 32 hexadecimais sem hífen e o cliente pode mandar qualquer texto | `09` §4.5 × `infra/nginx` | Normalização para UUID (FIS-01 §6.4.2) | Resolvido na spec |
| DV-11 | A segunda unicidade `(cnpj, ambiente, modelo, serie, numero)` bloquearia o número de uma nota `RECUSADA` que nunca chegou à NotaBig | `09` §4.5 | Não criada nesta fase (FIS-04 D-1); rever junto da U2 | Resolvido (recomendação aceita) |
| DV-12 | O teste `registro-de-notas-prisma.test.ts` precisa do sufixo `.integracao.test.ts` para rodar com banco | `09` §2 × `vitest.config.ts` | Nome corrigido na FIS-04 | Resolvido na spec |
| DV-13 | "Gravar `enviando`" a cada emissão rebaixaria uma nota já `autorizada` na repetição | `09` §4.3 | Tabela de transições sem regressão (FIS-04 §6.1) | Resolvido na spec |
| DV-14 | O `09` §4.2 lista `numero` entre os campos-texto, mas o número da nota é inteiro (`Nota` da NotaBig e o Prisma) | `09` | Premissa: é o **número do endereço** (FIS-03 D-3); confirmar no OpenAPI | Premissa |
| DV-15 | Arquivos fora do módulo que o `09` §2 não lista: CI, `deploy.sh`, banco descartável, `.gitignore`, `prisma.config.ts`, `plataforma/banco/prisma.ts`, `.dependency-cruiser.cjs`, `CLAUDE.md` | `09` §2 | Listados na FIS-01 §3 | Resolvido na spec |
| DV-16 | Legado e `apps/api` dividiriam a tabela `_prisma_migrations` do `public` | Lacuna (`09`, BKP-09) | Schema próprio `api_migracoes` (FIS-01 D-7); conferir com teste descartável | Resolvido (recomendação aceita) |
| DV-17 | Resposta 2xx fora do formato esperado não tem código | Lacuna `09` | `NOTABIG_RESPOSTA_INESPERADA` 503 (FIS-01 §4.2) | Resolvido na spec |
| DV-18 | Variáveis da NotaBig ausentes não têm comportamento definido | Lacuna `09` | Opcionais; 503 `NOTABIG_NAO_CONFIGURADA` (FIS-01 D-1) | Resolvido na spec |
| DV-19 | `NOTABIG_TIMEOUT_MS` sem valor e sem recomendação no `10` §5 (N6) | `09` §1.3 | 30000 ms (FIS-01 D-3) até a resposta da N6 | Resolvido (recomendação aceita) |
| DV-20 | O `10` (P20) cita um **prefixo de `ref`** em homologação que o `09` não descreve | `10` × `09` | Sem validação local; conferir antes do teste real (FIS-03 §6.1) | Premissa |
| DV-21 | O `09` não diz se a conferência trava `modelo` e `ambiente` | Lacuna `09` §5.1 | Trava igual à emissão (FIS-03 D-1) | Premissa |
| DV-22 | O 404 do `GET /nfe/{ref}` também pode ser chave de teste errada (como no certificado) | Lacuna `09` §5.2 | `dica` no erro; registro não muda (FIS-04 D-4) | Resolvido na spec |
| DV-23 | CNPJ alfanumérico (Receita Federal, a partir de julho/2026) × regra "14 dígitos" | `09` §3.2 | Premissa: só dígitos; perguntar à NotaBig (FIS-02 §6.1) | Premissa (pergunta nova à NotaBig) |
| DV-24 | O exemplo do `09` §4.5 usa uma `ref` com um nome de pessoa | `09` §4.5 | Specs usam `teste-0001` | Resolvido na spec |
| DV-25 | `CERTIFICADO_NAO_ENCONTRADO` seria 404 no certificado e 422 na emissão | `09` §3.3 e §4.3 | Na emissão, código próprio `EMITENTE_SEM_CERTIFICADO` (409) (FIS-04 D-13) | Resolvido |
| DV-26 | Os 422 sem `camada` são classificados por texto, mas as frases da NotaBig não estão no repositório | `09` §4.4 (N1) | Fragmentos como premissa (FIS-04 §6.7) | Premissa |
| DV-27 | A plataforma só tem os tipos de erro já existentes | Plataforma | 409 (`CONFLITO`) para regra de negócio e conflito de estado; 422 (`ENTRADA_INVALIDA`) para dados recusados; nenhum tipo novo (FIS-04 §4.4) | Resolvido |
| DV-28 | A skill `spec` pede `docs/fiscal/ACORDO.md` antes das specs e `docs/fiscal/` completo (SUMMARY, CHANGELOG, learn) | Skill §2.2 e §2.6 | O `09` vale como acordo; `SUMMARY.md` e `CHANGELOG.md` de `docs/fiscal/` são criados ao ativar a FIS-01 | Decidido (recomendação aceita) |
| DV-29 | A skill `spec` pede uma spec por vez | Skill §0 | Escritas juntas a pedido (Revisão 1) | Registrado |
| DV-30 | Texto do aviso quando `vence_em_dias` ≤ 0 (N9: não se sabe se a NotaBig devolve negativo) | Lacuna `09` §3.1 | Textos próprios para 0 e negativo (FIS-02 §6.4) | Premissa |
| DV-31 | O Express aceita até 100 KB de JSON: uma NF-e com muitos itens pode passar disso (413) | Lacuna `09` | Sem mudança no `main.ts` nesta fase; o certificado cabe (FIS-02 §6.6) | Observação |
| DV-32 | O `09` não diz o que fazer com 200 e `confere: false` | Lacuna `09` §5.1 | Repassar como veio (FIS-03 D-4); conferir no OpenAPI | Premissa |
| DV-33 | Arquivos novos em relação à árvore do `09` §2: `opcoes-do-fiscal.ts`, `aviso-de-vencimento.ts`, `http/id-da-requisicao.ts`, `portas/diario.ts` e `infra/diario-pino.ts` (o `10` §2 adiou o diário) | `09` §2 e `10` §2 | Cada um justificado na spec (FIS-01 §3, FIS-04 D-11) | Resolvido (aprovados) |
| DV-36 | O `09` não diz onde a nota vem no corpo do 422 `camada: "sefaz"` | Lacuna `09` §4.4 | Lida do campo `nota` ou do próprio corpo; sem nota legível → `INCERTO` (FIS-04 Revisão 2) | Premissa |
| DV-35 | O guard de admin do `/v2` não conferia papel (`role`): qualquer token válido do painel passava. A FIS-01 (critério 14) previa 403 para quem não é admin | FIS-01 × PLAT-04 (que deixou `@Roles` de fora) | **Resolvido em 2026-12-13 (ajuste A3):** o guard exige `role === 'ADMIN'`; 403 `SEM_PERMISSAO` para token válido sem o papel, 401 para ausente ou inválido. Vale para as 6 rotas do fiscal, as 3 do backup no `/v2` e as 3 antigas do backup (FIS-01 Revisão 4; nota na PLAT-04; lista no CHANGELOG) | Resolvido (usuário) |
| DV-34 | O formato interno dos itens de `divergencias` (camada conta) e `problemas` (camada regras) não está no `09` | Lacuna `09` §5.1 | Regra de montagem da lista de `detalhes` como premissa (FIS-03 §4.3, D-8); conferir no OpenAPI e no teste real | Premissa |
| DV-37 | O OpenAPI oficial da NotaBig diz que `Conferencia.itens` é um **inteiro**; a FIS-03 e os testes tratavam como **lista** (`z.array`). Com inteiro, a conferência aprovada viraria 503 `NOTABIG_RESPOSTA_INESPERADA` | OpenAPI da NotaBig × FIS-03 §6.4 | **Decidido (ajuste A4):** a leitura aceita lista ou inteiro; com inteiro, `itens: []` na resposta (contrato da plataforma inalterado); a quantidade não é repassada. FIS-03 Revisão 3 | Resolvido (usuário) |
| DV-38 | A rejeição da Sefaz 539 (número já usado com outra chave) e a 206 (NF-e já inutilizada) queimam o **número**, mas a FIS-04 §4.3 orientava corrigir e reenviar com a mesma ref e o mesmo número | Achado no teste em homologação (2026-12-13) × FIS-04 §4.3 | **Traduzido** (ajuste A2): 409 `NUMERO_JA_USADO` e 409 `NUMERO_INUTILIZADO` (novo), mensagem manda usar outro número e ref nova; registro segue `REJEITADA`; regra em tabela única em `dominio/erros.ts` (FIS-04 Revisão 3). O código 204 fica em aberto | Resolvido (pedido do usuário) |
| DV-39 | O exemplo de corpo da FIS-03 §4.1 tinha `items` vazio e campos que a NotaBig não aceita no padrão (`razao_social` em maiúsculas, sem `cidade`/`indicador_ie`, regime fora do MEI) | OpenAPI da NotaBig × FIS-03 §4.1 | **Corrigido só no exemplo** (ajuste A5): item completo com `ncm`, emitente MEI, sem `data_emissao`, dados fictícios, `ref` com prefixo `andre-` (FIS-03 Revisão 4). Tipos de `cfop` e `valor_unitario_comercial` a conferir no teste real | Resolvido (pedido do usuário) |
| DV-40 | "Fora do prazo → 501, repassado" no cancelamento: o OpenAPI **não** lista 501 nas respostas e não diz se é o **status HTTP 501** ou o **código da Sefaz 501** (cancelamento intempestivo) num 422 `sefaz`. E o legado já usa o HTTP 501 para outro assunto (`fiscal-onboarding.service.ts`) | OpenAPI (`/nfe/{ref}/cancelamento`) × legado | Os dois casos viram **409 `PRAZO_DE_CANCELAMENTO_ENCERRADO`**; a plataforma nunca responde 501 (FIS-05 D-7); pergunta N11 | Premissa |
| DV-41 | O schema `Evento` não traz a **sequência** da carta (só `codigo_sefaz`, `motivo`, `protocolo`, `justificativa`), mas os arquivos da carta são pedidos por sequência | OpenAPI (`NotaCartaCorrecao`) | Lida de `carta_correcao.sequencia` se vier; senão `null` (FIS-05 §6.6); pergunta N12 | Premissa |
| DV-42 | No 422 `camada: "sefaz"` de um evento o corpo é uma `Nota` + `message`: não se sabe se `codigo_sefaz`/`motivo` são da recusa do evento ou da autorização | OpenAPI (`RecusaSefaz` nos eventos) | Nenhum erro de evento muda o registro da nota; código e motivo lidos do objeto do evento ou do corpo (FIS-05 D-5, §6.7); pergunta N13 | Premissa |
| DV-43 | A carta de correção **não** é idempotente na NotaBig (cada pedido aceito gasta uma sequência; sem `Idempotency-Key`) | OpenAPI | Repetir com o mesmo texto é reenvio; texto diferente com a anterior sem resposta → 409 `CARTA_ANTERIOR_SEM_RESPOSTA` (FIS-05 D-4); pergunta N14 | Resolvido na spec |
| DV-44 | O cliente HTTP só lê JSON, manda sempre `Accept: application/json` e trata todo 5xx como `INCERTO`; os arquivos são XML/PDF e o 501 e o 500 do sha256 são respostas definitivas | FIS-01 §6.4 × OpenAPI | `statusDevolvidos` por pedido (FIS-05 §6.6) e método `baixar` com `Accept` e limite de tamanho (FIS-06 §6.2); o `enviar` não muda | Resolvido na spec |
| DV-45 | O envelope `{ data }` da plataforma embrulha toda resposta; um arquivo não pode ir embrulhado | `plataforma/http/envelope.interceptor.ts` × FIS-06 | `@Res()` no controller do módulo, sem mexer na plataforma (FIS-06 D-3). Implementado em 2026-12-13 | Resolvido (usuário) |
| DV-46 | O 500 "XML guardado não confere com o sha256" não tem código: só texto | OpenAPI (rotas de arquivo) | Reconhecido pelo texto "sha256" → 503 `NOTABIG_ARQUIVO_CORROMPIDO` (FIS-06 D-7); pergunta N15 (ligada à N1) | Premissa |
| DV-47 | **U2:** quem aloca o número da nota (plataforma ou ERP) | `10` §3 e §5 | **Decidido pelo usuário (2026-12-13): a plataforma aloca.** Implementado na FIS-07 parte (a) | Resolvido (usuário) |
| DV-48 | A FIS-04 §2 ("quem chama informa `numero` e `serie`"), a §7.1 abaixo (U2) e a mensagem do ajuste A2 ("envie com OUTRO número") contradizem a premissa da FIS-07 | FIS-04 × FIS-07 | Notas de revisão aplicadas em 2026-12-14: FIS-01 Revisão 6, FIS-03 Revisão 5, FIS-04 Revisão 5 | Resolvido |
| DV-49 | O `ConfirmarNota` grava sem condição: com a tarefa de reconciliação, uma resposta velha pode rebaixar uma nota que a consulta manual acabou de autorizar | FIS-04 §6.5 × FIS-07 (c) | Gravação condicional com o `atualizadaEm` como versão, em todo o `ConfirmarNota` (FIS-07 D-12); implementada com teste de corrida | Resolvido (usuário) |
| DV-50 | O contrato não limita o tamanho da faixa de inutilização (até 999.999.999 números); um erro de digitação é irreversível | OpenAPI (`PedidoInutilizacao`) | Regra da plataforma: no máximo 1000 números por pedido (FIS-07 D-8); pergunta N18 | Resolvido (usuário) |
| DV-51 | Na reconciliação, um 404 em `GET /nfe/{ref}` pode ser chave de teste errada (DV-22), e não "a nota não existe" | FIS-04 D-4 × FIS-07 (c) | Pré-voo `GET /eu` antes de cada execução; 404 só fecha nota `ENVIANDO` antiga (FIS-07 D-13, D-14) | Resolvido na spec |
| DV-52 | A NotaBig devolve 422 com `numeros_usados`; a `api-contract` §5 põe em `detalhes` só lista de campos | OpenAPI (`ErroInutilizacao`) × regra | 409 `FAIXA_COM_NOTA_EMITIDA` com os números na **mensagem** e `detalhes: null` (FIS-07 §4.5) | Resolvido na spec |
| DV-53 | Depois de um 503 na inutilização, a repetição pode receber 563, 256 ou 206 da Sefaz (OpenAPI), sem dizer o que a NotaBig grava | OpenAPI (`/nfe/inutilizacao` 503) | 563 e 206 = "já estava inutilizada" (200); 256 = 409 em parte (FIS-07 D-10); pergunta N17 | Premissa |
| DV-54 | A inutilização aceita `serie` 0 (contrato: 0 a 889), mas a emissão desta plataforma exige série ≥ 1; e a conferência continua exigindo `numero` mesmo com a alocação | OpenAPI × FIS-03 §6.5 | Inutilização segue o contrato (0 a 889); conferência sem mudança (FIS-07 §4.1, §4.4) | Observação |

### 7.1. Recomendações do `10` §5 assumidas como premissa

| Item | Premissa usada | Onde |
|------|----------------|------|
| U1 | Só o admin chama; `ambiente: 2` forçado por `FISCAL_AMBIENTES_LIBERADOS=2` | Todas |
| U2 | **Decidida (usuário): a plataforma aloca o `numero`** (FIS-07 parte a); a `serie` continua informada. Antes (FIS-04 §2), quem chamava informava os dois | FIS-04 Revisão 5; FIS-07 |
| U4 | Rota `/eu` incluída (já decidida em 2026-12-12) | FIS-01 |
| U5 | `registro` na resposta controlado por `FISCAL_ANEXAR_REGISTRO` | FIS-04 §6.9 |
| U7 | Aviso de vencimento com 30 dias | FIS-01 §6.1, FIS-02 §6.4 |
| N9 | "50 KB" = arquivo decodificado | FIS-02 D-1 |
