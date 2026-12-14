# Specs do Backup (`backup`) — plataformaADM

Migração do backup em nuvem (ERP → Cloudflare R2) do legado (`features/erp/erp-backup.*`, `features/backup/`, `common/storage/`, trechos do `features/cron/`) para `apps/api/src/modulos/backup/`, com as rotas antigas atendidas pelo `legado-erp`. Fase **1 · Backup**, o módulo modelo.

> **Revisão 1 (2026-12-01) — série escrita de uma vez (pedido do usuário):** as 9 specs foram escritas juntas, para revisão do usuário no fim, em vez de uma aprovada por vez (skill `spec` §2.5). Todas em **Backlog**.

## 1. Mapa das specs

| Spec | Arquivo | Lugar | Situação | O que entrega |
|------|---------|-------|----------|---------------|
| BKP-01 | [`SPEC-01-CONTRATO-BACKUP.md`](./completed/SPEC-01-CONTRATO-BACKUP.md) | Sistema novo (testes) | Concluída | 50 gravações das 7 rotas antigas (com LIC-05) |
| BKP-02 | [`SPEC-02-DOMINIO-BACKUP.md`](./completed/SPEC-02-DOMINIO-BACKUP.md) | Sistema novo | Concluída | Regras puras, portas e 13 casos de uso testados em memória |
| BKP-03 | [`SPEC-03-INFRA-V2-BACKUP.md`](./completed/SPEC-03-INFRA-V2-BACKUP.md) | Sistema novo | Concluída | SQL sobre o `public`, R2 e as 7 rotas `/v2` |
| BKP-04 | [`SPEC-04-TAREFAS-BACKUP.md`](./completed/SPEC-04-TAREFAS-BACKUP.md) | Sistema novo | Concluída | Tarefas no pg-boss, desligadas por padrão |
| BKP-05 | [`SPEC-05-LEGADO-ERP-BACKUP.md`](./completed/SPEC-05-LEGADO-ERP-BACKUP.md) | Sistema novo | Concluída | Rotas antigas no `legado-erp`, gravações verdes |
| BKP-06 | [`SPEC-06-CHAVE-TAREFAS-LEGADO-BACKUP.md`](./completed/SPEC-06-CHAVE-TAREFAS-LEGADO-BACKUP.md) | Legado | Concluída | `BACKUP_TAREFAS_NO_LEGADO` |
| BKP-07 | [`SPEC-07-VIRADA-BACKUP.md`](./SPEC-07-VIRADA-BACKUP.md) | Infra (usuário) | Backlog | Virada no nginx, volta e semana de observação |
| BKP-08 | [`SPEC-08-REMOCAO-LEGADO-BACKUP.md`](./SPEC-08-REMOCAO-LEGADO-BACKUP.md) | Legado | Backlog | Backup apagado do legado (menos o e-mail de retenção) |
| BKP-10 | [`SPEC-10-LOGS-DA-RESTAURACAO-BACKUP.md`](./completed/SPEC-10-LOGS-DA-RESTAURACAO-BACKUP.md) | Sistema novo | Concluída | Restauração registra "corrente com buraco" e "download emitido" no diário |
| BKP-09 | [`SPEC-09-SCHEMA-PROPRIO-BACKUP.md`](./SPEC-09-SCHEMA-PROPRIO-BACKUP.md) | Sistema novo | Backlog | Tabela em `backup.backups` com Prisma |

## 2. Dependências

```mermaid
graph TD
    PLAT1[Plataforma bloco 1 · PLAT-01..07] --> S02
    PLAT1 --> S01
    LIC05([LIC-05 na develop]) --> S01
    S01[01 · Gravações de contrato] --> S05
    S02[02 · Domínio e casos de uso] --> S03[03 · Infra e /v2]
    S03 --> S04[04 · Tarefas]
    S03 --> S05[05 · legado-erp]
    S06[06 · Chave no legado] --> S07
    S04 --> S07[07 · Virada]
    S05 --> S07
    PORTAO([Portão A · plataforma bloco 2]) --> S07
    S07 -->|7 dias estáveis| S08[08 · Remoção do legado]
    S08 --> S09[09 · Schema próprio]
    FASE2([Fase 2 · e-mail de retenção]) --> S09
```

As specs 02 a 04 andam sem a LIC-05 (já escritas com a regra dela). A 01 e a 05 precisam dela **na `develop`**. A 06 independe de tudo. A LIC-05 **não** é condição da virada ([ADR-003](../../docs/backup/adr/ADR-003-REPOSITORIO-E-UM-FORK-VIRADA-DEPOIS.md)); a BKP-07 espera o Portão A e a VPS.

## 3. Roteamento por tarefa

| Preciso... | Spec | Seção |
|------------|------|-------|
| Saber a mensagem exata de um erro | 02 | §6.3 |
| Entender a ordem das checagens do envio | 02 | §6.5 |
| Mudar quem pode fazer backup (status, trial) | 02 | §6.4 |
| Mexer no SQL da tabela `backups` | 03 | §6.1 |
| Mexer na leitura da licença ou no servidor atual | 03 | §6.2 |
| Mexer no R2 | 03 | §6.4 |
| Ligar ou desligar as tarefas | 04 | §6.2 |
| Entender por que uma rota antiga responde diferente | 05 | §4 |
| Virar ou desvirar o backup | 07 | §6.3 e §6.4 |

## 4. Roteamento por arquivo

| Arquivo | Spec |
|---------|------|
| `apps/api/src/modulos/backup/dominio/` | 02 |
| `apps/api/src/modulos/backup/aplicacao/` | 02 (e `tarefas/rotina-diaria.ts` na 04) |
| `apps/api/src/modulos/backup/infra/legado/`, `infra/armazenamento-r2.ts` | 03 |
| `apps/api/src/modulos/backup/infra/tarefas-agendadas.ts`, `infra/diario-pino.ts` | 04 |
| `apps/api/src/modulos/backup/http/`, `backup.module.ts`, `index.ts` | 03 |
| `apps/api/src/modulos/legado-erp/backup/`, `legado-erp.module.ts` | 05 |
| `apps/api/src/modulos/legado-erp/testes/contrato/backup/` | 01 (gravações), 05 (teste do adaptador) |
| `apps/server/src/features/cron/cron.service.ts` | 06, 08 |
| `infra/nginx/rotas.conf` (bloco do backup) | 07 |
| `apps/api/prisma/` | 09 |

## 5. Rotas

| Método e rota | Quem chama · segurança | Spec |
|---------------|------------------------|------|
| `GET /v2/erp/backups/status` | ERP · token + `X-ERP-Versao` | 03 §4.1 |
| `POST /v2/erp/backups/envios` | ERP · token + `X-ERP-Versao` | 03 §4.2 |
| `POST /v2/erp/backups/envios/{uploadId}/confirmar` | ERP · token + `X-ERP-Versao` | 03 §4.3 |
| `POST /v2/erp/backups/restauracoes` | ERP · token + `X-ERP-Versao` | 03 §4.4 |
| `GET /v2/backups` | Painel · admin | 03 §4.5 |
| `GET /v2/backups/{licencaId}/eventos` | Painel · admin | 03 §4.5 |
| `POST /v2/backups/{licencaId}/downloads` | Painel · admin | 03 §4.5 |
| `POST /erp/backup/url-upload` (via `legado-erp`) | ERP · token | 05 |
| `POST /erp/backup/confirmar` (via `legado-erp`) | ERP · token | 05 |
| `GET /erp/backup/status` (via `legado-erp`) | ERP · token | 05 |
| `POST /erp/backup/url-download` (via `legado-erp`) | ERP · token | 05 |
| `GET /backups`, `GET /backups/:licencaId/eventos`, `POST /backups/:licencaId/url-download` (via `legado-erp`) | Painel · admin | 05 |

### Telas do painel

Nenhuma mudança nesta série ([acordo](../../docs/backup/ACORDO.md) D-23).

## 6. Referências

- Acordo: [`docs/backup/ACORDO.md`](../../docs/backup/ACORDO.md)
- ADRs: [`ADR-001`](../../docs/backup/adr/ADR-001-CONSTRUIR-ANTES-DO-PORTAO-A.md), [`ADR-002`](../../docs/backup/adr/ADR-002-GRAVACOES-EM-TABELAS-DE-OUTROS-MODULOS.md)
- Série da plataforma: [`specs/plataforma/`](../plataforma/README.md)
- Contrato com o ERP: `docs/erp-portas-de-entrada-backup.md` e `docs/backup-plano-cadeia.md` (raiz do repositório)
