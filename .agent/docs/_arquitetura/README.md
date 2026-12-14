# Arquitetura-alvo — resumo do Plano de Refatoração

> **Fonte:** documento "Plano de Refatoração da plataformaADM" (25/11/2026), aprovado pelo time, e o "Code Review da plataformaADM" (24/11/2026, commit `981fa71`). Este arquivo é o **resumo fiel** do plano dentro do Harness. Ele é **mantido pelo time**: o agente só propõe mudanças (com ADR, skill `spec` §2.3). Se este resumo e o plano divergirem, pare e pergunte.
>
> O estado atual (em que fase estamos) fica em [`SUMMARY.md`](./SUMMARY.md). As decisões estão em [`adr/`](./adr/).

---

## 1. As três decisões

| Decisão | Escolha | ADR |
|---------|---------|-----|
| Estratégia de migração | Substituição gradual (**Strangler Fig**) com adaptador para o contrato antigo do ERP | [ADR-001](./adr/ADR-001-STRANGLER-FIG.md) |
| Arquitetura | **Monólito modular**, com módulos prontos para virar serviços separados se um dia for preciso | [ADR-002](./adr/ADR-002-MONOLITO-MODULAR.md) |
| Stack | NestJS 11 + Prisma 7 + PostgreSQL, com **pg-boss** para eventos e tarefas, **Zod + OpenAPI** para o contrato | [ADR-003](./adr/ADR-003-STACK.md) |

## 2. Por que refatorar (os três problemas estruturais)

1. **Os assuntos se misturam pelo banco.** O fiscal lê a tabela de licença direto em 8 lugares, inclusive o `stripeSubscriptionId` para cobrar o cliente. Uma única tarefa agendada (`features/cron`) mexe em licença, cobrança, fiscal, backup e e-mail.
2. **Não há rede de segurança.** Sem CI, sem migrações (`prisma db push` em produção; 1 de 29 tabelas com migração) e sem testes nos pontos críticos. Exemplo real: a confirmação de troca de e-mail do ERP nunca funcionou (achado B1).
3. **O contrato com o ERP não é versionado.** As mesmas rotas existem em `/erp/*` e `/licenca/*`, e o ERP não informa sua versão.

A reorganização de pastas do branch `claude/wonderful-gates-97el7n` manteve as 146 rotas idênticas, mas não tinha como desfazer o acoplamento sem mudar comportamento. Ela **não** é a arquitetura-alvo.

## 3. Como a migração anda (Strangler Fig)

O sistema novo (`apps/api`) nasce **ao lado** do atual (`apps/server`). Um **nginx** na frente dos dois decide, rota por rota, quem responde (`infra/nginx/rotas.conf`).

### 3.1. Pré-requisitos (fase 0)

1. **O ERP informa sua versão:** cabeçalho `X-ERP-Versao` em toda chamada; a API registra quem chama cada rota.
2. **Testes de contrato do sistema atual:** requisições e respostas reais de cada rota `/erp/*` gravadas e transformadas em testes.
   > **Nota ([ADR-004](./adr/ADR-004-CONTRATOS-DO-PORTAO-A-POR-MODULO.md), aceita em 2026-12-01):** gravadas módulo a módulo, antes da virada de cada um.
3. **Versão mínima no ERP:** a API ganha um jeito de dizer "atualize para continuar".
4. **O banco do legado ganha migrações:** migração de base do schema atual + `prisma migrate deploy` no lugar do `db push` (risco R7).

### 3.2. O ciclo de cada módulo

1. Construir o módulo no sistema novo, com o contrato `/v2` e o adaptador para as rotas antigas (`legado-erp`).
2. Rodar os testes de contrato contra ele até ficarem todos verdes.
3. Virar as rotas daquele módulo no nginx, do legado para o sistema novo.
4. Observar por **pelo menos uma semana**: erros, tempo de resposta e chamadas por versão do ERP.
5. Se algo der errado, devolver as rotas ao legado no nginx (minutos, sem deploy).
6. Com tudo estável, apagar o código daquele assunto no legado.

Procedimento detalhado: skill `strangler`. Regras: `@/rules/strangler-migration.md`.

### 3.3. A ordem (do menor risco para o maior)

| Fase | Módulo(s) | Por quê |
|------|-----------|---------|
| 0 · Fundação | `plataforma` | Esqueleto, CI, `X-ERP-Versao`, testes de contrato, migrações no legado |
| **Portão A** | — | Versão do ERP, testes de contrato e banco com migrações |
| 1 · Backup | `backup` | Isolado e sem dinheiro: o **módulo modelo** para o time |
| 2 · Comunicação | `comunicacao` | Só reage a eventos: e-mails e push saem dos serviços |
| 3 · Fiscal | `fiscal` | Reaproveita mappers e testes; fila com retentativa (SEFAZ) |
| 4 · Identidade + Catálogo | `identidade`, `catalogo` | Clientes, usuários, planos e módulos: a base dos demais |
| 5 · Licença | `licenca` | O coração: conexão do ERP, direitos, chave de 128 bits |
| 6 · Cobrança + Parceiros | `cobranca`, `parceiros` | Dinheiro por último, com todo o resto estável e testado |
| **Portão B** | — | Nenhuma loja chamando as rotas antigas |
| 7 · Desligar o legado | — | Apagar `apps/server`, `packages/database` e o adaptador |

### 3.4. Como os dados acompanham

Os dois sistemas usam o **mesmo PostgreSQL**. O legado continua no schema `public`; o sistema novo cria **um schema por módulo** (`backup`, `fiscal`, `licenca`...). Um módulo novo que ainda depende de dados de um módulo não migrado lê as tabelas antigas **por um adaptador** em `infra/`. Quando o dono daquelas tabelas migra, troca-se só esse arquivo de infraestrutura; a regra de negócio não muda.

## 4. O sistema novo por dentro

### 4.1. Esqueleto do repositório (depois)

```
plataformaADM/
├── apps/
│   ├── api/                    sistema novo (monólito modular)
│   │   ├── prisma/             schema e migrações só dos schemas novos
│   │   └── src/
│   │       ├── plataforma/     config, banco, eventos, http, segurança, agendador
│   │       └── modulos/        identidade, catalogo, licenca, cobranca, parceiros,
│   │                           fiscal, backup, comunicacao, auditoria, legado-erp
│   ├── server/                 legado, congelado até ser desligado
│   └── web/                    painel: (painel), (publico), um repasse genérico /api
├── packages/
│   └── contratos/              tipos do /v2 gerados do OpenAPI, usados pelo painel
├── infra/
│   ├── nginx/rotas.conf        quem responde cada rota durante a migração
│   └── pm2.config.js
├── .github/workflows/          CI: tipos, fronteiras, testes, build
└── docs/decisoes/              registro das decisões de arquitetura
```

`apps/server` e `packages/database` somem no fim da migração (fase 7).

### 4.2. Módulos, donos e eventos

| Camada | Módulo | Tabelas que são dele | Publica (eventos) |
|--------|--------|----------------------|-------------------|
| Base | `identidade` | usuario, cliente, cliente_pf, cliente_pj, endereco | `ClienteCadastrado`, `ClienteAlterado`, `ClienteDesativado` |
| Base | `catalogo` | plano, modulo, plano_modulo | `PlanoAlterado` |
| Núcleo | `licenca` | licenca, licenca_historico, licenca_sessao, licenca_hwid_revogado, licenca_modulo_extra | `LicencaCriada`, `LicencaRenovada`, `LicencaStatusAlterado`, `LicencaVencendo`, `ServidorTrocado` |
| Negócio | `cobranca` | pagamento, transacao_historico, cobranca_renovacao, assinatura (nova) | `PagamentoConfirmado`, `PagamentoFalhou`, `AssinaturaCancelada` |
| Negócio | `parceiros` | parceiro, comissao_parceiro | `ComissaoApurada` |
| Negócio | `fiscal` | empresa_fiscal_config, municipio_nfse, consumo_fiscal, emissao_log, fatura_excedente_fiscal, aviso_fiscal, idempotencia_fiscal | `ExcedenteFechado`, `FranquiaAtingida` |
| Negócio | `backup` | backup | `BackupAtrasado`, `RetencaoProxima` |
| Reação | `comunicacao` | email_log, inscricao_push | (só escuta) |
| Reação | `auditoria` | log | (só escuta) |
| Fora | `legado-erp` | nenhuma | nenhum: traduz as rotas antigas do ERP |

O `legado-erp` fica fora do desenho: ele lê o `index.ts` de qualquer módulo, e **nenhum módulo depende dele**.

### 4.3. As duas regras de fronteira

1. **Um módulo só chama módulos de camada acima dele, e só pelo `index.ts` deles.** Para avisar quem está abaixo, publica um evento. A licença nunca chama a cobrança: ela reage a `PagamentoConfirmado`. O **dependency-cruiser** roda no CI e quebra o build se alguém importar o que não deve.
2. **Nenhuma consulta atravessa schemas.** O fiscal pergunta `licenca.obterDireitos(licencaId)` (status, módulos liberados e cotas), em vez de ler a tabela da licença.

### 4.4. Eventos: dois tipos de ouvinte

Exemplo: `PagamentoConfirmado` (hoje são cinco gravações soltas — achado B2).

- **Síncronos** (`licenca`, `parceiros`): rodam **dentro da transação** do pagamento. Se um falhar, nada é gravado.
- **Assíncronos** (`comunicacao`, `auditoria`): recebem o evento pela **outbox** (pg-boss) só **depois do commit**. Nenhum e-mail sai sobre um pagamento que não foi salvo.

Mesmo síncrona, a licença continua sem conhecer a cobrança: ela só reage ao evento.

### 4.5. Por dentro de um módulo (as quatro camadas)

```
modulos/licenca/
├── index.ts           API pública: a única coisa que outros módulos importam
├── dominio/           regras puras: status, carência, chave de ativação, limite de sessões
├── aplicacao/         casos de uso, um arquivo por ação: conectar-erp, renovar-licenca...
│   └── portas/        interfaces que a infraestrutura implementa
├── infra/             Prisma, assinatura RS256, ouvintes de eventos
├── http/              controllers do /v2 (painel e ERP)
└── testes/
```

Um caso de uso não sabe se a licença vem do Prisma ou de um teste:

```ts
// aplicacao/conectar-erp.ts
export class ConectarErp {
  constructor(
    private readonly licencas: LicencaRepositorio,   // porta: quem busca e salva licenças
    private readonly tokens: AssinadorDeToken,       // porta: quem assina o token RS256
  ) {}

  async executar(entrada: { chave: string; hwid: string }) {
    // Busca a licença pela chave de ativação.
    const licenca = await this.licencas.porChave(entrada.chave)
    // A regra mora no domínio: vencida, revogada ou sem vaga lança um erro com código.
    licenca.abrirSessao(entrada.hwid, new Date())
    // Grava a sessão e devolve o token que o ERP vai usar nas próximas chamadas.
    await this.licencas.salvar(licenca)
    return this.tokens.assinar(licenca.direitos())
  }
}
```

No teste, `LicencaRepositorio` é trocado por uma versão em memória e a regra inteira é verificada sem banco.

### 4.6. O contrato com o ERP

Rotas novas em `/v2/*`, descritas por schemas Zod. Dos schemas sai o OpenAPI; do OpenAPI sai o cliente Python do ERP (e os tipos de `packages/contratos` para o painel). As rotas antigas (`/erp/*` e `/licenca/*`) continuam respondendo **igual**, pelo módulo `legado-erp`, até nenhuma loja chamá-las.

### 4.7. Onde cada coisa de hoje vai parar

| Hoje | No sistema novo |
|------|-----------------|
| `features/dispositivos` + `features/erp` (login, conexão, perfil) | `modulos/licenca` e `modulos/identidade` |
| `features/financeiro` + `features/renovacao` | `modulos/cobranca` |
| `features/erp/erp-backup` + `features/backup` | `modulos/backup` |
| `features/cron` (uma tarefa para cinco assuntos) | cada módulo agenda as próprias tarefas |
| `core/email` + envios espalhados nos serviços | `modulos/comunicacao`, que reage a eventos |
| `core/guards` | `plataforma/seguranca` |
| Rotas duplicadas `/licenca/*` e `/erp/*` | `/v2/*` + `modulos/legado-erp` |
| `stripeSubscriptionId` dentro da licença | tabela `assinatura` em `modulos/cobranca` |

## 5. Stack do sistema novo

| Peça | Hoje | Sistema novo |
|------|------|--------------|
| API | NestJS 11, rodando com `ts-node` sem checar tipos | NestJS 11, compilado e rodando o `dist/` |
| TypeScript | `strict: false` | `strict: true` desde o primeiro arquivo |
| Banco | Prisma 7 com `db push` | Prisma 7 com `prisma migrate` e um schema por módulo |
| Validação | Zod com `try/catch` copiado em cada serviço | Zod + nestjs-zod num pipe único, gerando o OpenAPI |
| Eventos e tarefas | `@Cron` solto, sem eventos | pg-boss: fila, outbox e agendamento dentro do PostgreSQL |
| Logs | `console` e `Logger` misturados | pino, em JSON |
| Testes | node:test, só unidade | Vitest, unidade e integração com PostgreSQL real |
| Fronteiras | nenhuma regra | dependency-cruiser no CI |
| Deploy | `git pull` + `npm install` na VPS | CI verde + `npm ci` + `prisma migrate deploy` |

Versões fixadas, **sem `"*"`**, e só versões publicadas há pelo menos duas semanas.

## 6. Melhorias que a base nova garante

### 6.1. Segurança (códigos do code review)

| Hoje | No sistema novo |
|------|-----------------|
| S1: chave de ativação com 8 caracteres hexadecimais, que sozinha gera token completo | Chave de 128 bits gerada num lugar só; conexão exige HWID; limite de tentativas próprio |
| S2: licença revogada continua valendo por até 7 dias | O guard da licença consulta `obterDireitos` (com cache curto) e recusa o que não estiver ativo |
| S3: chave privada RSA pode ir para o log | Chaves RSA obrigatórias no boot; sem elas, a API não sobe |
| S4: página `/debug` pública e exclusão definitiva de clientes | Nenhuma rota de laboratório em produção; exclusão vira desativação com auditoria |
| S5 e S6: cookie sem `secure`, login sem limite de tentativas | Cookie `secure` em produção; 5 tentativas por minuto nos logins |
| S7: 19 vulnerabilidades e versões `"*"` | Versões fixadas, `npm audit` no CI, Next.js na versão corrigida |
| S8: chave de ativação na URL | Credenciais só no corpo da requisição ou em cabeçalho |
| S10: tokens de e-mail em texto puro e reaproveitados | Um token por finalidade, salvo como hash |

### 6.2. Bugs que deixam de ser possíveis

- **B1** (confirmação de e-mail sempre recusada): a segurança de cada rota é declarada nela e coberta por teste de contrato.
- **B2** (pagamento manual pela metade): pagamento, renovação e comissão gravam numa transação; o e-mail sai depois, por evento.
- **B3** (repasse do painel quebrando com resposta não JSON): um repasse genérico único, com tratamento de erro.

### 6.3. Padronização

- Sucesso sempre em `{ data }`; erro sempre em `{ erro: { codigo, mensagem, detalhes } }`.
- Um pipe Zod no lugar dos 22 blocos `try/catch` copiados.
- Configuração validada no boot: as 47 leituras soltas de `process.env` viram um objeto de configuração tipado.
- Nomes em português, por ação (`conectar-erp.ts`, `renovar-licenca.ts`).
- Painel em módulos: o modal de cliente de 1.802 linhas vira componentes por aba; tipos vêm do contrato `/v2`.

### 6.4. Operação

- CI em todo push: tipos, regras de fronteira, testes e build. Nada vai para a VPS com o CI vermelho.
- `prisma migrate deploy` no lugar do `db push`.
- pg-boss garante que cada tarefa agendada roda uma vez, mesmo com dois processos.
- Logs em JSON com identificador da requisição, licença e versão do ERP.
- Contagem de chamadas por rota e por versão do ERP, para decidir quando desligar o legado.

## 7. Riscos, contingência e pausa

| Risco | Como percebemos | Como prevenimos | Como voltamos atrás |
|-------|-----------------|-----------------|---------------------|
| R1. Adaptador responde diferente do legado e o ERP antigo quebra | Testes de contrato vermelhos; mais erros em `/erp/*` por versão do ERP | Respostas reais gravadas viram testes; nenhuma rota vira sem eles verdes | Devolver a rota ao legado no nginx |
| R2. Migração para no meio | Fase sem avanço além do previsto | Fases pequenas, cada uma em produção; legado congelado | O que migrou fica; o plano retoma da fase em que parou |
| R3. Fronteiras entre módulos se apagam com atalhos | dependency-cruiser acusa import proibido; consulta atravessando schemas | Regras de fronteira no CI; revisão de código obrigatória | Reverter o commit |
| R4. Lojas não atualizam o ERP | Chamadas às rotas antigas não caem | `X-ERP-Versao` desde a fase 0; versão mínima; contato com as lojas | Manter só o adaptador no ar |
| R5. Cobrança em dobro ou pagamento sem renovação | Webhook processado duas vezes; relatório diário | Cobrança por último; idempotência por ID do gateway; mesma transação | Devolver webhooks ao legado; estornar pelo gateway |
| R6. Nota fiscal perdida ou duplicada | Nota "processando" sem desfecho; referência repetida na Focus | Reaproveitar a idempotência fiscal; fila com retentativa | Devolver rotas fiscais ao legado; consultar/cancelar na Focus |
| R7. Banco compartilhado alterado por engano (`db push` do legado) | Migração do sistema novo falha; tabela ou coluna sumida | Sistema novo só em schemas próprios; migrações no legado na fase 0; backup antes de cada deploy | Restaurar o backup; reaplicar migrações |
| R8. A VPS não aguenta dois sistemas | Memória, CPU e tempo de resposta | Medir o legado antes da fase 1; sistema novo começa com pouco tráfego | Aumentar a VPS ou devolver rotas |

**A migração pausa** (nenhuma rota nova vira) se acontecer: dois rollbacks no nginx na mesma fase; um incidente envolvendo dinheiro ou nota fiscal, até a causa estar entendida e coberta por teste; o CI vermelho no `main` por mais de um dia.

## 8. Definição de pronto de um módulo

Um módulo só conta como migrado quando:

- [ ] Tabelas no schema próprio do módulo, com migração versionada
- [ ] Rotas `/v2` documentadas no OpenAPI
- [ ] Testes de contrato das rotas antigas verdes contra o adaptador
- [ ] Casos de uso com teste; domínio testado sem banco
- [ ] Nenhuma violação de fronteira no CI
- [ ] Rotas viradas no nginx e uma semana sem aumento de erros
- [ ] Logs com licença, versão do ERP e identificador da requisição
- [ ] Código daquele assunto apagado do legado
- [ ] Documentação do módulo atualizada (`@/docs/{módulo}/`)

## 9. Indicadores

| Indicador | Como medimos | Meta |
|-----------|--------------|------|
| Rotas atendidas pelo sistema novo | Rotas apontadas para `apps/api` no `rotas.conf`, sobre o total | 100% ao fim da fase 6 |
| Chamadas às rotas antigas | Logs por rota e por `X-ERP-Versao` | Zero antes da fase 7 |
| Erros em produção | 5xx por rota, uma semana antes e depois de virar | Igual ou menor que o legado |
| Tempo de resposta | p95 por rota, antes e depois de virar | Igual ou menor que o legado |
| Rotas devolvidas ao legado | Rollbacks registrados por fase | Cada um com causa escrita e teste novo |
| Testes de contrato | Rotas `/erp/*` gravadas, sobre o total | 100% antes de a rota virar |
| Regra de negócio testada | Casos de uso com teste da camada de aplicação | Todo caso de uso novo nasce com teste |
| Violações de fronteira | dependency-cruiser no `main` | Zero |
| Consistência financeira | Pagamentos sem renovação e renovações sem pagamento | Zero divergências |
| Notas fiscais sem desfecho | Notas em "processando" ao fim do dia | Zero |
| Deploys com verificação | Deploys com CI verde, sobre o total | 100% |

## 10. Próximos passos do plano

1. Aprovar o plano com o time
2. Colocar o cabeçalho `X-ERP-Versao` no ERP desktop e registrar as chamadas na API atual
3. Gravar os testes de contrato das rotas `/erp/*` do sistema atual
4. Trocar o `prisma db push` do legado por migrações, começando por uma migração de base do schema atual
5. Registrar as decisões em `docs/decisoes/` (no Harness, estão em [`adr/`](./adr/))
6. Montar o esqueleto de `apps/api`: plataforma, CI e regras de fronteira
7. Migrar o primeiro módulo: backup
