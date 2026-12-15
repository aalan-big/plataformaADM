# Fiscal 11 — Produção: emitir NF-e de verdade pela NotaBig e preparar a virada do `/erp/fiscal/`

| Campo        | Valor |
|--------------|-------|
| Status       | Concluída (2026-12-15), com a verificação em produção (critério 8) **não verificada** (do usuário) |
| Lugar        | Sistema novo (`apps/api/src/plataforma/config/`, `apps/api/src/modulos/fiscal/`); docs (`docs/`, `infra/nginx/README.md`, `.agent/docs/fiscal/`) |
| Fase         | 3 · Fiscal, construção antecipada ([ADR-001](../../../docs/fiscal/adr/ADR-001-CONSTRUIR-ANTES-DAS-FASES-1-E-2.md)) e ponte do ERP ([ADR-003](../../../docs/fiscal/adr/ADR-003-PONTE-LEGADO-ERP-DO-FISCAL-NFE-PELA-NOTABIG.md)) |
| Dependências | FIS-01 a FIS-09 e FIS-13 (concluídas). Sem migração, sem dependência nova |
| Bloqueia     | A **virada** do `/erp/fiscal/` no nginx (o último portão de código, §7 D-1) |
| Referência   | [`docs/fiscal-v2/10`](../../../../docs/fiscal-v2/10-pendencias-e-divergencias-notabig.md) (N2, N4, U3); [`docs/erp-fiscal-contrato.md`](../../../../docs/erp-fiscal-contrato.md) item 8; [`infra/nginx/README.md`](../../../../infra/nginx/README.md) §"Fiscal"; relatório [`docs/relatorio-rotas-erp-2026-12-15.md`](../../../../docs/relatorio-rotas-erp-2026-12-15.md) §7 |

> **Decisões do usuário (2026-12-15) que moldam esta spec:**
> 1. A API nova (`api-nova`) roda **na mesma VPS da NotaBig**. A produção da NotaBig só responde de dentro dela (`127.0.0.1:8081`; `docs/fiscal-v2/10` item 5 e N4/U3).
> 2. **Só produção** depois da virada: a API nova aponta para a NotaBig de produção. Homologação fica em outro ambiente (ex.: Render), com a configuração dele.
> 3. A **numeração** da plataforma (`fiscal.numeracao`) já está preenchida com a numeração atual de cada loja.
> 4. Os **certificados** das lojas já estão no cofre da NotaBig.
> 5. **Cotas arquivadas por enquanto** (a FIS-10 sai dos portões): `GET /erp/fiscal/franquia` e `GET /erp/fiscal/nfe/consumo` continuam em `503 FRANQUIA_NAO_DISPONIVEL`, e o excedente não é cobrado até a FIS-10 voltar.
> 6. Saem dos portões da virada: **FIS-10**, **FIS-12** e o **Portão A** (`X-ERP-Versao`; a ponte não exige o cabeçalho). As lojas já foram avisadas (NFC-e e NFS-e em `501`).

> **Revisão 1 (2026-12-15) — implementação (aprovada pelo usuário com as recomendações de P-1 e P-2):**
> - **P-1:** a mensagem do `409 AMBIENTE_NAO_LIBERADO` passou a ser montada pela lista liberada (`ambienteNaoLiberado(pedido, liberados)` em `dominio/erros.ts`). Com só a homologação liberada (`[2]`, o padrão) a frase continua **a mesma de antes** (nenhum teste antigo nem gravação mudou); com `[1]`: "Esta plataforma não emite no ambiente 2 (homologação) agora. Ambientes liberados: 1 (produção)."
> - **P-2:** a consulta das fichas em homologação entrou no roteiro do `infra/nginx/README.md` (usuário roda no banco de produção).
> - **§6.1:** confirmado que `"1"` já passava pela validação; mudaram só a mensagem e os comentários, e os casos de teste cobrem o valor.
> - **Arquivos fora da §3:** `dominio/ambiente.ts` (passa o pedido e a lista ao erro, por causa da P-1) e `.agent/specs/fiscal/completed/SPEC-13-...md` (nota de revisão, prevista na §8).
> - **Verificação:** `npm run test:api` com PostgreSQL local descartável, **108 arquivos, 1193 testes verdes** (16 novos; os 55 contratos do fiscal e os 50 do backup continuam verdes); `typecheck`, `fronteiras` (361 módulos, 0 violações) e `openapi:conferir` limpos. **Não verificado:** produção de verdade (critério 8), do usuário.

## 1. Objetivo

Hoje a plataforma só emite em **homologação** (notas de teste). Esta spec deixa a API nova pronta para emitir **NF-e de verdade** (ambiente `1`) pela NotaBig e fecha os últimos portões de código para virar o `/erp/fiscal/` no nginx. Em termos simples:

- **Configuração:** dá para dizer "só produção" (`FISCAL_AMBIENTES_LIBERADOS=1`). Hoje só existem "só homologação" (`2`) e "as duas" (`1,2`). E a API **se recusa a subir** se alguém misturar a chave de teste da NotaBig com a produção.
- **Vigia do token:** o token da NotaBig vence a cada 90 dias e, vencido, **para toda a emissão**. Uma tarefa diária confere o token e escreve um aviso no log com antecedência. Ela também avisa se faltar alguma permissão que a emissão precisa.
- **Docs e decisões:** registra as decisões de 2026-12-15 na ADR-003 (portões novos), atualiza o roteiro de virada e a lista de variáveis de produção, e deixa um roteiro de verificação **depois** do deploy e **antes** de virar.

**Não muda nenhuma rota, nenhum formato de resposta e nenhuma tabela.** O comportamento das rotas em produção já existe: ele só fica liberado pela configuração.

## 2. Escopo

**Dentro do escopo**
- `FISCAL_AMBIENTES_LIBERADOS` aceita também `"1"` (só produção).
- Trava de boot: produção liberada **com** `NOTABIG_CHAVE_TESTE` preenchida → a API não sobe.
- Tarefa diária `fiscal.vigiar-token-da-notabig`: vencimento do token e permissões obrigatórias, com aviso no log (`pino`, nível `warn`/`error`).
- `.env.example`: bloco de produção comentado (sem valores).
- Docs: ADR-003 (revisão com os portões novos), `infra/nginx/README.md` (lista de portões e roteiro de verificação), `docs/erp-fiscal-contrato.md` item 8, `docs/erp-portas-de-entrada.md` (nota do fiscal), `SUMMARY`/`CHANGELOG` do fiscal, `.agent/docs/_arquitetura/SUMMARY.md`, índice `specs/fiscal/README.md`.

**Fora do escopo** (registrado)
- **Cota, franquia e excedente** (FIS-10): arquivada por decisão do usuário (§7 D-1).
- **Semente da numeração e certificados** (FIS-12): já feitos pelo usuário. A remoção do legado fiscal e o cancelamento da Focus continuam na FIS-12.
- **Lembrete de números a inutilizar** (buracos na numeração, prazo até o dia 10 do mês seguinte): continua visível no `GET /v2/fiscal/numeracao/{cnpj}`. A tarefa automática fica para depois (§7 D-6).
- **Rotação automática do token:** a NotaBig não tem rota para isso (N2 em aberto). A troca é manual (§6.4).
- **Virar o nginx:** é do usuário (`AGENT.md` §6.3). Esta spec só deixa o roteiro pronto.
- **Envio de e-mail ou push no aviso:** o módulo `comunicacao` ainda não existe. O aviso fica no log e no `GET /v2/fiscal/eu`.

## 3. Arquivos afetados

| Arquivo | Ação | O quê |
|---------|------|-------|
| `apps/api/src/plataforma/config/configuracao.ts` | alterar | `FISCAL_AMBIENTES_LIBERADOS` aceita `"1"`; nova trava "produção + chave de teste" (§6.1, §6.2) |
| `apps/api/src/plataforma/config/testes/configuracao.test.ts` | alterar | Caso 4 passa a aceitar `"1"`; casos novos da trava (§10.1) |
| `apps/api/.env.example` | alterar | Comentários de produção no bloco "Fiscal (NotaBig)" (§6.5) |
| `apps/api/src/modulos/fiscal/aplicacao/tarefas/vigiar-token-da-notabig.ts` | criar | Caso de uso da tarefa diária (§6.3) |
| `apps/api/src/modulos/fiscal/infra/tarefas-agendadas.ts` | alterar | Registra a tarefa nova no boot quando a NotaBig está configurada (§6.3.3) |
| `apps/api/src/modulos/fiscal/fiscal.module.ts` | alterar | Provider do caso de uso novo; `TarefasAgendadasDoFiscal` recebe a configuração da NotaBig |
| `apps/api/src/modulos/fiscal/testes/vigiar-token-da-notabig.test.ts` | criar | Casos §10.2 |
| `apps/api/src/modulos/fiscal/testes/tarefas-agendadas.integracao.test.ts` | alterar | Casos §10.3 (o teste já existe, com pg-boss de verdade; o construtor ganha os parâmetros novos) |
| `.agent/docs/fiscal/adr/ADR-003-PONTE-LEGADO-ERP-DO-FISCAL-NFE-PELA-NOTABIG.md` | alterar | Revisão com os portões de 2026-12-15 (§8) |
| `infra/nginx/README.md` | alterar | Seção "Fiscal": portões novos, variáveis de produção, roteiro de verificação (§6.6) |
| `docs/erp-fiscal-contrato.md` | alterar | Item 8 (produção liberada pela configuração) e item 7 (franquia em 503 até a FIS-10, sem data) |
| `docs/erp-portas-de-entrada.md` | alterar | Nota do fiscal: a ponte emite em produção depois da virada |
| `.agent/specs/fiscal/README.md`, `.agent/docs/fiscal/SUMMARY.md`, `CHANGELOG.md`, `.agent/docs/_arquitetura/SUMMARY.md` | alterar | Situação da FIS-11 e portões novos (skill `doc`) |

Conferido no código: `FISCAL_AMBIENTES_LIBERADOS` é lido só em `configuracao.ts` e repassado pelo `fiscal.module.ts` (`ambientesLiberados`); quem decide é `dominio/ambiente.ts` (`exigirAmbienteLiberado`), usado na conferência, emissão, inutilização e semente da numeração, e a `config` (painel e ERP) mostra `ambienteLiberado`. Nada disso muda: aceitar `[1]` já funciona nessas funções (elas só perguntam "está na lista?").

## 4. Contrato da API

**Nenhuma rota nova e nenhuma resposta muda.** O que muda é **quando** cada resposta aparece:

| Situação | Antes (`FISCAL_AMBIENTES_LIBERADOS=2`) | Depois, em produção (`=1`) |
|----------|----------------------------------------|----------------------------|
| Ficha da loja com `ambiente: 1` emite (`POST /erp/fiscal/nfe/emitir`, `POST /v2/erp/fiscal/nfe`) | `409 AMBIENTE_NAO_LIBERADO` | Emite na Sefaz de verdade |
| Ficha com `ambiente: 2` emite | Emite em homologação | `409 AMBIENTE_NAO_LIBERADO` (mensagem já existente: ver D-4) |
| `GET /erp/fiscal/config` / `GET /v2/erp/fiscal/config` com ficha `ambiente: 1` | pendência "ambiente não liberado" | Sem essa pendência |
| `PUT /v2/fiscal/numeracao/{cnpj}` com `ambiente: 2` | 200/201 | `409 AMBIENTE_NAO_LIBERADO` |

As rotas antigas continuam no formato do legado (FIS-13); os 55 contratos não mudam (as gravações usam a configuração de teste, `[2]`).

## 5. Dados e eventos

Nenhuma tabela, migração ou evento. A tarefa nova só **lê** a NotaBig (`GET /eu`) e escreve no log.

## 6. Especificação técnica

### 6.1. `FISCAL_AMBIENTES_LIBERADOS` aceita `"1"`

Hoje o valor `"1"` já passa pela validação (só `1` e `2` são recusados se forem outra coisa), mas a mensagem de erro diz `"2" ou "1,2"` e o caso de teste 4 não cobre `"1"`. Confirmar com o teste (§10.1, caso C1) e trocar só a mensagem e o comentário:

```ts
// Ambientes fiscais que a plataforma aceita: "2" (só homologação, o padrão), "1" (só produção)
// ou "1,2" (as duas). Qualquer outro valor derruba o boot (liberar produção sem querer seria grave).
FISCAL_AMBIENTES_LIBERADOS: z.string().default('2').transform((texto, contexto) => {
  // ... (o mesmo de hoje)
  if (ambientes.length === 0 || ambientes.some(ambiente => ambiente !== 1 && ambiente !== 2)) {
    // A mensagem passa a citar os três valores válidos.
    contexto.addIssue({ code: 'custom', message: 'FISCAL_AMBIENTES_LIBERADOS deve ser "2", "1" ou "1,2"' })
    return z.NEVER
  }
  return [...new Set(ambientes)] as (1 | 2)[]
}),
```

O padrão continua `"2"`: **sem** a variável, nada vai para produção.

### 6.2. Trava de boot: produção com chave de teste

A `NOTABIG_CHAVE_TESTE` só existe no servidor de teste da NotaBig. Produção liberada **e** chave de teste preenchida quer dizer que a configuração está misturada (a API apontaria a produção para o servidor de teste, ou mandaria a chave de teste à produção). Mesmo molde das travas que já existem no fim de `lerConfiguracao`:

```ts
// Produção liberada (ambiente 1 na lista) com a chave do ambiente de TESTE preenchida:
// configuração misturada. Melhor não subir do que emitir no lugar errado.
if (dados.FISCAL_AMBIENTES_LIBERADOS.includes(1) && dados.NOTABIG_CHAVE_TESTE)
  throw new Error('Configuração inválida — a API não sobe:\n- NOTABIG_CHAVE_TESTE deve ficar vazia quando FISCAL_AMBIENTES_LIBERADOS libera a produção (1)')
```

Não há trava sobre o endereço (`127.0.0.1`): o endereço da NotaBig de produção é decisão de infraestrutura e pode mudar (D-3).

### 6.3. Tarefa diária `fiscal.vigiar-token-da-notabig`

#### 6.3.1. O que faz

Uma vez por dia (08h15, fuso de São Paulo), chama o caso de uso `ConsultarToken` que já existe (FIS-01) e escreve no log:

| Resultado | Nível | Mensagem (exata) |
|-----------|-------|------------------|
| Token válido, sem aviso, com todas as permissões | `info` | `[fiscal] token da NotaBig em dia (vence em <data ISO>)` |
| `aviso` preenchido (vence em até `FISCAL_AVISO_VENCIMENTO_DIAS` dias, ou já venceu) | `aviso` | `[fiscal] <o texto do aviso>` (ex.: `O token da NotaBig vence em 5 dias. Providencie a troca.`) |
| Falta permissão obrigatória | `erro` | `[fiscal] o token da NotaBig não tem as permissões: <lista separada por vírgula>` |
| A NotaBig não respondeu ou recusou o token | `erro` | `[fiscal] não foi possível conferir o token da NotaBig: <codigo do erro>` |

Permissões obrigatórias (as que a ponte e o painel usam): `nfe:emitir`, `nfe:consultar`, `nfe:cancelar`, `nfe:corrigir`, `nfe:inutilizar`, `certificados:gerir`.

A tarefa **nunca lança erro** para o agendador (um erro aqui não pode derrubar nada): tudo vira linha de log.

#### 6.3.2. Caso de uso (`aplicacao/tarefas/vigiar-token-da-notabig.ts`)

```ts
// ============================================================================
// Tarefa diária (fiscal FIS-11 §6.3): confere o token da plataforma na NotaBig.
// O token vence a cada 90 dias e, vencido, para TODA a emissão. Esta tarefa avisa
// antes, no log, e também avisa se faltar permissão que a emissão precisa.
// Ela nunca lança erro: tudo vira uma linha de log (o agendador não pode cair por isso).
// ============================================================================
import { randomUUID } from 'node:crypto'
import { ErroDeNegocio } from '../../../../plataforma/erros/erro-de-negocio' // o erro com "codigo" estável
import type { ConsultarToken } from '../consultar-token'
import type { Diario } from '../portas/diario'

// As permissões que a ponte do ERP e o painel usam. Sem uma delas, alguma rota responde 503.
export const PERMISSOES_OBRIGATORIAS = ['nfe:emitir', 'nfe:consultar', 'nfe:cancelar', 'nfe:corrigir', 'nfe:inutilizar', 'certificados:gerir'] as const

export class VigiarTokenDaNotabig {
  constructor(
    private readonly consultarToken: ConsultarToken, // o caso de uso da FIS-01 (já calcula o "aviso")
    private readonly diario: Diario, //                 onde as mensagens vão (log em JSON)
  ) {}

  async executar(): Promise<void> {
    try {
      // "quem: null": ninguém pediu, foi o agendador. O id liga esta chamada aos logs da NotaBig.
      const token = await this.consultarToken.executar({ idDaRequisicao: randomUUID(), requisicaoId: null, quem: null })
      // Quais das obrigatórias NÃO vieram na lista do token.
      const faltando = PERMISSOES_OBRIGATORIAS.filter(p => !token.permissoes.includes(p))
      if (faltando.length > 0) this.diario.erro(`[fiscal] o token da NotaBig não tem as permissões: ${faltando.join(', ')}`)
      if (token.aviso) this.diario.aviso(`[fiscal] ${token.aviso}`)
      if (faltando.length === 0 && !token.aviso) this.diario.info(`[fiscal] token da NotaBig em dia (vence em ${token.tokenVenceEm})`)
    } catch (erro) {
      // Erro conhecido (NotaBig fora do ar, token recusado...) tem "codigo"; o resto vira "ERRO_INESPERADO".
      const codigo = erro instanceof ErroDeNegocio ? erro.codigo : 'ERRO_INESPERADO'
      this.diario.erro(`[fiscal] não foi possível conferir o token da NotaBig: ${codigo}`)
    }
  }
}
```

> Conferido: o `ConsultarToken` traduz a falha da NotaBig para `ErroDeNegocio` (`plataforma/erros/erro-de-negocio.ts`), que tem o campo `codigo`.

#### 6.3.3. Agendamento (`infra/tarefas-agendadas.ts`)

```ts
// A vigia do token: todo dia às 08h15 (São Paulo), no máximo 1 minuto por execução.
export const TAREFA_VIGIAR_TOKEN = { nome: 'fiscal.vigiar-token-da-notabig', cron: '15 8 * * *', limiteEmSegundos: 60 }
```

No `onApplicationBootstrap`, **depois** do bloco da reconciliação (que continua igual):

```ts
// Sem NotaBig configurada não há token para vigiar: remove a agenda (pode ter ficado de um boot antigo).
if (!this.config.NOTABIG_URL_BASE) {
  await this.agendador.remover(TAREFA_VIGIAR_TOKEN.nome)
  return
}
await this.agendador.registrar({ ...TAREFA_VIGIAR_TOKEN, executar: async () => { await this.vigiar.executar() } })
this.diario.info('[fiscal] vigia do token da NotaBig LIGADA (todo dia às 08h15)')
```

O `return` antecipado do bloco da reconciliação (quando ela está desligada) precisa sair: hoje ele encerra o método. Reorganizar em duas funções privadas (`ligarReconciliacao()` e `ligarVigiaDoToken()`), chamadas em sequência.

**Sem variável nova:** a vigia liga sozinha quando a NotaBig está configurada (D-5). A configuração injetada passa a ser `Pick<Configuracao, 'FISCAL_RECONCILIACAO_ATIVA' | 'NOTABIG_URL_BASE'>`.

### 6.4. Troca do token (procedimento, sem código)

Documentado no `infra/nginx/README.md` §"Fiscal" (N2 ainda sem resposta da NotaBig):

1. Pedir o token novo à NotaBig **antes** do aviso chegar a 0 dias (a NotaBig dá 24 h em que os dois valem).
2. Trocar `NOTABIG_TOKEN` no `apps/api/.env` da VPS.
3. `pm2 reload api-nova --update-env` (feito pelo usuário).
4. Conferir: `GET /v2/fiscal/eu` com o token do admin → `tokenVenceEm` novo, `aviso: null`.

### 6.5. `.env.example` (só comentários, nenhum valor)

No bloco "Fiscal (NotaBig)", acrescentar:

```bash
# PRODUÇÃO (fiscal FIS-11): a NotaBig de produção só responde de DENTRO da VPS dela.
#   NOTABIG_URL_BASE  = o endereço local da NotaBig de produção, com /api/v1 no fim
#   NOTABIG_TOKEN     = o token de PRODUÇÃO
#   NOTABIG_CHAVE_TESTE = VAZIA (preenchida com produção liberada, a API não sobe)
#   FISCAL_AMBIENTES_LIBERADOS = 1 (só produção)
#   FISCAL_URL_ASSINADA_SEGREDO = obrigatória (32+ caracteres)
#   FISCAL_RECONCILIACAO_ATIVA = true depois da primeira emissão conferida
```

E a linha `# Ambientes aceitos: 2 (só homologação) ou 1,2.` vira `# Ambientes aceitos: 2 (só homologação), 1 (só produção) ou 1,2.`

### 6.6. `infra/nginx/README.md` — seção "Fiscal"

Substituir a lista "Só vire depois de tudo isto estar feito" por:

1. **FIS-11 no ar** (esta spec) e o deploy feito com as variáveis de produção (§6.5).
2. **Verificação depois do deploy, antes de virar** (usuário, com o token do admin, de dentro da VPS ou pelo domínio):
   - `GET /v2/saude` → 200.
   - `GET /v2/fiscal/eu` → 200, `aviso: null`, e as 6 permissões de §6.3.1 na lista.
   - `GET /v2/fiscal/numeracao/{cnpj}?ambiente=1&modelo=55&serie=<série>` de **duas ou três lojas** → o próximo número bate com o da última nota da Focus + 1.
   - `GET /v2/fiscal/certificados/{cnpj}` dessas lojas → 200 e validade futura.
   - Log da API nova: a linha `[fiscal] token da NotaBig em dia` (ou o aviso) depois das 08h15.
3. **Primeira nota de verdade, controlada:** escolher **uma** loja (de preferência a da própria empresa) e emitir pelo painel (`POST /v2/fiscal/nfe`, `ambiente: 1`) uma nota real que a loja precisaria emitir de qualquer jeito. Conferir `AUTORIZADA`, o XML e o DANFE. (Esta spec não define uma "nota de teste" em produção: em produção toda nota autorizada vale.)
4. **ERP atualizado** mandando a `uf` na inutilização (única mudança do que o ERP envia).
5. **Contratos verdes** no CI do commit publicado (job `api`).

Depois disso, o bloco `location /erp/fiscal/` (sem mudança) e o "Voltar" (sem mudança). Acrescentar em "Depois da virada": "Franquia e consumo respondem `503 FRANQUIA_NAO_DISPONIVEL` e o excedente não é cobrado até a FIS-10 voltar (decisão de 2026-12-15)." e "Ligue `FISCAL_RECONCILIACAO_ATIVA=true` e recarregue, depois da primeira nota conferida."

## 7. Decisões desta spec

| # | Decisão | Motivo | Alternativa descartada |
|---|---------|--------|------------------------|
| D-1 | Portões da virada passam a ser: FIS-11, verificação de §6.6, ERP com `uf` e contratos verdes. Saem FIS-10, FIS-12 e Portão A | Decisão do usuário (2026-12-15) | Manter os portões da ADR-003 original |
| D-2 | Produção por **configuração** (`FISCAL_AMBIENTES_LIBERADOS=1`), sem código novo nas regras | As travas já perguntam "está na lista?"; o código de produção é o mesmo testado em homologação | Uma chave por loja ou por rota (a virada é "todas as lojas de uma vez", ADR-003) |
| D-3 | Trava de boot só para "produção + chave de teste"; nenhuma trava sobre o endereço | A mistura de chaves é o erro provável e fácil de detectar; o endereço é infraestrutura | Exigir `127.0.0.1` no `NOTABIG_URL_BASE` (quebra se a NotaBig mudar de porta ou de máquina) |
| D-4 | Ficha em `ambiente: 2` recebe o `409 AMBIENTE_NAO_LIBERADO` de sempre, cuja mensagem hoje diz "só emite em homologação" | **Pergunta P-1** (§11): a mensagem fica errada em produção | — |
| D-5 | A vigia do token liga sozinha quando a NotaBig está configurada (sem variável nova) | Só lê; o risco de ficar desligada sem querer é maior que o de ficar ligada | Variável `FISCAL_VIGIA_TOKEN_ATIVA` |
| D-6 | Aviso só no log (e no `GET /v2/fiscal/eu`) | Não há módulo `comunicacao` (e-mail, push) | Mandar e-mail pelo legado (proibido: legado congelado e módulo de outra camada) |
| D-7 | A ADR de troca de provedor (V2) **é** a ADR-003 (Focus → NotaBig, aceita) com a revisão desta spec; nenhuma ADR nova | A ADR-003 já decidiu a troca, o escopo e a volta | Escrever uma ADR-004 só para "produção" |

## 8. Ajustes em outras specs e docs

- **ADR-003**, nota no topo: `> **Revisão 1 (2026-12-15) — portões da virada (decisão do usuário):** saem a FIS-10 (cotas arquivadas: franquia e consumo seguem em 503, excedente não cobrado até ela voltar), a FIS-12 (numeração e certificados já preparados pelo usuário; a remoção do legado e o cancelamento da Focus continuam nela) e o Portão A (a ponte não exige X-ERP-Versao). Ficam: FIS-11, a verificação do infra/nginx/README.md, o ERP com a uf e os contratos verdes.` A §2 item 3 recebe "(ver Revisão 1)".
- **FIS-13** (concluída), nota de revisão: "Portões da virada revistos em 2026-12-15 (ADR-003 Revisão 1, FIS-11)."
- **Índice `specs/fiscal/README.md`**: FIS-11 sai de "planejadas" e entra no mapa; FIS-10 e FIS-12 deixam de ser "Portão da virada".

## 9. Critérios de aceite

- [x] 1. `FISCAL_AMBIENTES_LIBERADOS=1` sobe a API com `[1]`; `"2"`, `"1,2"` continuam iguais; valores inválidos derrubam com a mensagem nova.
- [x] 2. Com `1` na lista e `NOTABIG_CHAVE_TESTE` preenchida, `lerConfiguracao` lança a mensagem exata de §6.2; com `2` e chave preenchida, sobe.
- [x] 3. Com `[1]`, emitir para uma ficha `ambiente: 1` chama a NotaBig com `ambiente: 1`; para uma ficha `ambiente: 2` responde `409 AMBIENTE_NAO_LIBERADO` sem chamar a NotaBig (teste de unidade da emissão com a configuração `[1]`).
- [x] 4. A vigia escreve as 4 mensagens de §6.3.1 nos casos certos e nunca lança erro.
- [x] 5. No boot, a vigia é registrada quando há `NOTABIG_URL_BASE` e removida quando não há; a reconciliação continua com o comportamento de hoje.
- [x] 6. `npm run test:api` (com PostgreSQL), `typecheck`, `fronteiras` e `openapi:conferir` verdes; os 55 contratos do fiscal e os 50 do backup continuam verdes.
- [x] 7. Docs de §3 atualizados; nenhum valor de segredo em arquivo nenhum.
- [ ] 8. **(usuário, depois do deploy)** Verificação de §6.6 itens 2 e 3 feita em produção. **Não verificável pelo agente** (o agente não chama a NotaBig nem emite nota real).

## 10. Casos de teste

### 10.1. `plataforma/config/testes/configuracao.test.ts`
- C1. `FISCAL_AMBIENTES_LIBERADOS: '1'` → `[1]`.
- C2. Caso 4 atualizado: `'2'` → `[2]`; `'1,2'` → `[1, 2]`; `'1, 1'` → `[1]`; `'3'`, `'0'`, `'abc'`, `','`, `''` derrubam com `/"2", "1" ou "1,2"/`.
- C3. `'1'` + `NOTABIG_CHAVE_TESTE: 'x'` + NotaBig configurada → lança `/NOTABIG_CHAVE_TESTE deve ficar vazia/`.
- C4. `'1,2'` + `NOTABIG_CHAVE_TESTE: 'x'` → lança (a produção está na lista).
- C5. `'2'` + `NOTABIG_CHAVE_TESTE: 'x'` → sobe.
- C6. `'1'` + `NOTABIG_CHAVE_TESTE: ''` → sobe (vazia conta como ausente).

### 10.2. `modulos/fiscal/testes/vigiar-token-da-notabig.test.ts` (porta do token falsa, relógio parado, diário em memória)
- V1. Token com as 6 permissões e vencimento em 60 dias → uma linha `info` com a data.
- V2. Vencimento em 5 dias (limite 30) → uma linha `aviso` com `O token da NotaBig vence em 5 dias. Providencie a troca.`; nenhuma `info`.
- V3. Token vencido → `aviso` com `O token da NotaBig venceu. Gere um token novo.`
- V4. Faltam `nfe:cancelar` e `certificados:gerir` → `erro` com `nfe:cancelar, certificados:gerir` (na ordem de `PERMISSOES_OBRIGATORIAS`); nenhuma `info`.
- V5. Falta permissão **e** vence em 5 dias → uma `erro` e uma `aviso`.
- V6. A NotaBig responde 401 → `erro` com o código traduzido; `executar()` resolve sem lançar.
- V7. A porta lança um erro qualquer (`new Error`) → `erro` com `ERRO_INESPERADO`; resolve sem lançar.
- V8. A mensagem de log **não** contém o token (nenhum argumento do diário contém o valor de `NOTABIG_TOKEN` usado no teste).

### 10.3. `modulos/fiscal/testes/tarefas-agendadas.integracao.test.ts` (pg-boss com PostgreSQL local, como hoje)
- T1. NotaBig configurada, reconciliação desligada → remove `fiscal.reconciliar-notas-pendentes` **e** registra `fiscal.vigiar-token-da-notabig` com o cron `15 8 * * *`.
- T2. NotaBig configurada, reconciliação ligada → registra as duas.
- T3. Sem NotaBig → remove as duas (a da reconciliação só se estiver desligada, como hoje).
- T4. A função registrada para a vigia chama `VigiarTokenDaNotabig.executar()` uma vez.

### 10.4. `modulos/fiscal/testes/emitir-nota.test.ts` (acrescentar)
- E1. Opções com `ambientesLiberados: [1]`: pedido `ambiente: 1` chega ao emissor falso com `ambiente: 1`.
- E2. Opções com `[1]`: pedido `ambiente: 2` → `AMBIENTE_NAO_LIBERADO`, emissor não chamado.

## 11. Perguntas antes da aprovação

- **P-1 (mensagem do 409 em produção).** O `409 AMBIENTE_NAO_LIBERADO` diz hoje "Esta plataforma só emite em homologação (ambiente 2) por enquanto." Com `[1]`, uma ficha em homologação receberia essa frase, que fica errada. **Recomendação:** a mensagem passar a ser montada a partir da lista: "Esta plataforma não emite no ambiente 2 (homologação) agora. Ambientes liberados: 1 (produção)." O **código** (`AMBIENTE_NAO_LIBERADO`) e o status não mudam; pelas rotas antigas o ERP lê `message`, então é texto de tela. Aceita?
- **P-2 (fichas em homologação).** Alguma loja real tem a ficha (`empresas_fiscal_config.ambiente`) em `2`? Com "só produção", ela passa a receber `409` ao emitir. **Recomendação:** conferir antes do deploy, com uma consulta que só você roda no banco de produção (`SELECT cnpj FROM empresas_fiscal_config WHERE ambiente = 2`), e corrigir a ficha pelo painel se for o caso.
