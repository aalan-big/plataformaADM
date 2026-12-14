# Índice — aprendizados da migração (`_arquitetura`)

Leia este índice no início de toda tarefa que mexe na migração (skill `doc` §2, skill `strangler`): nginx, adaptador `legado-erp`, testes de contrato, schemas compartilhados, ordem das fases. Regra de manutenção: `@/rules/session-learnings.md` §4.

| Aprendizado | Área | Quando abrir |
|-------------|------|--------------|
| [O `apps/api` compilado não carrega `@startbig/schemas`: copie o schema e teste contra o original](./2026-12-02-schemas-do-legado-nao-carregam-no-apps-api.md) | legado-erp, build | Antes de validar uma rota antiga no `legado-erp` com um schema do legado |
| [Contratos com relógio real: semeie "hoje" a partir de uma âncora segura](./2026-12-03-contratos-com-relogio-real-perto-da-meia-noite.md) | testes de contrato | Antes de semear dados "de hoje" nos cenários de contrato de um módulo |

## Promovidos

| Tema | Onde está |
|------|-----------|
| _(nenhum)_ | — |
