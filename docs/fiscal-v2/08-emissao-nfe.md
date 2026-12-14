# Fiscal v2 · 08. Emissão de NF-e: organização dos arquivos e portas da NotaBig

| Campo | Valor |
|-------|-------|
| Tipo | Desenho aprovado e registro de pendências. **Nenhum código foi criado** |
| Data | 2026-12-11 |
| Base | [`06-estrutura-consolidada.md`](./06-estrutura-consolidada.md) (árvore vigente). Os arquivos `NOVO` abaixo foram **aprovados pelo usuário** em 2026-12-11 |
| Atualização | **2026-12-12:** o OpenAPI novo da NotaBig mudou partes deste desenho (sem ficha de empresa, sem token da loja, situações e corpo repassados como a NotaBig). O plano vigente da primeira entrega é o [`09`](./09-plano-primeira-entrega-notabig.md); este documento segue válido para E1 a E6, fluxo da E2 e tarefa de pendentes |
| Complementa | [`02-planejamento-nfe-mvp.md`](./02-planejamento-nfe-mvp.md) (etapas M0 a M7) e [`07-pendencias-empresa.md`](./07-pendencias-empresa.md) (cadastro, em standby) |
| Escopo | NF-e primeiro. O núcleo é reaproveitável por NFC-e e NFS-e (decisão E1) |

---

## 1. Decisões registradas

| # | Decisão | Resposta |
|---|---------|----------|
| E1 | Núcleo reaproveitável por NFC-e e NFS-e | **Sim** |
| E2 | Registrar antes, confirmar depois (seção 3) | **Aprovada** junto com os arquivos (`confirmar-nota.ts` e o registro com `enviando`). Mecanismo da tarefa: cron do pg-boss (seção 4) |
| E3 | Certificado na emissão | **A NotaBig decide.** A API só traduz o erro dela e monta a mensagem de aviso. Nenhum bloqueio nosso por certificado |
| E4 | Protocolo | **Exigência de contrato:** a NotaBig sempre devolve (V11, P2). O mapper não inventa protocolo e não há tarefa para compensar a falta. Assunto para a equipe da NotaBig |
| E5 | Decisões 1 a 3 do `02` §5 (ordem das fases, troca de provedor, só empresas que emitem apenas NF-e no piloto) | **Aceitas as recomendações** (ADRs ainda a escrever, ver seção 8) |
| E6 | Base de dados do registro de notas (PE1) | **Opção (a):** a primeira spec do fiscal inclui a base Prisma do `apps/api`. Decidida em 2026-12-12 (ver seção 8, PE1 e PE14) |

---

## 2. Organização dos arquivos

`(06)` já está no `06`. `NOVO` é acréscimo aprovado. ⏳ depende do contrato oficial da NotaBig ou do token da loja.

```
apps/api/src/modulos/fiscal/
├── index.ts                         (06)
├── fiscal.module.ts                 (06)
├── dominio/
│   ├── tipo-documento.ts            (06)
│   ├── nota.ts                      (06) estados e transições; "este estado conta cota?"
│   ├── referencia.ts                (06) até 60 caracteres
│   ├── cota.ts                      (06)
│   ├── erros.ts                     (06) códigos + ErroDoProvedor (desfecho)
│   ├── emitente.ts                  NOVO  CNPJ do emitente (NF-e: emitente.cnpj; NFC-e: cnpj_emitente)
│   ├── duplicidade.ts               NOVO  assinatura da venda (hash sem data, número e série)
│   └── inutilizacao.ts              NOVO  chave de idempotência derivada da faixa (V8); CNPJ vindo da ficha (V13)
├── aplicacao/
│   ├── portas/
│   │   ├── emissor-fiscal.ts        (06) ⏳ NotaBig: emitir, consultar, cancelar, inutilizar, carta
│   │   ├── registro-de-notas.ts     (06) nosso registro (E2)
│   │   ├── direitos-da-licenca.ts   (06)
│   │   ├── relogio.ts               (06)
│   │   ├── configuracao-de-emissao.ts  NOVO  ficha + credencial da loja
│   │   ├── controle-de-consumo.ts   NOVO  cota, franquia e contador
│   │   ├── historico-de-emissoes.ts NOVO  emissao_log + busca por assinatura
│   │   ├── idempotencia-fiscal.ts   NOVO  X-Idempotency-Key
│   │   └── diario.ts                NOVO  log das tarefas (o do backup é de outro módulo)
│   ├── emitir-nota.ts               (06) núcleo
│   ├── consultar-nota.ts            (06) núcleo
│   ├── cancelar-nota.ts             (06) núcleo
│   ├── confirmar-nota.ts            NOVO  o coração da E2: usado por emitir, consultar e conferir
│   ├── consumo-mensal.ts            (06)
│   ├── nfe/inutilizar-faixa.ts      (06)
│   ├── nfe/carta-de-correcao.ts     (06)
│   └── tarefas/conferir-pendentes.ts (06)
├── infra/
│   ├── notabig/                     única pasta que conhece a NotaBig
│   │   ├── cliente-http.ts          (06) ⏳ Bearer, timeout, URL por ambiente, caminho por tipo num mapa só
│   │   ├── mapper-nfe.ts            (06) ⏳ contrato oficial (P1)
│   │   ├── mapper-status.ts         (06)
│   │   ├── mapper-resposta.ts       NOVO  confere a resposta (Zod) e a converte em NotaDoProvedor
│   │   ├── mapper-erros.ts          NOVO  tabela ErroPadrao da NotaBig → ErroDoProvedor (serve também ao cadastro)
│   │   └── emissor-notabig.ts       (06) implementa a porta
│   ├── prisma/
│   │   ├── registro-de-notas-prisma.ts  (06)
│   │   └── empresa-fiscal-prisma.ts (06) também implementa configuracao-de-emissao
│   ├── cifra/cifra-de-tokens.ts     NOVO  decifra o token da loja (AES-256-GCM; compartilhada com o cadastro)
│   ├── legado/
│   │   ├── direitos-da-licenca-legado.ts       (06)
│   │   ├── controle-de-consumo-legado.ts       NOVO  public.consumo_fiscal
│   │   ├── historico-de-emissoes-legado.ts     NOVO  public.emissao_log
│   │   └── idempotencia-fiscal-legado.ts       NOVO  public.idempotencia_fiscal
│   └── agendador/agendar-conferencia.ts        (06)
├── http/
│   ├── nfe.controller.ts            (06) /v2/fiscal/nfe/...
│   └── esquemas.ts                  (06)
└── testes/                          ver seção 6

apps/api/src/modulos/legado-erp/fiscal/
├── fiscal-legado.controller.ts      (06) só traduz
├── traduzir-para-erp.ts             NOVO  formato antigo do ERP (ResultadoNota, 400, 402, 409)
└── testes/contrato/                 (06)
```

**Contagem:** 16 arquivos novos de código (3 domínio, 5 portas, 1 caso de uso, 2 mappers, 1 cifra, 3 adaptadores do legado, 1 tradução do ERP). Uma só porta `emissor-fiscal.ts` com 5 métodos, como o `06` pede.

---

## 3. E2: registrar antes, confirmar depois

**Por que não "só nota nova (HTTP 202) conta na cota":** depois de um timeout, a NotaBig pode ter aceitado a nota e a resposta se perdeu. O reenvio da mesma `ref` volta como 200 ("já existia") e a nota **nunca seria contada**. Quem sabe se já contamos é o **nosso registro** (`cotaContada`), não o código HTTP. O `jaExistia` da resposta serve só de informação.

**Estados da nota** (`dominio/nota.ts`): `enviando`, `processando`, `autorizado`, `erro`, `recusada`, `cancelado`. O registro guarda **só estado e identificadores**, não a nota (como o legado, que evita uma segunda versão da verdade).

**Fluxo de `emitir-nota`:**

1. Lê a ficha e a credencial. Sem ficha, sem id da NotaBig ou sem token: erro claro.
2. Idempotência por `X-Idempotency-Key`; depois, CNPJ do emitente igual ao da ficha.
3. `ref` com registro fora de `enviando` e `recusada`: só consulta e devolve, sem reenviar o corpo. `ref` com registro: **não passa de novo** pelas travas de cota (como o `refJaAceita` de hoje).
4. `ref` nova: cota (só em produção), franquia e duplicidade. Grava `enviando`. A chave única `(licença, tipo, ref)` resolve duas chamadas simultâneas.
5. Chama a NotaBig. Depois `confirmar-nota`, numa transação: atualiza o estado, conta a cota se `cotaContada` for falso, grava o `emissao_log`. A franquia (`aposEmitir`) roda depois do commit.
6. Falha, conforme o `desfecho` do `ErroDoProvedor`:
   - `RECUSADO` (422): estado `recusada`, não conta, devolve os campos que falharam.
   - `INCERTO` (timeout, rede, 5xx): continua `enviando`; devolve 503 "reenvie com a **mesma** referência"; **não** grava a idempotência por chave.
   - `CREDENCIAL_RECUSADA` (401 ou 403): problema nosso; nunca culpa a loja.
7. `conferir-pendentes` consulta `enviando` e `processando` antigos e passa o resultado por `confirmar-nota`.

**Premissas não confirmadas com a NotaBig:** o 422 não deixa a `ref` registrada (P30); a mesma `ref` durante o processamento devolve 200 com `processando` (P31); existe o estado `denegado` (V5, P13).

**Regras que continuam como no legado:** cota só em produção; `processando` e `autorizado` contam, `erro` não conta; cancelamento não devolve cota; todos os testes forçam homologação (V6).

---

## 4. Como a tarefa de pendentes roda (resposta à dúvida "cron ou fila?")

- É **uma tarefa agendada do pg-boss**, registrada pela porta `Agendador` (`plataforma/agendador`), com nome `fiscal.conferir-pendentes` e uma expressão cron (proposta: a cada poucos minutos; o intervalo depende da P18). Não é um worker separado nem o `@Cron` do legado.
- O pg-boss garante que cada disparo roda **uma vez**, mesmo com dois processos da API no ar. Uma execução que falha não é repetida sozinha (`retryLimit: 0`); a próxima execução do cron retoma, porque a **tabela de notas é a fila**: ela varre `enviando` e `processando` antigos.
- Uma **fila por nota** (um job por nota, com atraso e retentativa) exigiria ampliar a porta `Agendador`, que hoje só tem `registrar` e `remover`. Isso mexe em `plataforma/`, fora do módulo, e pede aprovação. **Não é necessário** para o MVP.

---

## 5. Portas de comunicação com a NotaBig

Os trechos abaixo são o desenho esperado nas specs, com comentários para quem está começando.

```ts
// aplicacao/portas/emissor-fiscal.ts
// A ÚNICA porta de saída para a NotaBig na emissão. Os casos de uso só conhecem esta
// interface; quem sabe de HTTP, JSON e tokens é infra/notabig/emissor-notabig.ts.
import type { TipoDocumento } from '../../dominio/tipo-documento'
import type { CredencialDaLoja } from './configuracao-de-emissao'

// O que toda chamada precisa: em qual ambiente (1 = produção, 2 = homologação) e com qual credencial.
type Contexto = { ambiente: 1 | 2; credencial: CredencialDaLoja }

// A nota como a NotaBig a descreve, já traduzida para os nossos nomes e estados.
export type NotaDoProvedor = {
  ref: string
  estado: 'processando' | 'autorizado' | 'erro' | 'cancelado' // normalizado para o nosso domínio
  estadoBruto: string            // o texto original da NotaBig (vai para o log e para o ERP)
  chaveDeAcesso: string | null
  protocolo: string | null       // E4: a NotaBig deve sempre devolver. Nulo só se ela falhar.
  numero: number | null
  serie: number | null
  codigoSefaz: number | null
  mensagemSefaz: string | null
  urlXml: string | null          // URLs absolutas (REQ-15)
  urlPdf: string | null
  jaExistia: boolean             // HTTP 200 (existia) × 202 (nova). Só informativo: a cota olha o NOSSO registro.
}

export interface EmissorFiscal {
  // Idempotente: a mesma ref nunca gera duas notas. "corpo" é o que o ERP mandou (o mapper traduz).
  emitir(p: Contexto & { tipo: TipoDocumento; ref: string; corpo: unknown }): Promise<NotaDoProvedor>
  // Sempre pede os links de XML e PDF (completa=true), como o legado.
  consultar(p: Contexto & { tipo: TipoDocumento; ref: string }): Promise<NotaDoProvedor>
  cancelar(p: Contexto & { tipo: TipoDocumento; ref: string; justificativa: string }): Promise<NotaDoProvedor>
  // Sempre vai com Idempotency-Key (V8) e com o CNPJ da ficha, nunca o do corpo (V13).
  inutilizar(p: Contexto & { tipo: TipoDocumento; faixa: FaixaDeNumeros; chaveDeIdempotencia: string }): Promise<{ protocolo: string | null }>
  // Assíncrona na NotaBig (202): o resultado sai por consultar().
  enviarCartaDeCorrecao(p: Contexto & { ref: string; correcao: string }): Promise<NotaDoProvedor>
}
```

```ts
// dominio/erros.ts (trecho): como o caso de uso distingue "a NotaBig disse não" de "não sei o que houve".
// Esta diferença decide se a nota fica 'enviando' (reenviar é seguro) ou vira 'recusada'.
export type DesfechoDoErro =
  | 'RECUSADO'              // a NotaBig recusou o pedido (422): a nota NÃO existe lá
  | 'INCERTO'               // timeout, rede, 5xx: a nota PODE existir lá
  | 'CREDENCIAL_RECUSADA'   // 401/403: problema NOSSO (token), não da loja
  | 'NAO_ENCONTRADO'        // 404 ao consultar

export class ErroDoProvedor extends Error {
  constructor(
    readonly desfecho: DesfechoDoErro,
    readonly codigoDoProvedor: string | null,                 // o codigo estável da NotaBig (ErroPadrao)
    mensagem: string,                                         // já em PT-BR simples, para mostrar
    readonly detalhes: { campo: string; mensagem: string }[] = [],
  ) { super(mensagem) }
}
```

```ts
// aplicacao/portas/configuracao-de-emissao.ts (trecho): a credencial NÃO pode vazar em log.
export class CredencialDaLoja {
  constructor(private readonly token: string) {}
  revelar(): string { return this.token }   // só emissor-notabig.ts chama isto, ao montar o cabeçalho
  toJSON() { return '[oculto]' }            // se alguém fizer JSON.stringify(credencial), o token não aparece
}
```

---

## 6. Testes

Sem banco e sem rede (exceto onde indicado). Os `(06)` já estão no `06`.

| Teste | Cobre |
|-------|-------|
| `nota.test.ts` (06), `emitir-nota.test.ts` (06) | Estados, transições, fluxo da seção 3 |
| `confirmar-nota.test.ts` | Conta a cota uma única vez; `recusada` e `erro` não contam; duas confirmações seguidas não contam duas vezes |
| `consultar-nota.test.ts`, `cancelar-nota.test.ts` | Consulta atualiza o estado pelo `confirmar-nota`; cancelamento conta em `canceladas` |
| `inutilizar-faixa.test.ts`, `carta-de-correcao.test.ts` | Chave sempre enviada; CNPJ da ficha; carta assíncrona |
| `conferir-pendentes.test.ts` | `enviando` antigo é resolvido; não conta cota duas vezes |
| `referencia.test.ts`, `duplicidade.test.ts` | Regras puras |
| `mapper-nfe.test.ts`, `mapper-status.test.ts`, `mapper-erros.test.ts` | Tradução (reaproveita casos de `focus-payload.mapper.test.ts` quando compatíveis) |
| `emissor-notabig.test.ts` | Contra servidor HTTP falso: 202, 200, 422, 401, timeout |
| `em-memoria/emissor-em-memoria.ts` (NOVO) | Versão falsa da NotaBig para os testes do núcleo |
| `testes/contrato/` (06) | Respostas gravadas do legado, que a ponte `legado-erp` precisa reproduzir |

---

## 7. Dependências

| Item | Depende de | Pode começar já? |
|------|-----------|:---------------:|
| M1 (gravar contrato do legado), M2 (núcleo com portas em memória) | Nada da NotaBig | **Sim** |
| `mapper-nfe.ts`, `emissor-notabig.ts` | Contrato oficial (P1), protocolo (P2), token da loja (R3 e R6 do cadastro) | Não |
| Integração com banco real (ficha e token) | Cadastro de empresa fora do standby ([`07`](./07-pendencias-empresa.md)) | Não |
| M6 e M7 (homologação e piloto) | Empresa cadastrada na NotaBig, com certificado e token | Não |

---

## 8. Pendências de emissão

| # | Pendência | Quem | Situação |
|---|-----------|------|----------|
| PE1 | O `06` põe o registro em `infra/prisma/`, mas o `apps/api` **não tem Prisma ainda** (sem `prisma/` e sem dependência). A SPEC-09 do backup, que cria a base, está em Backlog. **Opções:** (a) a primeira spec do fiscal inclui a base Prisma (recomendado, segue o `06`); (b) o registro nasce em SQL no `public` por `infra/legado/`, como o backup fez. **Decisão do usuário em 2026-12-12: opção (a).** O `06` fica como está, sem divergência | Usuário | **DECIDIDA (a)** |
| PE14 | Consequências da opção (a): (1) a spec que cria a base Prisma no `apps/api` adiciona dependência nova, que exige aprovação, versão fixa publicada há pelo menos 2 semanas e instalação com npm 11; (2) coordenar com a SPEC-09 do backup (Backlog), que também cria a base: quem entrar primeiro cria, o outro reaproveita, sem duas bases; (3) o módulo fiscal usa o schema próprio `fiscal` (um schema por módulo); (4) as tabelas que já existem no `public` do legado (`consumo_fiscal`, `emissao_log`, `idempotencia_fiscal`) continuam acessadas por `infra/legado/`, não migram agora; (5) atualizar o `CLAUDE.md` e o `.agent/docs` quando a base existir | Agente, com aprovação do usuário | A ESPECIFICAR |
| PE2 | Cadastro de empresa em standby bloqueia a integração real (ficha e token) | NotaBig | ABERTA |
| PE3 | Contrato oficial da NotaBig bloqueia `mapper-nfe.ts` (P1) | NotaBig | ABERTA |
| PE4 | Protocolo sempre devolvido na emissão e na consulta (E4, V11, P2) | NotaBig | ABERTA |
| PE5 | O 422 deixa a `ref` livre para reenvio? (P30) | NotaBig | ABERTA |
| PE6 | A mesma `ref` durante o processamento devolve 200 com `processando`? (P31) | NotaBig | ABERTA |
| PE7 | Estado `denegado` (V5, P13) | NotaBig | ABERTA |
| PE8 | Prazos da tarefa de pendentes: intervalo do cron e limites para `enviando` e `processando` (P18) | NotaBig e usuário | ABERTA |
| PE9 | Escrever os ADRs de troca de provedor (V2) e de exceção de fase (V1), decididos na E5 | Agente, com aprovação | A ESCREVER |
| PE10 | Censo de lojas por tipo de documento (`scripts/censo-fiscal.ts`) para confirmar "só empresas que emitem apenas NF-e". Exige confirmação para rodar | Usuário | ABERTA |
| PE11 | Time do ERP (P4 do `02`): o que o ERP faz com `processando`, carta assíncrona e 202 × 200; formato de erro | Time do ERP | ABERTA |
| PE12 | O campo `status_focus` do contrato do ERP: o que vai nele com a NotaBig (o estado bruto)? Definir em `traduzir-para-erp.ts` | Time do ERP | ABERTA |
| PE13 | As regras de franquia e excedente (`controle-de-consumo`) só ganham porta aqui; a regra em si segue para a spec de consumo (N6, X1, X2) | Agente | A ESPECIFICAR |

**Pré-requisitos para escrever as specs de M1 e M2:** PE1 respondida (feito: opção a). A primeira spec do fiscal inclui a base Prisma (PE14). As demais não bloqueiam M1 e M2.

**Próximo passo combinado (2026-12-12):** o usuário vai enviar o OpenAPI atualizado da NotaBig e orientar o planejamento final. Até lá, nenhuma spec é escrita; este registro e o `07` ficam como base. Quando o arquivo chegar, reconferir V1 a V30 e P1 a P31 contra ele antes de fechar as specs.
