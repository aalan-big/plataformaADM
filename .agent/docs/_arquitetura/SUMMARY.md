# Migração — estado atual

> Reescrito (não acumulado) sempre que uma fase muda de situação, um módulo vira rota no nginx ou um portão é atravessado (skill `strangler` §7). O plano está em [`README.md`](./README.md).

_Última atualização: 2026-12-15 (fase 3: FIS-11 concluída, a produção do fiscal liga pela configuração; a ponte `/erp/fiscal/*` segue **desligada** e a virada espera só a verificação do roteiro, o ERP com a `uf` e os contratos verdes; cotas arquivadas)_

## Fase atual

**Fase 0 · Fundação — em andamento.** O bloco 1 ([PLAT-01 a PLAT-07](../../specs/plataforma/README.md)) está pronto: `apps/api` existe, com CI verde, sem receber tráfego. Do bloco 2, o legado registra as chamadas por rota e versão (PLAT-08), tem o aviso de versão mínima (PLAT-09) e migrações (PLAT-10), e a infra da VPS está pronta no repositório (PLAT-11: nginx por rota, PM2, deploy com CI verde). Falta a PLAT-12 (a partir de 2026-12-09) e o usuário aplicar os roteiros na VPS. A fase 1 (backup) está **em construção** antes do Portão A ([ADR-001 do backup](../backup/adr/ADR-001-CONSTRUIR-ANTES-DO-PORTAO-A.md)): 6 das [9 specs](../../specs/backup/README.md) prontas (construção completa: BKP-02, 03, 04 e 06 na `develop` pelo PR #4; BKP-01 e 05, com o `legado-erp` e 50 contratos verdes, no PR #6), sem nenhuma rota virada. A fase 3 (`fiscal`) teve a **construção antecipada aprovada** em 2026-12-12 ([ADR-001 do fiscal](../fiscal/adr/ADR-001-CONSTRUIR-ANTES-DAS-FASES-1-E-2.md)): só rotas `/v2` de admin em homologação, pela NotaBig; as [4 specs](../../specs/fiscal/README.md) estão **concluídas** (6 rotas `/v2/fiscal/*`, a tabela `fiscal.nota` e a base Prisma do `apps/api`, com a primeira migração dele); falta a verificação real em homologação, com o usuário.

## Situação por fase

| Fase | Módulo(s) | Situação | Rotas viradas no nginx | Observação |
|------|-----------|----------|------------------------|------------|
| 0 | `plataforma` | Série completa (PLAT-01 a PLAT-12); falta aplicar os roteiros na VPS (usuário) e o ERP mandar `X-ERP-Versao` | — | Pré-requisitos: `X-ERP-Versao`, testes de contrato, versão mínima, migrações no legado |
| Portão A | — | Fechado | — | |
| 1 | `backup` | Construção completa em `apps/api` (antes do Portão A, [ADR-001](../backup/adr/ADR-001-CONSTRUIR-ANTES-DO-PORTAO-A.md)): domínio, infra, 7 rotas `/v2`, tarefas (desligadas), chave no legado e as 7 rotas antigas no `legado-erp` com 50 contratos verdes. Faltam BKP-07 (virada), 08 e 09 | 0 | Módulo modelo. Virada exige Portão A, acesso à VPS e contratos verdes no CI (LIC-05 dispensada, [ADR-003](../backup/adr/ADR-003-REPOSITORIO-E-UM-FORK-VIRADA-DEPOIS.md)). BKP-10 (logs da restauração) concluída |
| 2 | `comunicacao` | Não iniciada | 0 | |
| 3 | `fiscal` | Construção antecipada aprovada ([ADR-001 do fiscal](../fiscal/adr/ADR-001-CONSTRUIR-ANTES-DAS-FASES-1-E-2.md), 2026-12-12): **em construção** desde 2026-12-12: 4 specs (FIS-01 a 04, NotaBig, só `/v2` de admin em homologação), as 4 concluídas (a FIS-01 criou a base Prisma do `apps/api`, que a backup SPEC-09 reaproveita; a FIS-04 tem a primeira migração dele, `fiscal.nota`). Falta a verificação real em homologação. **Ampliação aceita em 2026-12-14 ([ADR-002](../fiscal/adr/ADR-002-ROTAS-V2-DO-ERP-ANTES-DA-ORDEM.md)):** rotas `/v2/erp/fiscal/*` (interface do ERP) **construídas pela FIS-09 (concluída em 2026-12-14)**, ainda sem uso pelo ERP. **[ADR-003](../fiscal/adr/ADR-003-PONTE-LEGADO-ERP-DO-FISCAL-NFE-PELA-NOTABIG.md) (aceita em 2026-12-14): ponte `legado-erp` do fiscal construída pela FIS-13 (concluída em 2026-12-15)** — todo `/erp/fiscal/*` no formato antigo com a NotaBig por trás, sem repasse ao legado; **desligada**, com roteiro de virada em [`infra/nginx/README.md`](../../../infra/nginx/README.md); padrão comum em [`docs/erp-v2-padrao.md`](../../../docs/erp-v2-padrao.md) | 0 | Virar `/erp/fiscal/*`: portões revistos em 2026-12-15 ([ADR-003](../fiscal/adr/ADR-003-PONTE-LEGADO-ERP-DO-FISCAL-NFE-PELA-NOTABIG.md) Revisão 1): **FIS-11 concluída** (produção pela configuração), faltam a verificação do roteiro, o ERP com a `uf` e os contratos verdes; cotas (FIS-10) arquivadas. Dependência Prisma aprovada (FIS-01) |
| 4 | `identidade`, `catalogo` | Não iniciada | 0 | |
| 5 | `licenca` | Não iniciada | 0 | |
| 6 | `cobranca`, `parceiros` | Não iniciada | 0 | |
| Portão B | — | Fechado | — | |
| 7 | Desligar o legado | Não iniciada | — | |

## Pré-requisitos da fase 0

| Item | Situação |
|------|----------|
| ERP envia `X-ERP-Versao` e a API registra | API pronta (PLAT-08, ainda não publicada); falta o ERP desktop mandar o cabeçalho |
| Testes de contrato das rotas `/erp/*` gravados | Ferramenta pronta (PLAT-07); gravações por módulo, antes de cada virada ([ADR-004](./adr/ADR-004-CONTRATOS-DO-PORTAO-A-POR-MODULO.md)) |
| Aviso de versão mínima | Pronto (PLAT-09, ainda não publicado) |
| Migração de base do legado + `prisma migrate deploy` | Pronto (PLAT-10); em produção, depois do roteiro `docs/migracao-de-base-legado.md` |
| nginx por rota, PM2 com `api-nova`, deploy com CI verde | Pronto no repositório (PLAT-11); aplicar na VPS é do usuário |
| Esqueleto de `apps/api` (plataforma, CI, dependency-cruiser) | Pronto (PLAT-01 a PLAT-07), CI verde |

## Trabalho em andamento fora da migração

- Branch `fix/licenca-seguranca` (LIC-05; e `homologacao-render`): correções de segurança da licença no **legado** (revogação no guard, vagas, heartbeat autenticado, confirmação de cadastro). Integrada na `develop` (PR #3). Este repositório é um fork: ela **não** vai a produção daqui e não bloqueia a virada do backup ([ADR-003](../backup/adr/ADR-003-REPOSITORIO-E-UM-FORK-VIRADA-DEPOIS.md)).
- Branch `claude/wonderful-gates-97el7n`: reorganização de pastas do legado, sem mudar rotas. Não é a arquitetura-alvo (plano §2).

## Pendências conhecidas

- [ADR-004](./adr/ADR-004-CONTRATOS-DO-PORTAO-A-POR-MODULO.md) aceita em 2026-12-01: o item "testes de contrato" do Portão A é cumprido por módulo, antes da virada de cada um.
- P-01 e P-02 respondidos (2026-12-01) e aplicados na PLAT-11: nginx; `SERVER_URL` do painel = domínio público (o `deploy.sh` confere).
- Docker: adiado para a fase 7 ([ADR-005](./adr/ADR-005-DOCKER-DEPOIS-DO-LEGADO.md), Proposta).
- ERP desktop mandando `X-ERP-Versao`: checklist para o time do ERP em `docs/erp-cabecalho-versao.md` (entra na próxima versão do ERP).
- PLAT-12 (vulnerabilidades, legado e novo): lembrete agendado para 2026-12-09.
- ~~Registro das decisões em `docs/decisoes/`~~ — feito em 2026-12-03: [`docs/decisoes/README.md`](../../../docs/decisoes/README.md) é o índice; os textos continuam em `adr/` (sem cópia).
