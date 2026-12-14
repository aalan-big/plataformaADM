# Plataforma (`plataforma`) — Visão geral

> Descreve **o que existe hoje** (commit `981fa71`, levantado em 2026-11-30) e o **destino no Plano de Refatoração**. Mantido pelo time: o agente só propõe mudanças.

## 1. O que é

A infraestrutura comum do sistema novo, **sem regra de negócio**: configuração validada no boot, banco, eventos e outbox, agendador, HTTP (pipe Zod, envelope `{ data }`, filtro de erro, OpenAPI), segurança (guards), logs. Inclui também o que está fora do código da API mas sustenta a migração: **CI**, **nginx** e **PM2**.

## 2. Lugar no plano

| Campo | Valor |
|-------|-------|
| Camada | Infraestrutura (abaixo de todos os módulos; **não importa nada de `modulos/`**) |
| Fase da migração | **0 · Fundação** |
| Tabelas | só as de infraestrutura (outbox e filas do pg-boss) |

## 3. Onde está o código

| Parte | Hoje (legado) | Alvo |
|-------|---------------|------|
| Configuração | `core/config/secrets.ts` + 47 leituras soltas de `process.env` em 16 arquivos | `apps/api/src/plataforma/config/` (Zod no boot, objeto tipado) |
| Guards e decorators | `core/guards/` (auth, roles, modulo, erp-licenca), `core/decorators/` (`@Public`, `@Roles`, `@RequerModulo`) | `plataforma/seguranca/` (segurança declarada por rota; guard do ERP via `obterDireitos`) |
| Formato de erro | `core/filters/http-exception.filter.ts` | `plataforma/http/` (`{ erro: { codigo, mensagem, detalhes } }`) |
| Validação | 22 blocos `try/catch ZodError` e 6 cópias de `parseBody` | pipe Zod global (nestjs-zod) |
| Logs | `Logger` do Nest e `console` misturados | `plataforma/logs/` (pino, JSON) |
| Tarefas | `features/cron/` (`@Cron`, uma tarefa para cinco assuntos) | `plataforma/agendador/` (pg-boss) usado por cada módulo |
| Boot | `apps/server/src/main.ts` (Helmet, CORS, porta 3001) | `apps/api/src/main.ts` |
| Execução | `ts-node --transpile-only` | `dist/` compilado |
| CI | nenhum | `.github/workflows/` (tipos, fronteiras, testes, build, `npm audit`) |
| Roteamento | — | `infra/nginx/rotas.conf` (quem responde cada rota) |
| Processos | `ecosystem.config.js` (a VPS usa processos `api` e `web` próprios) | `infra/pm2.config.js` |
| Deploy | `npm run deploy` (`git pull` + `npm install` + `db push` + build + restart) | CI verde + `npm ci` + `prisma migrate deploy` |

## 4. Entregas da fase 0

| Entrega | Para quê |
|---------|----------|
| `X-ERP-Versao` registrado na API atual | Saber quem chama cada rota (portão A, risco R4) |
| Testes de contrato das rotas `/erp/*` | Base do `legado-erp` (risco R1) |
| Aviso de versão mínima | Poder um dia desligar as rotas antigas |
| Migração de base do legado + `migrate deploy` | Tirar o `db push` de produção (risco R7) |
| Esqueleto do `apps/api` + CI + dependency-cruiser | Onde os módulos vão nascer, com as fronteiras verificadas |
| Medição do legado (memória, CPU, p95) | Comparar antes de virar rotas (risco R8) |

## 5. Achados do code review ligados ao módulo

- **S3** chave privada RSA gerada e impressa no log quando falta a variável.
- **S5** cookie sem `secure` por padrão; **S6** sem `trust proxy` atrás de proxy reverso, todos os ERPs dividiriam o mesmo limite.
- **S7** 19 vulnerabilidades, versões `"*"`, `npm install` no deploy.
- `strict: false`, `--transpile-only`, `prisma db push`, nenhuma CI.
- `core/` dependendo de `features/` (guard do ERP).

## 6. Referências

Plano §5 (pré-requisitos), §7 (esqueleto e stack), §8 (operação) · `@/docs/_arquitetura/adr/ADR-003-STACK.md` · `@/rules/backend-architecture.md` §8 (decisões pendentes da fase 0).
