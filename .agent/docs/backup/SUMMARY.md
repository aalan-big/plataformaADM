# Backup — Resumo da implementação

_Última atualização: 2026-12-03 (BKP-01 a BKP-06 e BKP-10; PR #6 mergeado; ADR-003)_

## Onde o módulo está

**Pronto para virar, esperando o Portão A** ([ADR-001](./adr/ADR-001-CONSTRUIR-ANTES-DO-PORTAO-A.md)). As 6 specs de construção estão concluídas: regras, banco, bucket, as 7 rotas `/v2`, as tarefas (desligadas) e as **7 rotas antigas atendidas pelo `legado-erp`**, com as 50 gravações de contrato verdes contra o legado e contra o adaptador. **Nenhuma rota virada**: o nginx ainda manda tudo para o legado.

## O que está pronto

| Área | Entrega | Spec |
|------|---------|------|
| Domínio | Ciclo semanal, direito ao backup (trial da LIC-05), servidor atual, decisão do envio, corrente, painel, 20 erros com o texto do legado | 02 |
| Aplicação | 6 portas; 8 casos de uso das rotas; 5 tarefas de limpeza com modo `simular` | 02 |
| Infra | SQL sobre `public.backups` e as tabelas da licença (ADR-002: grava `licencas."hwidServidor"` e `logs`); R2; relógio | 03 |
| API `/v2` | `GET /v2/erp/backups/status`, `POST /v2/erp/backups/envios`, `POST /v2/erp/backups/envios/{uploadId}/confirmar`, `POST /v2/erp/backups/restauracoes`, `GET /v2/backups`, `GET /v2/backups/{licencaId}/eventos`, `POST /v2/backups/{licencaId}/downloads` | 03 |
| Tarefas | `backup.fechar-envios-pendurados` (10 em 10 min) e `backup.rotina-diaria` (01:00), só com `BACKUP_TAREFAS_ATIVAS=true`; `npm run backup:simular --workspace=apps/api` | 04 |
| Legado | `BACKUP_TAREFAS_NO_LEGADO=false` desliga as 5 rotinas de backup do cron (o e-mail de retenção fica) | 06 |
| Contrato | 50 gravações das 7 rotas antigas (legado com a LIC-05 da `develop`), conferidas contra o legado | 01 |
| Rotas antigas | `legado-erp` atende `/erp/backup/*` e `/backups/*` como o legado; as 50 gravações passam contra ele | 05 |

## Arquivos principais

- `apps/api/src/modulos/backup/dominio/decidir-envio.ts` — a ordem das checagens do envio (a regra mais delicada)
- `apps/api/src/modulos/backup/dominio/erros.ts` — códigos e mensagens (cópia literal do legado)
- `apps/api/src/modulos/backup/aplicacao/solicitar-envio.ts` — o pedido de envio, do servidor atual até a URL assinada
- `apps/api/src/modulos/backup/infra/legado/backup-repositorio-sql.ts` — SQL de `public.backups` (datas em UTC)
- `apps/api/src/modulos/backup/infra/legado/licencas-do-backup-sql.ts` — o único arquivo que lê as tabelas da licença; troca na fase 5
- `apps/api/src/modulos/backup/infra/tarefas-agendadas.ts` — liga e desliga as tarefas no boot
- `apps/api/src/modulos/backup/backup.module.ts` — porta → implementação
- `apps/server/src/features/cron/cron.service.ts` — a chave `BACKUP_TAREFAS_NO_LEGADO`
- `apps/api/src/modulos/legado-erp/backup/` — os 2 controllers das rotas antigas e a cópia dos schemas do legado
- `apps/api/src/modulos/legado-erp/testes/contrato/backup/` — cenários, gravações (`*.json`) e os testes legado × adaptador

## Como usar / integrar

- `index.ts` exporta `BackupModule`, os 7 casos de uso das rotas (`ConsultarStatus`, `SolicitarEnvio`, `ConfirmarEnvio`, `SolicitarRestauracao`, `MontarPainel`, `ListarEventos`, `BaixarPeloSuporte`), os tipos das respostas e o `MaquinaNaoRevogadaGuard` — é o que o `legado-erp` usa nas rotas antigas (BKP-05).
- Nenhum evento publicado (acordo D-20).
- Configuração em `apps/api/.env`: `BACKUP_S3_*` (sem eles, as rotas respondem `503 BACKUP_NAO_CONFIGURADO`), `BACKUP_LIMITE_DIARIO` (padrão 4) e `BACKUP_TAREFAS_ATIVAS` (padrão `false`).
- Na virada (BKP-07): `BACKUP_TAREFAS_NO_LEGADO=false` no legado **e** `BACKUP_TAREFAS_ATIVAS=true` no `apps/api`, na mesma janela. Antes, rodar `backup:simular` para conferir o que seria apagado.

## Como retomar (sessão nova)

**Branch:** `feat/backup`. Um commit por spec. O usuário revisa os PRs para a `develop`.

**Próximas specs (todas bloqueadas):**

1. **BKP-07** — virada no nginx. **Parada até haver acesso à VPS** e o ERP enviar `X-ERP-Versao` (Portão A; PLAT-12 também). A LIC-05 deixou de ser condição ([ADR-003](./adr/ADR-003-REPOSITORIO-E-UM-FORK-VIRADA-DEPOIS.md): o repositório é um fork). O agente prepara o diff e o roteiro; quem vira é o usuário.
2. **BKP-08** — remover o backup do legado, depois de 7 dias estáveis.
3. **BKP-09** — schema próprio, depois da fase 2 (e-mail de retenção).

**Gravações de contrato:** regravar só com aprovação do usuário (`GRAVAR_CONTRATOS=1 npx vitest run --project integracao src/modulos/legado-erp/testes/contrato/backup`). Se a gravação não bater com o adaptador, corrija o adaptador ou o caso de uso, nunca a gravação.

**Ambiente:** instalar dependência com `npx -y npm@11.21.2 install ...` e comparar o lockfile; PostgreSQL de teste fora do scratchpad; SQL com data em tabela do legado usa `AT TIME ZONE 'UTC'`; o `apps/api` compilado não carrega `@startbig/schemas` (aprendizados em [`docs/_shared/learn/`](../_shared/learn/README.md) e [`docs/_arquitetura/learn/`](../_arquitetura/learn/README.md)).

**Preferências do usuário:** programador iniciante; todo código comentado em PT-BR. Perguntas em lotes pequenos, com 3 alternativas e uma recomendação. Desvio de spec, dependência nova ou mudança no legado fora da spec → perguntar antes.

## Pendências conhecidas

- ~~Logs da restauração~~ — resolvido na BKP-10 (2026-12-03): a restauração registra os dois eventos no diário (no legado eram log do Nest, não a tabela `logs`).
- **`docs/legado-erp/README.md`:** proposta ao usuário de marcar as rotas do backup como "atendidas pelo adaptador (BKP-05)".
- **Schemas copiados:** se o legado mudar um schema do backup, o teste `legado-erp/testes/esquemas-do-legado.test.ts` quebra; a cópia é atualizada junto.
- **Verificação ponta a ponta** (skill `verify`) com o nginx de teste fica para a BKP-07 (depende da PLAT-11).
- **`README.md` do módulo:** cita `features/backup` e `common/storage` como "hoje no legado"; continua certo até a BKP-08.
- Portão A (`X-ERP-Versao` no ERP desktop, PLAT-10, PLAT-11, PLAT-12) antes da virada (BKP-07).
- Limite de 5 GB por envio (acordo D-11), fora desta série. **Teste de recusa acima do limite feito** (`rotas-v2.test.ts`, casos 4b e 4c).
- **LIC-05 substituída pelo novo sistema** (decisão do usuário, 2026-12-08): as regras que o backup copiou da LIC-05 (trial da LIC-05, servidor atual) não somem com ela. Vão para o módulo `licenca` (fase 5). Até lá, `licencas-do-backup-sql.ts` continua sendo o único ponto que lê as tabelas da licença; a troca dele é o que a fase 5 precisa cobrir.
