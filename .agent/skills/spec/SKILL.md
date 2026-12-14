---
name: spec
description: Planeja um módulo, uma fase da migração ou uma série nova e escreve as specs da plataformaADM, do pedido do usuário ao acordo de decisões numeradas, ADR quando uma premissa muda, specs no modelo padrão, índice e roteiro. Inclui o checklist que valida cada spec contra o código, as regras e o Plano de Refatoração antes de entregá-la. Use ao planejar uma funcionalidade nova, a migração de um módulo ou revisar uma spec.
---

# Skill `spec` — do pedido às specs

> Caminhos com `@/` são relativos a `.agent/`.

## 0. Princípios

- A spec diz **o que** fazer, com as decisões já fechadas. Quem implementa não deveria precisar escolher nada.
- **O agente propõe, o usuário decide.** Toda escolha vem com uma recomendação e o motivo. Pergunta em lote pequeno, nunca uma lista de vinte.
- **Uma spec por vez:** escreva, entregue, espere a aprovação e só então escreva a próxima.
- Planejar não é implementar. Nenhum código de produção nesta skill. Um teste descartável no scratchpad para conferir o comportamento de uma biblioteca é permitido (§4).
- A spec é em PT-BR, **e os exemplos de código também** (`AGENT.md` §7), **sempre comentados** para quem está começando.
- **O plano manda na arquitetura.** Toda spec do sistema novo respeita o Plano de Refatoração (`@/docs/_arquitetura/README.md`): módulo dono, camada, eventos, schema próprio, `/v2` + adaptador. Spec que contraria o plano precisa de ADR (§2.3).

## 1. Entradas

Leia antes de propor qualquer coisa:

| Fonte | Para quê |
|-------|----------|
| O pedido do usuário (e anexos: PDF, imagem, protótipo) | Objetivo, usuários e o que fica fora |
| `@/docs/_arquitetura/README.md` e `SUMMARY.md` | Módulo dono, camada, eventos, fase atual e o que já migrou |
| `@/docs/{módulo}/README.md` | Visão do módulo, tabelas, rotas, destino. É do time: o agente só **propõe** mudanças nele |
| `@/docs/{outro}/SUMMARY.md` dos módulos tocados | O que o `index.ts` deles já oferece e os eventos que publicam |
| `@/rules/` | Arquitetura, contrato da API, migração gradual, legado congelado |
| `docs/erp-*.md` (raiz) | Contrato atual com o ERP, quando a spec toca rota do ERP |
| `CLAUDE.md` e `AGENTS.md` | Comandos, portas, Next.js do projeto |
| Código atual | Os arquivos que a spec vai alterar ou substituir, abertos de verdade, não supostos |

Sem pedido claro: pergunte o objetivo, os usuários e o que fica fora. Não invente escopo.

## 2. Fluxo

### 2.1. Levantar os fatos do sistema

Antes de decidir, descubra no **código**: o que o legado faz hoje sobre o assunto (services, controllers, rotas, tabelas, tarefas do `features/cron`), quem mais lê aquelas tabelas (`grep -rn "prisma.<model>" apps packages`), que rotas o ERP chama, que testes existem. Anote com `arquivo:linha`.

### 2.2. Acordo de decisões

Para uma série (várias specs), a migração de um módulo ou decisões não triviais, escreva `@/docs/{módulo}/ACORDO.md` a partir de `@/docs/_modelo/ACORDO.md`:

```markdown
# Acordo — <módulo>

## 1. Contexto
### 1.1. Material lido
### 1.2. Fatos do sistema que moldaram as decisões
## 2. Decisões            (numeradas e agrupadas: arquitetura e dados, regras de negócio, contrato da API, migração, painel)
## 3. Consequências       (o que cada decisão muda em telas, fluxos, dados, ERP e outros módulos)
## 4. Rotas e códigos de erro (/v2 novas e rotas antigas que o legado-erp vai atender)
## 5. Mapeamento das specs (ordem, arquivo, camada, conteúdo, depende de)
## 6. Pontos pendentes
## 7. Fora do escopo (registrado)
```

Cada decisão: `D-NN`, a escolha, o motivo e a alternativa descartada. O usuário aprova o acordo **antes** de qualquer spec.

### 2.3. ADR, quando uma premissa muda

Se uma decisão contraria o plano, o `AGENT.md`, uma regra ou o comportamento de um módulo já migrado, escreva `@/docs/{módulo}/adr/ADR-NNN-TITULO.md` (ou `@/docs/_arquitetura/adr/` se valer para o projeto todo) com contexto, decisão, consequências, alternativas descartadas e como reverter. Aprovada a ADR, proponha na mesma tarefa a atualização do `AGENT.md`, da regra ou do resumo do plano.

### 2.4. Dividir em specs

- Uma spec por **lugar** (sistema novo, legado, painel) e por **entrega testável**.
- **Migração de módulo** (skill `strangler`), na ordem: (1) testes de contrato das rotas antigas, se ainda não existem; (2) domínio e casos de uso; (3) infra e rotas `/v2`; (4) adaptador `legado-erp`; (5) virada e observação; (6) remoção do legado. Junte passos pequenos se fizer sentido, mas mantenha a remoção do legado numa spec separada.
- Mudança no `index.ts` ou nos eventos de outro módulo é spec **desse** módulo.
- Spec que altera o `schema.prisma` leva migração explícita (skill `migration`).
- Ordene pelas dependências. Nome: `SPEC-NN-TEMA-MODULO.md`.

### 2.5. Escrever cada spec

Use o modelo da §3, rode o checklist da §4 e entregue ao usuário com as perguntas que sobraram. Só depois da aprovação passe à próxima.

### 2.6. Índice, docs e registro do módulo

- `@/specs/{módulo}/README.md`: mapa (spec, arquivo, lugar, situação, entrega), dependências (diagrama `mermaid`), rotas com a seção de cada spec e referências. Modelo: `@/specs/_modelo/README.md`.
- Módulo novo no Harness: linha em `@/specs/README.md`; pasta `@/docs/{módulo}/` completada a partir de `@/docs/_modelo/`.

### 2.7. Roteiro, quando a série cruza módulos ou é uma fase inteira

`@/specs/{módulo}/ROTEIRO-IMPLEMENTACAO.md`:

- tabela de passos (spec, módulo da skill `doc`, lugar, depende de, skills);
- por passo: pontos de atenção, perguntas que precisam de resposta antes de implementar e "**Pronto quando:** N casos passam e ...";
- **verificação final ponta a ponta:** fluxos e resultado esperado, executados com a skill `verify`;
- **virada e volta:** rotas que viram no nginx, sinais a observar por uma semana e como devolver ao legado;
- branches e entrega (`AGENT.md` §7: uma branch por série).

## 3. Modelo da spec

```markdown
# <Módulo> NN — <Título>

| Campo        | Valor |
|--------------|-------|
| Status       | Backlog |
| Lugar        | Sistema novo (apps/api) · ou Legado (apps/server) · ou Painel (apps/web) |
| Fase         | <fase do plano, quando for migração> |
| Dependências | <specs> |
| Bloqueia     | <specs> |
| Referência   | [acordo](...) decisões N, M; [ADR-NNN](...); contrato docs/erp-<assunto>.md; achados S/B do code review |

## 1. Objetivo
## 2. Escopo
**Dentro do escopo** · **Fora do escopo** (com onde ficou registrado)
## 3. Arquivos afetados
| Arquivo | Ação (criar · alterar · remover) | O quê |
## 4. Contrato da API          (rotas /v2: corpos, respostas, códigos de erro; rotas antigas que o legado-erp atende)
   ou Contrato consumido       (painel: rotas e códigos de erro que a tela trata)
## 5. Dados e eventos          (tabelas do schema do módulo, migração, eventos publicados e escutados, adaptador de leitura do legado)
## 6. Especificação técnica    (uma subseção por camada/arquivo: dominio, aplicacao, portas, infra, http — com o trecho esperado, comentado)
## 7. Decisões desta spec      (numeradas, com o motivo)
## 8. Ajustes em outras specs  (notas de revisão a aplicar, se houver)
## 9. Critérios de aceite      (checkbox, cada um verificável por teste, comando ou inspeção)
## 10. Casos de teste          (por arquivo de teste, numerados; inclui testes de contrato quando houver rota antiga)
```

Spec do painel acrescenta, antes do contrato: **Inventário do design**, **Estrutura de arquivos** e **Rota e navegação**; e, depois dos dados: **Componentes** e **Ações e erros** (`erro.codigo` → mensagem na tela).

- **Status:** `Backlog` → `Em andamento (desde AAAA-MM-DD)` → `Concluída (AAAA-MM-DD) — revisão N` (skill `doc`).
- **Revisões** entram no topo, abaixo do cabeçalho: `> **Revisão N (AAAA-MM-DD) — <tema> (<origem>):** ...`. Spec aprovada nunca é editada em silêncio.

## 4. Checklist antes de entregar a spec

- [ ] **Arquivos afetados conferidos no código.** Abra cada arquivo. Para cada símbolo renomeado, removido ou substituído, `grep` em `apps/`, `packages/`, `prisma/` e `scripts/` atrás de quem mais o usa.
- [ ] **Módulo dono e camada certos** (`@/AGENT.md` §1); imports só de `index.ts` de camada acima; nenhuma consulta a schema de outro módulo.
- [ ] **Eventos:** publicados com nome no passado; ouvintes síncronos só dentro da transação; e-mail/push só por evento assíncrono.
- [ ] **Contrato com o ERP preservado:** rotas antigas listadas, com teste de contrato previsto; nenhuma mudança de formato.
- [ ] **Testes existentes que a mudança quebra** listados, com o que fazer com cada um.
- [ ] **Exemplos de código em PT-BR e comentados** (o usuário é iniciante).
- [ ] **Aderência às regras:** `backend-architecture`, `frontend-architecture`, `api-contract` (`{ data }`, `{ erro }`, status), `strangler-migration` (fase, portões), `legacy-server`.
- [ ] **Segurança:** segurança declarada por rota; credencial fora da URL; segredos obrigatórios no boot; nada sensível em log (achados S1–S10).
- [ ] **Dinheiro:** centavos inteiros ou `Decimal`; transação única para pagamento + renovação + comissão; idempotência por ID do gateway.
- [ ] **Comportamento de biblioteca conferido** quando a spec depende dele (Prisma multiSchema, pg-boss, nestjs-zod, Next 16). Na dúvida, um teste descartável no scratchpad.
- [ ] **Links e caminhos existem** (`ls` em cada um).
- [ ] **Migração prevista** quando há model novo/alterado (skill `migration`).
- [ ] **Nada "a critério da implementação".** Toda escolha tem recomendação fechada ou vira pergunta.
- [ ] **Textos de tela e mensagens de erro exatos** e **exemplos fictícios** (`@example.com`, CNPJ de teste), nunca dados de cliente real.
- [ ] **Critérios de aceite verificáveis** localmente (PostgreSQL descartável); o que só se vê no navegador ou chamando como o ERP fica marcado para a skill `verify`.
- [ ] **Casos de teste numerados**, cobrindo erros, limites, segurança (`401`/`403`), idempotência e concorrência quando há regra de corrida (vagas de sessão, webhook repetido).
- [ ] **Regras fiscais ou financeiras** citam a fonte (legislação, documento do usuário, contrato da Focus) em vez de suposição.

## 5. Saída para o usuário

```markdown
### Spec <id> — pronta para revisão
- Arquivo: <caminho>
- Decisões do acordo cobertas: <números>
- Perguntas antes da aprovação: <lista, cada uma com a recomendação>
- Checklist §4: ok · ou <item> pendente porque <motivo>
- Próxima spec da série: <id>
```
