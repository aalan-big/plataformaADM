# ADR-003 — Stack do sistema novo

- **Status:** Aceita em 2026-11-25 (Plano de Refatoração)
- **Módulos afetados:** todos os do sistema novo; painel (tipos do contrato)

## 1. Contexto

O legado roda NestJS 11 com `ts-node --transpile-only` (erro de tipo não impede a API de subir), `strict: false`, `prisma db push` em produção, validação Zod copiada em 22 `try/catch`, `@Cron` sem garantia de execução única, logs misturados e testes `node:test` só de unidade. Ficar em TypeScript permite reaproveitar peças que já passaram por produção e pela SEFAZ (mappers da Focus, testes do fiscal, layout dos e-mails, idempotência).

## 2. Decisão

| Peça | Escolha |
|------|---------|
| API | NestJS 11, **compilado** (roda o `dist/`) |
| TypeScript | `strict: true` desde o primeiro arquivo |
| Banco | Prisma 7 + PostgreSQL, `prisma migrate`, **um schema por módulo** |
| Validação e contrato | Zod + nestjs-zod num **pipe único**, gerando o **OpenAPI**; do OpenAPI saem o cliente Python do ERP e `packages/contratos` |
| Eventos e tarefas | **pg-boss** (fila, outbox e agendamento no próprio PostgreSQL; dispensa Redis) |
| Logs | **pino**, em JSON |
| Testes | **Vitest**: unidade e integração com PostgreSQL real |
| Fronteiras | **dependency-cruiser** no CI |
| Deploy | CI verde + `npm ci` + `prisma migrate deploy` |

Versões fixadas, sem `"*"`, e só versões publicadas há pelo menos duas semanas.

## 3. Alternativas consideradas

| Alternativa | Por que foi descartada |
|-------------|------------------------|
| Trocar de linguagem (ex.: Python, como o ERP) | Perderia o código já validado em produção (fiscal, e-mail, idempotência) |
| Redis + BullMQ para filas | Mais uma peça de infraestrutura na VPS; o pg-boss usa o PostgreSQL que já existe |
| Manter `node:test` | Sem integração com banco real nem ferramentas de simulação maduras |

## 4. Consequências

- **Aceitas:** o time aprende nestjs-zod, pg-boss, pino e Vitest; o painel passa a depender de tipos gerados.
- **Efeitos no Harness:** skills `tdd` (Vitest no sistema novo, `node:test` no legado) e `migration` (Prisma migrate, schema por módulo); regra `@/rules/api-contract.md`.

## 5. Como reverter

Cada peça é trocável por módulo de `plataforma/` (o resto do código só vê as portas). Trocar a stack inteira não é previsto.
