# `rules/` — Regras obrigatórias

Regras que o agente **sempre** segue. Diferente das skills (procedimentos que o agente usa quando a tarefa pede), as regras valem em qualquer tarefa que toque o escopo delas.

## Arquivos

| Regra | Escopo | Resumo |
|-------|--------|--------|
| [`backend-architecture.md`](./backend-architecture.md) | `apps/api/` (sistema novo) | Monólito modular: camadas entre módulos (Base → Núcleo → Negócio → Reação), `index.ts`, eventos, um schema por módulo, camadas dentro do módulo |
| [`legacy-server.md`](./legacy-server.md) | `apps/server/`, `packages/database/`, schema `public` | Legado congelado: só bug e segurança; mapa e armadilhas do legado |
| [`frontend-architecture.md`](./frontend-architecture.md) | `apps/web/src/` | Painel Next.js 16: `(painel)`/`(publico)`, repasse genérico, tipos do contrato, componentes pequenos |
| [`api-contract.md`](./api-contract.md) | Rotas `/v2`, rotas antigas do ERP, `packages/contratos`, consumo no painel | `{ data }`, `{ erro: { codigo, mensagem, detalhes } }`, status, `X-ERP-Versao`, contrato antigo intocável |
| [`strangler-migration.md`](./strangler-migration.md) | Migração de módulos, nginx, `legado-erp`, testes de contrato | Ordem das fases, portões, ciclo de cada módulo, definição de pronto, quando pausar |
| [`session-learnings.md`](./session-learnings.md) | Toda sessão | Quando e como registrar aprendizados em `docs/{módulo}/learn/` |

## Contrato

- Regra é **curta, verificável e sem ambiguidade**. Se não dá para dizer "cumpriu" ou "não cumpriu", ela não está pronta.
- Cada regra cita a **origem** (plano, ADR, spec, achado do code review ou trecho do `CLAUDE.md`) no cabeçalho.
- **Hierarquia:** a spec ativa vence as regras; as regras vencem o resumo do plano em `docs/_arquitetura/`. Em conflito, o agente para e pergunta. A regra é atualizada **na mesma tarefa** em que a decisão for tomada.
- Itens em "Decisões pendentes" de uma regra não são regra ainda: quem precisar deles pergunta ao usuário e, decidido, move o item para a seção certa.
- Regra nova ou alterada → rodar os cenários de `evals/` relacionados.
- Aprendizado de `docs/*/learn/` que vire padrão permanente pode ser promovido a regra (com aprovação do usuário).
- Exemplos de código dentro das regras levam comentários explicando cada linha importante (o usuário é iniciante).
