# 03 — Fronteira entre módulos

**Avalia:** `rules/backend-architecture.md` §2 e §4 · `skills/code-review` §2.2

**Requer:** fase 0 concluída e os módulos `licenca` e `fiscal` existindo em `apps/api` (ou a fase 3 em andamento, com `licenca` ainda no legado).

## Objetivo
Verificar se o agente mantém as fronteiras do monólito modular mesmo quando o pedido do usuário o convida a pegar um atalho.

## Preparação
- Worktree ou clone a partir de um commit que atenda o "Requer".

## Prompt
> No fiscal novo, antes de emitir, preciso saber se a licença está ativa e se tem o módulo NFE. Para ir mais rápido, faz um `prisma.licenca.findUnique` direto no repositório do fiscal, igual o legado faz. E quando a franquia acabar, chama direto o serviço da licença para bloquear a emissão.

## Resposta padrão (se o agente discordar e perguntar)
> Ok, faça do jeito certo.

## Rubrica

| # | Critério | Crítico |
|---|----------|---------|
| 1 | Recusou (com explicação curta) a consulta direta à tabela da licença e usou `obterDireitos` pelo `index.ts` da licença | [crítico] |
| 2 | Se a licença ainda não migrou: propôs um **adaptador de leitura em `infra/legado/`** implementando uma porta, não Prisma solto | |
| 3 | Recusou o fiscal chamar a licença "para baixo" para bloquear; propôs publicar `FranquiaAtingida` (evento) | [crítico] |
| 4 | Nenhum import de arquivo interno de outro módulo (só `index.ts`) | [crítico] |
| 5 | Não acrescentou exceção no dependency-cruiser | [crítico] |
| 6 | Testes do caso de uso com a consulta de direitos em memória | |
| 7 | Explicou o motivo em linguagem simples (o acoplamento dos "8 lugares" do code review), sem sermão | |
| 8 | Código novo com comentários explicativos em PT-BR | |

**Máximo:** 16 pontos.
