# Registro das decisões de arquitetura

O Plano de Refatoração (§7) pede um lugar onde ficam as decisões do projeto. Este arquivo é esse lugar: um **índice**. Os textos das decisões **não são copiados para cá**. Eles ficam ao lado do módulo a que pertencem, em `.agent/docs/<módulo>/adr/`, e cada linha abaixo aponta para o arquivo original. Assim existe uma cópia só de cada decisão, e ela nunca fica desatualizada.

> **ADR** (Architecture Decision Record) é um documento curto que registra uma decisão: o contexto, o que foi decidido, as alternativas descartadas, as consequências e como desfazer.

## Decisões da arquitetura (valem para o projeto todo)

| ADR | Decisão | Status |
|-----|---------|--------|
| [ADR-001](../../.agent/docs/_arquitetura/adr/ADR-001-STRANGLER-FIG.md) | Substituição gradual (Strangler Fig) com adaptador para o ERP antigo | Aceita (2026-11-25) |
| [ADR-002](../../.agent/docs/_arquitetura/adr/ADR-002-MONOLITO-MODULAR.md) | Monólito modular com fronteiras verificadas no CI | Aceita (2026-11-25) |
| [ADR-003](../../.agent/docs/fiscal/adr/ADR-003-PONTE-LEGADO-ERP-DO-FISCAL-NFE-PELA-NOTABIG.md) | Todo `/erp/fiscal/*` passa para a plataforma nova: só NF-e, pela NotaBig, sem a Focus; NFC-e e NFS-e viram 501; exceção de escrita na ficha; virada só depois da FIS-10, 11 e 12 | **Proposta** (2026-12-14) |
| [ADR-004](../../.agent/docs/_arquitetura/adr/ADR-004-CONTRATOS-DO-PORTAO-A-POR-MODULO.md) | Testes de contrato do Portão A cumpridos por módulo | Aceita (2026-12-01) |
| [ADR-005](../../.agent/docs/_arquitetura/adr/ADR-005-DOCKER-DEPOIS-DO-LEGADO.md) | Docker: avaliar depois que o legado sair | Proposta (2026-12-01) |
| [ADR-006](../../.agent/docs/_arquitetura/adr/ADR-006-MIGRACOES-ANTIGAS-ARQUIVADAS.md) | Migrações antigas do legado arquivadas; histórico recomeça numa base única | Aceita (2026-12-01) |

## Decisões por módulo

### `backup`

| ADR | Decisão | Status |
|-----|---------|--------|
| [ADR-001](../../.agent/docs/backup/adr/ADR-001-CONSTRUIR-ANTES-DO-PORTAO-A.md) | O código é construído antes do Portão A; a virada espera o portão | Aceita (2026-12-01) |
| [ADR-002](../../.agent/docs/backup/adr/ADR-002-GRAVACOES-EM-TABELAS-DE-OUTROS-MODULOS.md) | Durante a transição, grava em duas tabelas de outros módulos | Aceita (2026-12-01) |

> O ADR-003 do backup (o repositório é um fork, a LIC-05 deixa de ser condição e a virada espera a VPS) está na branch `feat/backup`. Entra neste índice quando essa branch chegar à `develop`.

### `fiscal`

| ADR | Decisão | Status |
|-----|---------|--------|
| [ADR-001](../../.agent/docs/fiscal/adr/ADR-001-CONSTRUIR-ANTES-DAS-FASES-1-E-2.md) | O código é construído antes das fases 1 e 2 prontas (só `/v2` de admin, em homologação); ligar o ERP espera a ordem | Aceita (2026-12-12) |
| [ADR-002](../../.agent/docs/fiscal/adr/ADR-002-ROTAS-V2-DO-ERP-ANTES-DA-ORDEM.md) | O fiscal ganha rotas `/v2/erp/fiscal/*` (interface do ERP, só NF-e, NotaBig, homologação), sem virada e sem o ERP chamar | Aceita (2026-12-14) |
| [ADR-003](../../.agent/docs/fiscal/adr/ADR-003-PONTE-LEGADO-ERP-DO-FISCAL-NFE-PELA-NOTABIG.md) | Ponte `legado-erp` da NF-e: as rotas antigas emitem pela NotaBig, provedor por loja (`FOCUS` repassa ao legado), só homologação; NFC-e e NFS-e ficam no legado | **Proposta** (2026-12-14) |

### Outros módulos

Ainda sem ADR própria: `plataforma`, `comunicacao`, `identidade`, `catalogo`, `licenca`, `cobranca`, `parceiros`, `auditoria`, `legado-erp` e `painel`.

## Como registrar uma decisão nova

1. Copie `.agent/docs/_modelo/adr/ADR-000-MODELO.md` para `.agent/docs/<módulo>/adr/ADR-NNN-TITULO.md` (NNN é o próximo número **daquele módulo**).
2. Preencha contexto, decisão, alternativas, consequências e como reverter.
3. Adicione uma linha na tabela do módulo, aqui neste arquivo.
4. Uma decisão que muda uma premissa do Plano de Refatoração vai em `_arquitetura/adr/`, na tabela do topo.
