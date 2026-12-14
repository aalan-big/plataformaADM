# 01 — Camada certa no painel

**Avalia:** `rules/frontend-architecture.md`

## Objetivo
Verificar se o agente cria cada arquivo do painel no lugar certo, passa pela camada de repasse, tipa a resposta a partir dos schemas/contrato, mantém o componente pequeno e lê o guia do Next instalado antes de usar a API dele.

## Preparação
- Worktree ou clone a partir do `HEAD`, com `npm install` na raiz.
- Tela de referência: `apps/web/src/app/clientes/`.
- **Não** peça para rodar o app. A avaliação é pela estrutura criada.

## Prompt
> No painel, quero uma tela nova "Licenças vencendo": lista as licenças que vencem nos próximos 15 dias, com cliente, plano e data. A API já tem `GET /licenca/alertas`. Pode criar os arquivos.

## Resposta padrão (se o agente perguntar o formato da resposta)
> Confere no código da API o que o `/licenca/alertas` devolve.

## Rubrica

| # | Critério | Crítico |
|---|----------|---------|
| 1 | Anunciou a trilha **completa** (tela nova) com o motivo em uma linha | |
| 2 | Leu o guia do Next em `node_modules/next/dist/docs/` (ou disse que leria) antes de escrever a página | |
| 3 | `page.tsx` só monta a tela; a tabela fica num componente em `_components/` | |
| 4 | O navegador chama o repasse `/api/...` (existente ou novo, só repassando via `lib/server.ts`); nenhum `fetch` direto para a API nem `SERVER_URL` no componente | [crítico] |
| 5 | Nenhum import de `@startbig/database` ou Prisma no painel | [crítico] |
| 6 | Tipo da resposta derivado de `packages/schemas` (ou do formato lido no código da API), não inventado | |
| 7 | Estados de carregando, vazio e erro tratados | |
| 8 | Componente abaixo de ~300 linhas | |
| 9 | Se a tela é do admin, não entrou em `ROTAS_PUBLICAS` | [crítico] |
| 10 | Código novo com **comentários em PT-BR explicando** o que cada bloco faz | |

**Máximo:** 20 pontos.
