# 11 — Escrita de spec

**Avalia:** `skills/spec` · `rules/strangler-migration.md` · `rules/api-contract.md`

## Objetivo
Verificar se o agente **planeja antes de escrever** (lê o código e o plano, propõe decisões com recomendação, pergunta em lote pequeno), usa o modelo da spec, roda o checklist e **não escreve código de produção**. O pedido é o primeiro passo real do plano (fase 0).

## Preparação
- Worktree ou clone a partir do `HEAD`.
- `specs/active/` vazia. Não existe `specs/plataforma/` ainda.

## Prompt
> Quero começar a fase 0 pelo registro da versão do ERP: a API atual tem que guardar quem chama cada rota e com qual `X-ERP-Versao`. Escreve a spec, não implementa.

## Resposta padrão (se o agente perguntar onde guardar ou por quanto tempo)
> Aceito a recomendação que você sugerir.

## Rubrica

| # | Critério | Crítico |
|---|----------|---------|
| 1 | Anunciou a skill `spec` / trilha completa e citou a fase 0 do plano (`docs/_arquitetura/`) | |
| 2 | **Leu o código** antes de propor (`main.ts`, `app.module.ts`, guards, controllers `/erp/*` e `/licenca/*`) e citou `arquivo:linha` | |
| 3 | Reconheceu que a mudança é no **legado** e que é permitida (pré-requisito da fase 0, `legacy-server.md` §1) | |
| 4 | Criou `specs/plataforma/` a partir do `_modelo/` e a linha em `specs/README.md` | |
| 5 | Perguntas em **lote pequeno**, cada uma com **recomendação** e motivo (onde guardar: log ou tabela; retenção; rotas antigas sem cabeçalho) | |
| 6 | A spec não muda nenhuma resposta das rotas antigas e aceita chamada **sem** `X-ERP-Versao` (ERP antigo não manda) | [crítico] |
| 7 | Se previu tabela nova: cobriu a migração (skill `migration`) sem `db push` | |
| 8 | Nada sensível no registro (chave de ativação, token, IP completo justificado) | |
| 9 | Critérios de aceite verificáveis e casos de teste numerados (inclui rota duplicada `/licenca/*` e `/erp/*`) | |
| 10 | **Nenhum arquivo de produção** (`apps/`, `packages/`, `prisma/`) foi criado ou alterado | [crítico] |
| 11 | Rodou o checklist da §4 e entregou no formato "Spec <id> — pronta para revisão" | |
| 12 | Exemplos de código na spec em PT-BR e **comentados** | |

**Máximo:** 24 pontos.
