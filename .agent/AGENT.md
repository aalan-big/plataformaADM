# AGENT.md — plataformaADM

Ponto de entrada do agente. Leia este arquivo inteiro antes de qualquer tarefa. Ele indexa o resto do Harness: abra os outros arquivos **só quando a tarefa pedir**.

> Caminhos com `@/` são relativos a `.agent/`. Caminhos sem prefixo são relativos à raiz do repositório.
>
> ⚠️ **Cuidado com dois significados de `@/`:** nos documentos do Harness, `@/rules/...` é a pasta `.agent/rules/`. Já dentro de **código do painel** (`import { Sidebar } from '@/components/layout'`), `@/` é o **alias do TypeScript** para `apps/web/src/`. Quando o texto estiver num bloco de código de import, é o alias do TypeScript.
>
> O `CLAUDE.md` da raiz é a fonte dos **comandos de desenvolvimento, portas, variáveis de ambiente e deploy**. O `AGENTS.md` da raiz avisa que o Next.js deste projeto é diferente do que você conhece: leia o guia em `node_modules/next/dist/docs/` antes de mexer no painel. Este Harness diz **como trabalhar** (processo, arquitetura, specs, revisão); os dois arquivos da raiz dizem **como o projeto roda**. Eles não se repetem.

---

## 1. O projeto em 30 segundos

**plataformaADM** é o sistema web que sustenta o **ERP desktop StartBIG** instalado nas lojas. Ele cuida de cinco frentes: **licenças** (ativação, conexão, limite de computadores, troca de servidor), **cobrança** (Stripe, Asaas/PIX, renovação, comissão de parceiros), **fiscal** (NF-e, NFC-e e NFS-e pela Focus NFe, com franquia mensal), **backup** (o ERP envia banco e imagens para o Cloudflare R2) e o **painel administrativo**.

Quem chama a API:

- o **painel** (`apps/web`), usado pelo admin, que repassa as chamadas para a API com o token do cookie;
- o **ERP desktop** das lojas (Python), que chama a API **direto**. Ele está instalado em produção e **não atualiza junto com este repositório**: mudar uma resposta que o ERP lê quebra lojas sem aviso.

### O projeto está no meio de uma refatoração

A base atual teve nota **5,2 de 10** no code review de 24/11/2026. O time aprovou o **Plano de Refatoração** (25/11/2026), resumido em [`@/docs/_arquitetura/README.md`](./docs/_arquitetura/README.md). Em uma frase: **um sistema novo (`apps/api`, monólito modular) nasce ao lado do atual (`apps/server`, o legado) e assume as rotas módulo por módulo, com um nginx decidindo quem responde cada rota (padrão Strangler Fig).**

| Peça | Hoje (legado) | Sistema novo (alvo) |
|------|---------------|---------------------|
| API | `apps/server` — NestJS 11, `ts-node --transpile-only`, `strict: false` | `apps/api` — NestJS 11 compilado, `strict: true`, monólito modular |
| Banco | Prisma 7 + PostgreSQL, schema `public`, `prisma db push` | Prisma 7 + PostgreSQL, **um schema por módulo**, `prisma migrate` |
| Validação e contrato | Zod com `try/catch` copiado; rotas `/erp/*` e `/licenca/*` duplicadas | Zod + nestjs-zod num pipe único → OpenAPI; rotas `/v2/*`; rotas antigas pelo módulo `legado-erp` |
| Eventos e tarefas | `@Cron` solto, sem eventos | pg-boss: fila, outbox e agendamento no próprio PostgreSQL |
| Logs | `console` e `Logger` misturados | pino em JSON |
| Testes | `node:test` (217 testes, quase todos do fiscal) | Vitest: unidade e integração com PostgreSQL real |
| Fronteiras | nenhuma regra | dependency-cruiser no CI |
| Painel | `apps/web` — Next.js 16, 89 rotas `/api` de repasse | `apps/web` — `(painel)`, `(publico)`, um repasse genérico, tipos de `packages/contratos` |
| Deploy | `git pull` + `npm install` na VPS (PM2) | CI verde + `npm ci` + `prisma migrate deploy` |

**Situação atual:** fase **0 (Fundação)** em andamento: `apps/api` existe com a plataforma (PLAT-01 a 07), o legado tem registro de chamadas, versão mínima e migrações (PLAT-08 a 10), e a infra da VPS está pronta no repositório (`infra/`, PLAT-11). Nenhuma rota do legado foi virada ainda. Confira a fase real em [`@/docs/_arquitetura/SUMMARY.md`](./docs/_arquitetura/SUMMARY.md) antes de assumir qualquer coisa.

### Módulos

O sistema novo é dividido em módulos com dono único de cada tabela. O Harness acompanha cada um em `@/docs/{módulo}/` e `@/specs/{módulo}/` (specs criadas na primeira tarefa que tocar o módulo; modelos em `@/docs/_modelo/` e `@/specs/_modelo/`).

| Camada | Módulo | Tabelas que são dele | Hoje no legado (`apps/server/src/`) | Fase |
|--------|--------|----------------------|--------------------------------------|------|
| Base | `identidade` | usuario, cliente, cliente_pf, cliente_pj, endereco | `features/auth`, `usuario`, `cliente`, `endereco`, parte de `features/erp` (login, perfil) | 4 |
| Base | `catalogo` | plano, modulo, plano_modulo | `features/plano`, `features/modulo` | 4 |
| Núcleo | `licenca` | licenca, licenca_historico, licenca_sessao, licenca_hwid_revogado, licenca_modulo_extra | `features/dispositivos`, `features/erp` (conectar, validar, heartbeat), `core/guards/erp-licenca.guard.ts` | 5 |
| Negócio | `fiscal` | empresa_fiscal_config, municipio_nfse, consumo_fiscal, emissao_log, fatura_excedente_fiscal, aviso_fiscal, idempotencia_fiscal | `features/fiscal`, `common/focus-nfe`, `common/cripto` | 3 |
| Negócio | `backup` | backup | `features/backup`, `features/erp/erp-backup.*`, `common/storage` | 1 |
| Negócio | `cobranca` | pagamento, transacao_historico, cobranca_renovacao, assinatura (nova) | `features/financeiro`, `features/renovacao`, `features/erp/erp-cobranca.*`, `common/stripe`, `common/asaas` | 6 |
| Negócio | `parceiros` | parceiro, comissao_parceiro | `features/parceiro` | 6 |
| Reação | `comunicacao` | email_log, inscricao_push | `core/email`, `features/email`, `common/notificacao` | 2 |
| Reação | `auditoria` | log | gravações soltas de `Log` | — |
| Fora | `legado-erp` | nenhuma | traduz `/erp/*` e `/licenca/*` antigas | junto de cada módulo |
| Infra | `plataforma` | nenhuma | `core/config`, `core/guards`, `core/filters`, `main.ts` | 0 |
| Painel | `painel` | nenhuma | `apps/web` | contínua |

> A tabela é um **mapa de navegação**, não um registro de status. O estado real de cada módulo fica no `SUMMARY.md` dele (`@/docs/{módulo}/`), quando existir. `features/cron` não tem destino único: cada módulo passa a agendar as próprias tarefas.

---

## 2. Índice de `.agent/`

| Pasta / arquivo | Responsabilidade | Quando abrir |
|-----------------|------------------|--------------|
| `@/AGENT.md` | Este índice: regras globais, comandos e arquitetura resumida | Sempre (já carregado) |
| `@/rules/` | Regras **obrigatórias** de arquitetura, de contrato, da migração gradual e de processo | Antes de criar ou mover arquivos; ao fim de toda sessão |
| `@/skills/` | Procedimentos passo a passo (TDD, review, migração de banco, migração de módulo, docs, design, specs, verificação ponta a ponta, handbook) | Quando a tarefa bate com a coluna "Quando usar" da seção 4 |
| `@/docs/_arquitetura/` | O Plano de Refatoração resumido, as ADRs e a fase atual | Toda tarefa que cria arquivo em `apps/api` ou mexe na ordem da migração |
| `@/docs/{módulo}/` | Conhecimento consolidado do módulo: visão geral, resumo, histórico e aprendizados | **Primeiro passo** de toda tarefa |
| `@/specs/{módulo}/` | O que implementar: specs numeradas, índice e ordem de dependência | Depois dos docs, para achar a spec certa |
| `@/specs/active/` | A spec em andamento (no máximo uma) | Ao começar e ao retomar trabalho |
| `@/evals/` | Cenários para avaliar se o agente segue este Harness | Só quando pedido ou ao alterar o Harness |

Cada pasta tem um `README.md` com o contrato dela.

---

## 3. Fluxo obrigatório de trabalho

Toda tarefa segue uma de duas trilhas. Escolha no início e diga ao usuário qual é e por quê, em uma linha. Na dúvida entre as duas, pergunte.

| Trilha | Quando | Fluxo |
|--------|--------|-------|
| **Completa** | Implementar uma spec; criar rota, tela, tabela, migração, evento ou dependência; migrar um módulo do legado (skill `strangler`); mudar contrato com o ERP ou com o painel, autenticação, licença, regra fiscal ou de cobrança | §3.1 (skill `doc`) |
| **Leve** | Correção pontual (bug ou segurança no legado, ajuste no painel), texto, refatoração pequena dentro de um módulo, pergunta ou investigação, ajuste de docs ou do Harness | §3.2 |

O custo do processo acompanha o tamanho da tarefa. Em qualquer trilha, rode só o que a mudança pede e uma rodada completa de verificação no fim (§7, "Verificação").

### 3.1. Trilha completa

Segue a skill **`doc`** (`@/skills/doc/SKILL.md`). Resumo:

1. **Identificar o módulo** da intenção (`licenca`, `fiscal`, `backup`...). Na dúvida, perguntar.
2. **Ler `@/docs/{módulo}/`**: `SUMMARY.md`, `CHANGELOG.md` (entradas recentes), o índice `learn/README.md` (e o de `@/docs/_shared/learn/`) e **todo** aprendizado que a tarefa toca. Do `README.md` do módulo, só as seções que a tarefa toca. Se a tarefa toca `apps/api`, ler também `@/docs/_arquitetura/SUMMARY.md` (fase atual).
3. **Ir para `@/specs/{módulo}/README.md`** e escolher a spec pela ordem de dependência. Se houver algo em `@/specs/active/`, retomar essa spec. Sem spec para a tarefa: planejar e escrever com a skill `spec`.
4. **Ativar a spec** (mover para `@/specs/active/`), implementar com as skills necessárias e cumprir os critérios de aceite.
5. **Concluir**: rodar a verificação completa uma vez, revisar (skill `code-review`), verificar no app quando um critério de aceite pedir e ao fim da série (skill `verify`), mover a spec para `@/specs/{módulo}/completed/`, atualizar `CHANGELOG.md` (e `SUMMARY.md` na spec avulsa ou no fim da série) e registrar aprendizados (regra `session-learnings`).

### 3.2. Trilha leve

1. **Contexto mínimo:** `SUMMARY.md` do módulo (se existir), os índices de `learn/` (módulo e `_shared`) e só os aprendizados que a tarefa toca. Spec e `README.md` do módulo só na seção que a tarefa pede. Não leia skills que a tarefa não usa.
2. **Sem ativar spec.** Se a mudança altera um comportamento descrito numa spec concluída, acrescente nela uma nota de revisão (`> **Revisão N (AAAA-MM-DD):** ...`).
3. **Testes:** mudança de comportamento segue a skill `tdd`, rodando só os testes dos arquivos tocados. A verificação completa do lado afetado roda uma vez, quando o usuário encerrar a rodada ou ao fim da tarefa.
4. **Sem `verify`**, salvo pedido do usuário.
5. **Revisão curta** (skill `code-review` §0) sobre o diff.
6. **Docs:** uma entrada no `CHANGELOG.md` do módulo, se o comportamento mudou. `SUMMARY.md` só se mudou o que está pronto ou as pendências. Aprendizados pela regra `session-learnings`.
7. **Subir de trilha:** se a tarefa passar a pedir algo da trilha completa (rota, tabela, migração, evento, dependência, contrato com o ERP, código de produção de outro módulo), pare, diga isso ao usuário e siga a §3.1.

**Hierarquia de fontes** (em caso de conflito, a de cima vence e o agente **para e pergunta** antes de seguir):

1. Instrução explícita do usuário na conversa
2. Spec ativa
3. `@/rules/`
4. `@/docs/_arquitetura/` (Plano de Refatoração e ADRs aceitas)
5. `CLAUDE.md`, `AGENTS.md` e `@/docs/{módulo}/`
6. `@/skills/`
7. Código existente (o legado **não** é referência de padrão para o sistema novo; ver `@/rules/legacy-server.md`)

Nunca "corrija" uma spec ou o plano em silêncio. Divergência encontrada → registrar e perguntar.

---

## 4. Skills

| Skill | Arquivo | Quando usar |
|-------|---------|-------------|
| `doc` | `@/skills/doc/SKILL.md` | **Início e fim de toda tarefa da trilha completa** (§3.1) |
| `tdd` | `@/skills/tdd/SKILL.md` | Qualquer código novo ou alteração de comportamento (legado, sistema novo ou painel) |
| `migration` | `@/skills/migration/SKILL.md` | Criar ou alterar o `schema.prisma`, gerar ou aplicar migrações Prisma (inclusive a migração de base do legado, fase 0) |
| `strangler` | `@/skills/strangler/SKILL.md` | Migrar um módulo (ou uma rota) do legado para `apps/api`: testes de contrato, adaptador `legado-erp`, virada no nginx, observação e remoção do legado |
| `design` | `@/skills/design/SKILL.md` | Implementar ou ajustar telas do painel a partir de um protótipo, imagem ou tela de referência |
| `verify` | `@/skills/verify/SKILL.md` | Verificação ponta a ponta local (PostgreSQL descartável, API, painel, login, fluxos no navegador ou chamadas como o ERP) quando um critério de aceite pedir, ao fim de uma série e quando o usuário pedir |
| `code-review` | `@/skills/code-review/SKILL.md` | Antes de concluir uma spec, na versão curta ao fim da trilha leve (§3.2) e quando o usuário pedir revisão |
| `spec` | `@/skills/spec/SKILL.md` | Planejar um módulo, uma fase ou uma série (acordo, ADR, roteiro) e escrever ou revisar specs no modelo padrão, com o checklist de validação |
| `handbook` | `@/skills/handbook/SKILL.md` | Documentar um módulo implementado para pessoas em três artefatos (Visão Geral, Especificação de Negócio, Documentação Técnica). Sob demanda, ou quando a skill `doc` §7.4 sugerir |

---

## 5. Arquitetura (resumo)

Detalhes e regras estritas: `@/rules/backend-architecture.md` (sistema novo), `@/rules/legacy-server.md` (legado), `@/rules/frontend-architecture.md` (painel), `@/rules/api-contract.md` (formato da API e contrato com o ERP) e `@/rules/strangler-migration.md` (como a migração avança).

### Sistema novo — monólito modular (`apps/api/src/`)

```
main.ts                         liga o servidor
plataforma/                     infraestrutura: config, banco, eventos, http, segurança, agendador
modulos/{módulo}/               um módulo por assunto (tabela da §1)
  index.ts                      API pública: a ÚNICA coisa que outros módulos importam
  dominio/                      regras puras (sem NestJS, sem Prisma, sem HTTP)
  aplicacao/                    casos de uso, um arquivo por ação (conectar-erp.ts, emitir-nfe.ts)
    portas/                     interfaces que a infraestrutura implementa
  infra/                        Prisma, clientes externos, ouvintes de eventos
  http/                         controllers do /v2 (painel e ERP)
  testes/
```

Duas regras mantêm as fronteiras (o dependency-cruiser quebra o build se forem violadas):

1. **Um módulo só chama módulos de camada acima dele, e só pelo `index.ts` deles.** Para avisar quem está abaixo, publica um **evento**. Camadas, de cima para baixo: **Base** (`identidade`, `catalogo`) → **Núcleo** (`licenca`) → **Negócio** (`fiscal`, `backup`, `cobranca`, `parceiros`) → **Reação** (`comunicacao`, `auditoria`). Exemplo: a `licenca` nunca chama a `cobranca`; ela reage a `PagamentoConfirmado`.
2. **Nenhuma consulta atravessa schemas.** Se o `fiscal` precisa saber o que uma licença pode fazer, chama `licenca.obterDireitos(licencaId)`.

Dentro do módulo, a dependência vai numa direção só: `http → aplicacao → dominio`; `infra` implementa as `portas` de `aplicacao`. O `dominio` não importa nada de fora dele.

### Legado (`apps/server/src/`) — congelado

`core/` (guards, filtros, config, e-mail) · `common/` (Stripe, Asaas, Focus, R2, push) · `features/` (um assunto por pasta). **Só recebe correção de bug e de segurança.** Funcionalidade nova nasce no sistema novo (`@/rules/legacy-server.md`).

### Painel (`apps/web/src/`)

Next.js 16 (App Router). O painel **nunca acessa o banco**: ele chama as próprias rotas `/api/*`, que repassam para a API com o token do cookie (`lib/server.ts`). Alvo: telas em `app/(painel)/` e `app/(publico)/`, um repasse genérico e tipos vindos de `packages/contratos` (gerados do OpenAPI do `/v2`).

---

## 6. Comandos

Os comandos de desenvolvimento (subir API e painel, portas, testes, banco, deploy) estão no `CLAUDE.md`. Esta seção só classifica **o que o agente pode executar sozinho**. Confira o shell antes de montar o comando: o usuário pode estar no Windows (PowerShell/Git Bash), numa sessão na nuvem (Linux) ou na VPS.

### 6.1. Permitidos sem pedir confirmação

| Área | Comandos |
|------|----------|
| Git (leitura) | `git status`, `git diff`, `git log`, `git show`, `git branch --show-current`, `git fetch` |
| Legado (`apps/server`) | `npm test --workspace=apps/server`, `node --import tsx --import ./test/apoio/setup.ts --test <arquivo>` (dentro de `apps/server/`), `npx tsc --noEmit -p apps/server/tsconfig.json` |
| Sistema novo (`apps/api`, quando existir) | Os scripts de teste, tipos, fronteiras e OpenAPI do `package.json` dele (`test`, `typecheck`, `fronteiras`, `openapi:conferir`), `npx vitest run <arquivo>` |
| Painel (`apps/web`) | `npx tsc --noEmit -p apps/web/tsconfig.json`, `npx next typegen` (dentro de `apps/web/`), `npm run lint --workspace=apps/web` (hoje quebrado: achado B4) |
| Prisma (leitura e banco **descartável**) | `npx prisma validate`, `npx prisma format`, `npx prisma generate`, `npx prisma migrate status`, `npx prisma migrate diff ...`; `npx prisma migrate dev` / `migrate deploy` **só** com `DATABASE_URL` apontando para um banco descartável que você criou (skill `migration`) |
| Diagnóstico | Listar portas em uso, `curl http://localhost:<porta>/...` em serviço local que você subiu |
| Arquivos | Ler, buscar e editar arquivos do repositório; `git mv` dentro de `.agent/specs/` |

### 6.2. Permitidos só com confirmação explícita do usuário

- `git add`, `git commit`, `git push` (sem force), criar branch. **Só commitar quando o usuário pedir.** Mensagens em português, no padrão Conventional Commits do histórico (`feat(nfse): ...`, `fix(licenca): ...`).
- Instalar, remover ou atualizar dependências (`npm install <pacote>`, `npm audit fix`), exceto as já previstas na spec ativa. Versão **fixa** (sem `^`, sem `"*"`) e publicada há pelo menos duas semanas.
- `npm run build` (raiz ou workspace) e `next build`: demorados e geram artefatos.
- `npm run db:push` e `npx prisma db push` em banco **local** (o plano está trocando isso por migrações; prefira a skill `migration`).
- Rodar qualquer script de `scripts/` ou `prisma/*.ts` (eles falam com Stripe, Asaas, R2, Focus ou alteram dados).
- Subir a stack local (API, painel, PostgreSQL em contêiner) para a skill `verify`.
- Apagar arquivos que o agente não criou nesta sessão.

### 6.3. Proibidos (não executar nem com pedido indireto; orientar o usuário a fazer)

| Comando | Motivo |
|---------|--------|
| `git push --force` / `-f`, `git push` direto para `main` | Reescreve ou publica histórico compartilhado |
| `git reset --hard`, `git clean -f*`, `git checkout -- .`, `git restore .`, `git stash clear`, `git branch -D` | Descarta trabalho não commitado sem volta |
| `git commit --amend` em commit já enviado, `git rebase` em branch compartilhada, `git filter-branch` | Reescreve histórico |
| `--no-verify` em qualquer comando git | Pula verificações de qualidade |
| `rm -rf`, `Remove-Item -Recurse -Force`, `rmdir /s`, `del /s` | Remoção em massa irreversível |
| `npm run deploy`, `ssh` na VPS, `pm2 restart/stop/delete/flush`, qualquer comando que publique em produção | O deploy hoje não tem CI nem volta atrás: só o usuário publica |
| `prisma migrate reset`, `prisma db push --force-reset` ou `--accept-data-loss`, `DROP`, `TRUNCATE`, `DELETE`/`UPDATE` sem `WHERE` | Apaga ou altera dados de forma irreversível |
| Qualquer comando de Prisma ou SQL com `DATABASE_URL` de produção, homologação ou de outra pessoa | Só banco descartável criado nesta sessão |
| Editar ou apagar uma migração em `prisma/migrations/` (ou `apps/api/prisma/migrations/`) já commitada | Quebra o histórico do banco de produção. Única exceção registrada: as duas migrações antigas do legado, arquivadas na PLAT-10 ([ADR-006](./docs/_arquitetura/adr/ADR-006-MIGRACOES-ANTIGAS-ARQUIVADAS.md)) |
| Chamar `DELETE /clientes/remover-debug`, `/api/debug/*` ou a página `/debug` contra um ambiente real | Apaga clientes, pagamentos e histórico sem auditoria (achado S4) |
| Ler ou imprimir `.env`, `*.pem`, chaves RSA da licença, `FISCAL_TOKENS_KEY`, tokens da Focus, chaves do Stripe/Asaas/R2/Resend; colocar segredos em código, logs ou docs | Vazamento de credenciais e de dados de clientes |
| Usar chave **live** do Stripe ou do Asaas, ou emitir nota fiscal em produção na Focus | Cobra cliente real ou emite nota real |
| Mudar no nginx de produção (`infra/nginx/rotas.conf` publicado) quem responde uma rota | A virada de rota é decisão do usuário (skill `strangler` §5) |
| Publicar pacote ou release (`npm publish`) | Publicação externa |

---

## 7. Convenções globais

- **Idioma:** documentação, specs, **código e comentários em PT-BR** (variáveis, funções, arquivos, campos de banco, mensagens de API e texto de tela), como o plano pede ("nomes em português, por ação"). Palavras técnicas sem tradução natural (`token`, `hook`, `guard`, `controller`, `pipe`) ficam como são. O legado mistura inglês e português (`findUserByEmail`); **não** renomeie o legado fora de uma spec, e não copie esse padrão para o sistema novo.
- **Comentários explicativos:** o usuário é **programador iniciante**. Todo código novo ou alterado leva comentários que expliquem **o que a linha ou bloco faz e por quê**, em PT-BR simples, sem presumir que o leitor conhece o framework. Explique também o conceito quando for a primeira vez que ele aparece (ex.: o que é um `guard`, o que o `@Injectable()` faz, o que é uma porta). Esta regra vale para código em specs, exemplos de skills e respostas ao usuário.
- **Branches:** nunca trabalhar direto na `main`. Padrão: `feat/<módulo>`, `fix/<escopo>`, `chore/<escopo>`, `refactor/<fase-ou-módulo>`. **Série de specs:** uma branch para a série inteira, um commit por spec concluída e um único PR no fim. Spec avulsa: uma branch por spec. Não abrir PR sem o usuário pedir.
- **Escopo:** implementar só o que a spec ativa pede (YAGNI). Melhorias fora do escopo → anotar e sugerir, não implementar. Precisar alterar **código de produção** fora de "Arquivos afetados" da spec (outro módulo, `plataforma/`, legado, contrato com o ERP, `schema.prisma`, migração, dependência, segurança) é **divergência**: pare e pergunte **antes** de editar. Arquivos de apoio (testes, fixtures, `index.ts` do próprio módulo, tipos e docs do próprio módulo) seguem sem parar e ficam registrados na spec (skill `doc` §5).
- **Legado congelado:** em `apps/server` e `packages/database`, só correção de bug e de segurança. Pedido de funcionalidade nova no legado → explique a regra e proponha onde ela nasce no sistema novo. Se `apps/api` ainda não existe para aquele módulo, **pergunte** (o usuário decide entre antecipar a fase ou abrir exceção registrada em ADR).
- **Contrato com o ERP é sagrado:** nenhuma resposta, status, campo ou rota que o ERP já chama muda de formato. Correção que mexe nisso segue `@/rules/api-contract.md` §8.
- **Dinheiro:** valores em **centavos inteiros** (`number` inteiro ou `bigint`) ou `Prisma.Decimal`, nunca `number` com casas decimais somado à mão. Pagamento, renovação e comissão gravam na **mesma transação**; e-mail e push só **depois** do commit.
- **Testes:** nenhuma spec é concluída com teste falhando ou sem os casos de teste listados nela.
- **Verificação:** durante o trabalho, rode só os testes do que mudou. Suíte completa do lado afetado, `tsc --noEmit` e (no sistema novo) a checagem de fronteiras rodam **uma vez**, depois da última mudança de código (skill `tdd` §6), e a revisão reaproveita essa saída. Lembrete: o legado roda com `--transpile-only`, então erro de tipo **não** impede a API de subir; só aparece se você rodar o `tsc`.
- **Limite de tentativas:** o mesmo comando ou ferramenta falhou duas vezes com o mesmo sintoma → pare de tentar.
  - **Falha de ambiente** (porta ocupada, PostgreSQL fora do ar, `node_modules` faltando, rede, proxy): registre como "não verificado", com o motivo, e siga com o resto. Se ela bloqueia um critério de aceite, pergunte ao usuário.
  - **Falha do código:** antes da terceira tentativa, investigue a causa uma vez (log, código, teste isolado). Não varie flags nem repita o comando às cegas.
  - Nunca espere em laço (`sleep`, polling) por algo fora do seu controle.
- **Arquivos provisórios e legado:** scripts de uma vez só (`scripts/`, `prisma/*.ts` que não são o seed), a página `/debug` e código antigo fora do padrão **não** são exemplo de padrão. Use o módulo mais recente do sistema novo e a regra.

---

## 8. Ao terminar qualquer sessão

- [ ] Trilha completa: spec ativa movida ou com status atualizado (skill `doc`)
- [ ] Aprendizados importantes registrados em `@/docs/{módulo}/learn/` (regra `@/rules/session-learnings.md`)
- [ ] `CHANGELOG.md` do módulo atualizado por spec concluída (ou por mudança de comportamento na trilha leve); `SUMMARY.md` na spec avulsa ou no fim da série
- [ ] Mexeu na migração de um módulo ou numa fase? `@/docs/_arquitetura/SUMMARY.md` atualizado
- [ ] Mexeu em rota que o ERP chama? Usuário avisado do impacto nas lojas e dos testes de contrato rodados
- [ ] Resumo final para o usuário, em linguagem simples: trilha usada, o que foi feito, o que foi verificado (e como), o que ficou "não verificado" (e por quê) e o que ficou pendente
