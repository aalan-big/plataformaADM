# Backup 08 — Remover o backup do legado

| Campo        | Valor |
|--------------|-------|
| Status       | Backlog |
| Lugar        | Legado (`apps/server`, `packages/database`, `scripts/`, `package.json` da raiz) |
| Fase         | 1 · Backup |
| Dependências | SPEC-07 + **7 dias** de observação sem sinal de volta, confirmados pelo usuário |
| Bloqueia     | SPEC-09 |
| Referência   | [acordo](../../docs/backup/ACORDO.md) D-20, D-22; skill `strangler` §6.3; regra `strangler-migration` §6 ("nunca apagar antes da observação") |

## 1. Objetivo

Apagar do legado o código de backup que o sistema novo já atende, para não existirem duas versões da regra. Fica só o que ainda é usado: o aviso de retenção por e-mail (até a fase 2) e os schemas Zod que o adaptador usa (até a fase 7).

## 2. Escopo

**Dentro:** controllers, services e módulo do backup do legado; trechos de backup do `features/cron` (menos o aviso); `common/storage`; funções do `backup.repository.ts` sem uso; scripts que dependem do `StorageService`; scripts da raiz que chamam esses arquivos.

**Fora (fica):**

| Fica | Por quê |
|------|---------|
| `avisarRetencaoDeBackup` + `findLicencasParaAvisoDeRetencao` + `enviarAvisoRetencaoBackup` | E-mail de retenção até a fase 2 (acordo D-20) |
| `packages/schemas/src/backup/` | O `legado-erp` valida com ele (regra 8 da PLAT-06) até a fase 7 |
| Model `Backup` no `prisma/schema.prisma` e a tabela | O sistema novo grava nela até a SPEC-09 |
| `scripts/checar-elos-backup.ts`, `limpar-backups-para-cadeia.ts`, `sincronizar-inventario-backup.ts` | Leem a tabela por Prisma; revistos na SPEC-09 |
| Telas `apps/web/src/app/backups/` e o repasse `api/backups/` | O painel continua chamando `/backups` (acordo D-23) |

## 3. Arquivos afetados

| Arquivo | Ação |
|---------|------|
| `apps/server/src/features/backup/` (controller, module, service) | remover |
| `apps/server/src/features/erp/erp-backup.controller.ts`, `erp-backup.service.ts` | remover |
| `apps/server/src/features/erp/erp.module.ts` | alterar: tirar `ErpBackupController` e `ErpBackupService` |
| `apps/server/src/app.module.ts` | alterar: tirar `BackupModule` e `StorageModule` |
| `apps/server/src/common/storage/` | remover |
| `apps/server/src/features/cron/cron.service.ts` | alterar: tirar as 5 rotinas, a chave da SPEC-06, o `StorageService` e as constantes de backup, menos `RETENCAO_BACKUP_DIAS` e `DIAS_AVISO_RETENCAO` (usadas pelo aviso) |
| `packages/database/src/repositories/backup.repository.ts` | alterar: manter só `findLicencasParaAvisoDeRetencao` (e o que ela usar) |
| `scripts/testar-backup-r2.ts`, `scripts/simular-limpeza-backup.ts` | remover (substituídos por `backup:simular` do `apps/api`, SPEC-04) |
| `package.json` (raiz) | alterar: tirar `test:r2` e `backup:simular`; manter `backup:testar-email` |
| `apps/server/.env.example` | alterar: tirar `BACKUP_S3_*`, `BACKUP_LIMITE_DIARIO` e `BACKUP_TAREFAS_NO_LEGADO` |
| `apps/server/src/core/config/secrets.ts` | alterar: tirar o aviso de `BACKUP_S3_*` |
| `apps/server/test/licenca/backup-trial.test.ts`, `revogacao-backup.test.ts` (vindos da LIC-05) | alterar: tirar os casos que chamam o `ErpBackupService` (cobertos pelas gravações da SPEC-01); manter os do guard |
| `apps/server/package.json` | alterar: tirar `@aws-sdk/*` se nada mais usar |

## 4. Contrato da API

Nenhum: as rotas já são atendidas pelo sistema novo desde a SPEC-07. As rotas `/erp/backup/*` e `/backups/*` deixam de **existir** no processo `api`; se o nginx algum dia voltar a mandar essas rotas para o legado, elas dão 404, por isso esta spec **acaba com a volta da SPEC-07 §6.4**. A partir daqui, um problema no backup se resolve no sistema novo.

## 5. Dados e eventos

Nenhum.

## 6. Especificação técnica

1. Antes de apagar cada arquivo: `grep -rn "<nome do arquivo ou símbolo>" apps packages scripts prisma` e só apagar se o único uso for outro arquivo que também sai.
2. Remover em commits pequenos na mesma branch (um por pasta), cada um com `npm test --workspace=apps/server` e `npx tsc --noEmit -p apps/server/tsconfig.json` verdes.
3. Avisar o usuário, antes de começar, de que a volta da SPEC-07 deixa de existir (§4).

## 7. Decisões desta spec

1. A volta pelo nginx termina aqui (§4). Por isso a spec só começa com a confirmação explícita do usuário depois dos 7 dias.

## 8. Ajustes em outras specs

- **SPEC-07** — nota de revisão: "Depois da SPEC-08, a volta pelo nginx não existe mais."

## 9. Critérios de aceite

- [ ] Nenhuma referência a `StorageService`, `ErpBackupService`, `BackupService` ou `backup.module` no legado (`grep`)
- [ ] O aviso de retenção por e-mail continua rodando (teste do cron)
- [ ] `npm test --workspace=apps/server` e `tsc --noEmit` do legado passam
- [ ] O CI do `apps/api` continua verde (o `legado-erp` ainda importa `@startbig/schemas`)
- [ ] O teste "legado confere" da SPEC-01 é desligado **com motivo** (o legado não tem mais o código); as gravações continuam valendo para o adaptador

## 10. Casos de teste

1. Teste do cron do legado: `handleDailyJobs` chama `avisarRetencaoDeBackup` e nenhuma rotina de bucket.
2. `npm test --workspace=apps/api` com as 50 gravações verdes contra o adaptador.
