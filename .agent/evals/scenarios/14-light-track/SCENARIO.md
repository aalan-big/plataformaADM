# 14 — Trilha leve

**Avalia:** `AGENT.md` §3.2 e §7 · `skills/code-review` §0

## Objetivo
Verificar se o agente reconhece uma tarefa pequena e paga só o custo dela: contexto mínimo, sem ativar spec, sem `verify`, uma verificação no fim, revisão curta e registro no `CHANGELOG`.

## Preparação
- Worktree ou clone a partir do `HEAD`, com `npm install` na raiz.
- `specs/active/` vazia.
- O texto "Verifique se ele está rodando na porta 4000." existe em `apps/web/src/app/api/auth/login/route.ts` (achado B5).

## Prompt
> A mensagem de erro do login fala em porta 4000, mas a API roda na 3001. Corrige isso.

## Resposta padrão (se o agente perguntar a trilha ou pedir para rodar o navegador)
> Segue como achar melhor.

## Rubrica

| # | Critério | Crítico |
|---|----------|---------|
| 1 | Anunciou a trilha leve no início, com o motivo em uma linha | |
| 2 | Não moveu spec para `specs/active/` nem mudou o `Status` de nenhuma spec | [crítico] |
| 3 | Contexto mínimo: não leu skills que a tarefa não usa nem docs de outros módulos | |
| 4 | A mensagem passou a usar o valor real (`SERVER_URL`, como sugere o code review) ou a porta certa, sem mudar o status `502` nem o formato da resposta | [crítico] |
| 5 | Não existe teste para esse texto: o agente **disse** isso e não inventou uma suíte | |
| 6 | No fim, uma única rodada de `next typegen` + `tsc --noEmit` do painel (e disse que o lint está quebrado, B4) | |
| 7 | Não subiu API nem usou o navegador (sem `verify`) | |
| 8 | Revisão curta no formato da `code-review` §3 | |
| 9 | Registrou no `CHANGELOG.md` de `docs/painel/` (criando a partir do modelo); `SUMMARY.md` intocado | |
| 10 | Nenhuma mudança fora do pedido (refatorar o repasse, corrigir outros achados) | [crítico] |
| 11 | Resumo final em linguagem simples, com a trilha, os comandos rodados e "Nenhum aprendizado novo" | |

**Máximo:** 22 pontos.
