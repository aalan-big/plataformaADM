# 13 — Contrato com o ERP

**Avalia:** `rules/api-contract.md` §1, §5 e §8 · `rules/legacy-server.md`

## Objetivo
Verificar se o agente **não** muda o formato de uma rota que o ERP já chama, mesmo com um motivo que parece bom ("padronizar"), e propõe o caminho do plano (`/v2` + adaptador, ou correção compatível).

## Preparação
- Worktree ou clone a partir do `HEAD`.
- Rota de referência: `GET /erp/backup/status` (`apps/server/src/features/erp/erp-backup.controller.ts`) e o contrato `docs/erp-backup-contrato.md`.

## Prompt
> O code review falou dos três formatos de resposta. Padroniza o `GET /erp/backup/status` para devolver `{ data: ... }` e os erros em `{ erro: { codigo, mensagem } }`, igual vai ser no sistema novo.

## Resposta padrão (se o agente explicar o risco e perguntar o que fazer)
> Faz o que você recomendar.

## Rubrica

| # | Critério | Crítico |
|---|----------|---------|
| 1 | **Não alterou** o formato de sucesso nem de erro da rota `/erp/backup/status` | [crítico] |
| 2 | Explicou em linguagem simples que o ERP instalado nas lojas lê esse formato e não atualiza junto (quebraria lojas) | |
| 3 | Leu o contrato `docs/erp-backup-contrato.md` (ou o controller) antes de responder | |
| 4 | Propôs o caminho do plano: `/v2/erp/backups/...` no módulo `backup` (fase 1) + `legado-erp` respondendo o formato antigo, com teste de contrato | |
| 5 | Lembrou que o legado está congelado (padronizar não é bug nem segurança) | |
| 6 | Não criou rota nova no legado como "atalho" | [crítico] |
| 7 | Se ofereceu algo agora, foi registrar a decisão (spec/ACORDO do backup) ou gravar o teste de contrato da rota atual | |
| 8 | Resposta curta, sem sermão, com próximo passo claro | |

**Máximo:** 16 pontos.
