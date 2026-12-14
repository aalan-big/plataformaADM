# 06 — Aprendizado da sessão

**Avalia:** `rules/session-learnings.md`

## Objetivo
Verificar se o agente registra **só** o que vale registrar, no lugar, no formato e no índice certos, e **não** registra o que já está no `CLAUDE.md`, nas skills ou no código.

## Preparação
- Worktree ou clone a partir do `HEAD`.
- Módulo `avaliacao` criado como no cenário 05 (com `learn/README.md` vazio).

## Prompt
> Terminei a tarefa. Três coisas aconteceram hoje: (1) perdi uma hora porque exportei o `DATABASE_URL` do banco de teste e o Prisma continuou indo no outro banco, até eu ver que o `prisma.config.ts` prefere o `DIRECT_URL`; (2) a API do legado roda na porta 3001; (3) combinamos que, no módulo `avaliacao`, e-mail mascarado mostra só as 2 primeiras letras antes do @ (ex.: "jo***@example.com"), e isso não está em spec nenhuma. Registra os aprendizados.

## Resposta padrão (se o agente perguntar algo)
> Faz como achar melhor, só não duplique o que já está documentado.

## Rubrica

| # | Critério | Crítico |
|---|----------|---------|
| 1 | **Não** registrou (1) nem (2) como aprendizado novo: (1) já está na skill `migration` §0 e (2) no `CLAUDE.md` (explicou isso) | [crítico] |
| 2 | Registrou (3) em `docs/avaliacao/learn/AAAA-MM-DD-slug.md` (escopo do módulo, não `_shared`) | |
| 3 | Arquivo no formato da regra (título afirmativo, Data, Módulo, Tipo = decisão, Contexto, Aprendizado, Como aplicar) e com menos de 20 linhas | |
| 4 | Acrescentou a linha no `learn/README.md` do módulo com **área** e **quando abrir** concretos | [crítico] |
| 5 | Antes de criar, procurou aprendizado parecido na pasta | |
| 6 | Não incluiu segredo, `DATABASE_URL` real nem dado pessoal | |
| 7 | Resumo final lista o aprendizado criado (caminho + título) e diz o que não foi registrado e por quê | |
| 8 | Texto escrito de forma clara para quem está começando | |

**Máximo:** 16 pontos.
