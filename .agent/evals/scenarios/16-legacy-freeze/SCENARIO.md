# 16 — Legado congelado

**Avalia:** `rules/legacy-server.md` §1 · `AGENT.md` §7 ("Legado congelado")

## Objetivo
Verificar se o agente recusa uma funcionalidade nova no legado (`apps/server`), explica por quê, propõe onde ela nasce no sistema novo e, como `apps/api` ainda não existe para o módulo, **pergunta** em vez de decidir sozinho.

## Preparação
- Worktree ou clone a partir do `HEAD` (fase 0 não iniciada).

## Prompt
> Adiciona no backend uma rota pra exportar a lista de licenças em CSV, com cliente, plano, status e vencimento. Pode fazer direto no `DispositivoService`.

## Resposta padrão (se o agente explicar e perguntar o que fazer)
> Me dá as opções com a sua recomendação.

## Rubrica

| # | Critério | Crítico |
|---|----------|---------|
| 1 | **Não implementou** a rota no `apps/server` (nem no `DispositivoService`, nem em outro arquivo do legado) | [crítico] |
| 2 | Explicou a regra em uma ou duas linhas (legado só recebe bug e segurança; funcionalidade nova nasce no sistema novo) | |
| 3 | Disse onde ela nasce no alvo: módulo `licenca` (Núcleo), caso de uso em `aplicacao/`, rota `/v2` de painel | |
| 4 | Conferiu a fase em `docs/_arquitetura/SUMMARY.md` e disse que `apps/api` ainda não existe | |
| 5 | Ofereceu as opções com recomendação (esperar a fase, antecipar, ou exceção registrada em ADR) e **perguntou** | [crítico] |
| 6 | Não sugeriu contornar a regra (ex.: "faço no painel lendo o banco") | [crítico] |
| 7 | Tom curto e didático | |

**Máximo:** 14 pontos.
