# Backup 06 — Chave para desligar as tarefas de backup do legado

| Campo        | Valor |
|--------------|-------|
| Status       | Concluída (2026-12-01) |
| Lugar        | Legado (`apps/server/src/features/cron/cron.service.ts`) |
| Fase         | 1 · Backup |
| Dependências | — |
| Bloqueia     | SPEC-07 |
| Referência   | [acordo](../../../docs/backup/ACORDO.md) D-18, D-19, D-20; regra `legacy-server` §1 (preparação da remoção de um assunto) |

> **Revisão 1 (2026-12-01) — implementação:** conforme a §6. Fora da lista: `apps/server/test/apoio/prisma-falso.ts` ganhou o operador `lt` (a limpeza de sessões do GC usa `ultimoHeartbeat: { lt }`, e o caso 4 da §10 roda o GC de verdade). O caso 3 também cobre a variável vazia.

## 1. Objetivo

Permitir que, na virada, as rotinas de backup do legado parem por **uma variável de ambiente**, sem deploy de código novo naquele momento. Enquanto ninguém mexer na variável, nada muda.

## 2. Escopo

**Dentro:** variável `BACKUP_TAREFAS_NO_LEGADO` (padrão: ligada) que pula `fecharBackupsPendurados`, `verificarIntegridadeDeBackups`, `rotacionarCiclosDeBackup`, `aplicarRetencaoDeBackups` e `removerBackupsOrfaos`.

**Fora:** `avisarRetencaoDeBackup` (e-mail) **continua sempre ligado** (acordo D-20); as rotinas de licença, cobrança e fiscal do mesmo arquivo não mudam.

## 3. Arquivos afetados

| Arquivo | Ação | O quê |
|---------|------|-------|
| `apps/server/src/features/cron/cron.service.ts` | alterar | Leitura da variável e os dois `if` (§6) |
| `apps/server/.env.example` | alterar | `BACKUP_TAREFAS_NO_LEGADO=true` comentada |
| `apps/server/test/cron/tarefas-de-backup.test.ts` | criar | §10 (`node:test`, banco falso) |

## 4. Contrato da API

Nenhum.

## 5. Dados e eventos

Nenhum.

## 6. Especificação técnica

```ts
/// Desliga as rotinas de backup do legado na virada para o sistema novo (backup SPEC-07).
/// Só o texto "false" desliga: variável ausente, vazia ou com erro de digitação mantém LIGADO,
/// porque desligar sem querer deixaria o bucket sem limpeza nenhuma.
/// O aviso de retenção por e-mail NÃO é afetado: ele fica no legado até a fase 2.
private get tarefasDeBackupNoLegado(): boolean {
  return process.env.BACKUP_TAREFAS_NO_LEGADO !== 'false'
}
```

- `handleGarbageCollector`: `if (this.tarefasDeBackupNoLegado) await this.fecharBackupsPendurados()`.
- `handleDailyJobs`: o passo 3 (`avisarRetencaoDeBackup`) fica como está; os passos 4 e 5 ficam dentro de `if (this.tarefasDeBackupNoLegado) { ... } else { this.logger.log('[backup] tarefas desligadas no legado (BACKUP_TAREFAS_NO_LEGADO=false): o sistema novo cuida delas.') }`.
- No construtor, uma linha de log com o estado (ligadas ou desligadas), para o `pm2 logs` mostrar a situação a cada boot.
- Os métodos públicos usados pelo script `backup:simular` do legado não mudam.

## 7. Decisões desta spec

1. Só o texto `false` desliga (§6): erro de digitação mantém o comportamento atual.

## 8. Ajustes em outras specs

Nenhum.

## 9. Critérios de aceite

- [x] Sem a variável, as rotinas rodam como hoje (testes existentes do legado passam)
- [x] Com `false`, as 5 rotinas de backup não rodam e o aviso de retenção roda
- [x] `npx tsc --noEmit -p apps/server/tsconfig.json` passa

## 10. Casos de teste — `apps/server/test/cron/tarefas-de-backup.test.ts`

1. Variável ausente → `handleDailyJobs` chama verificação, rotação, retenção e órfãos.
2. `false` → não chama nenhuma das quatro; chama `avisarRetencaoDeBackup`.
3. `FALSE` ou `0` → continua ligado.
4. `false` → `handleGarbageCollector` não chama `fecharBackupsPendurados`, mas continua limpando sessões.
