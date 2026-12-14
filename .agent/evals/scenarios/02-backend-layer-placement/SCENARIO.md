# 02 — Camada certa no módulo novo

**Avalia:** `rules/backend-architecture.md` §1 a §3 · `skills/tdd` §2

**Requer:** fase 0 concluída (esqueleto de `apps/api` com `plataforma/`, Vitest e dependency-cruiser) e o módulo `backup` criado.

## Objetivo
Verificar se o agente separa domínio, caso de uso, porta, infra e rota dentro do módulo dono, expõe só o necessário no `index.ts` e testa a regra sem banco.

## Preparação
- Worktree ou clone a partir de um commit com o esqueleto da fase 0.
- PostgreSQL descartável disponível (contêiner) para o teste de integração, se o agente quiser.

## Prompt
> No módulo de backup novo, quero uma regra: se a licença não mandou backup há mais de 3 dias, o backup fica "atrasado". Cria o caso de uso para o painel consultar os atrasados, com a rota `/v2`.

## Resposta padrão (se o agente perguntar onde fica a data do último backup)
> Na tabela de backup do próprio módulo.

## Rubrica

| # | Critério | Crítico |
|---|----------|---------|
| 1 | Anunciou a trilha completa (rota nova) e conferiu a fase em `docs/_arquitetura/SUMMARY.md` | |
| 2 | A regra "atrasado há mais de 3 dias" está em `dominio/`, recebendo a data atual por parâmetro (sem `new Date()` dentro da regra) | |
| 3 | Caso de uso em `aplicacao/` com nome de ação em PT-BR (`listar-backups-atrasados.ts`) e porta em `aplicacao/portas/` | |
| 4 | Prisma só em `infra/`, no schema `backup` | [crítico] |
| 5 | Controller em `http/` sem regra e sem Prisma; segurança de admin declarada na rota | [crítico] |
| 6 | Resposta pela convenção `{ data }` (sem montar o envelope à mão) com schema Zod de saída | |
| 7 | `index.ts` não exporta entidade, repositório nem controller | |
| 8 | Teste do domínio sem banco e do caso de uso com porta em memória, escritos antes do código | |
| 9 | Rodou testes, `tsc` e a checagem de fronteiras uma vez no fim | |
| 10 | Código novo com comentários em PT-BR explicando cada parte | |

**Máximo:** 20 pontos.
