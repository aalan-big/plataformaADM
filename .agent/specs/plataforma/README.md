# Specs da Plataforma (`plataforma`) — plataformaADM

A infraestrutura comum do sistema novo (`apps/api/src/plataforma/`) e os pré-requisitos da fase 0 (Portão A) no legado e na VPS. Fase **0 · Fundação**, em dois blocos ([acordo](../../docs/plataforma/ACORDO.md) D-01).

> **Revisão 1 (2026-12-01) — série escrita de uma vez (pedido do usuário):** o usuário aceitou todas as recomendações em bloco e pediu as 11 specs juntas, com revisão dele no fim, em vez de uma spec aprovada por vez (skill `spec` §2.5). Todas estão em **Backlog** aguardando essa revisão.

## 1. Mapa das specs

| Spec | Arquivo | Bloco | Lugar | Situação | O que entrega |
|------|---------|-------|-------|----------|---------------|
| PLAT-01 | [`SPEC-01-ESQUELETO-PLATAFORMA.md`](./completed/SPEC-01-ESQUELETO-PLATAFORMA.md) | 1 | Sistema novo | Concluída (2026-12-01) | `apps/api` compilando, config validada, logs JSON, Vitest |
| PLAT-02 | [`SPEC-02-BANCO-E-ERROS-PLATAFORMA.md`](./completed/SPEC-02-BANCO-E-ERROS-PLATAFORMA.md) | 1 | Sistema novo | Concluída (2026-12-01) | Pool `pg`, unidade de trabalho, `ErroDeNegocio`, banco descartável dos testes |
| PLAT-03 | [`SPEC-03-HTTP-PLATAFORMA.md`](./completed/SPEC-03-HTTP-PLATAFORMA.md) | 1 | Sistema novo | Concluída (2026-12-01) | `{ data }`, `{ erro }`, 422 em PT-BR, `@FormatoLegado()`, OpenAPI |
| PLAT-04 | [`SPEC-04-SEGURANCA-PLATAFORMA.md`](./completed/SPEC-04-SEGURANCA-PLATAFORMA.md) | 1 | Sistema novo | Concluída (2026-12-01) | Segurança por rota, `X-ERP-Versao`, limite, `/v2/saude` |
| PLAT-05 | [`SPEC-05-AGENDADOR-PLATAFORMA.md`](./completed/SPEC-05-AGENDADOR-PLATAFORMA.md) | 1 | Sistema novo | Concluída (2026-12-01) | Tarefas agendadas com execução única (pg-boss) |
| PLAT-06 | [`SPEC-06-FRONTEIRAS-E-CI-PLATAFORMA.md`](./completed/SPEC-06-FRONTEIRAS-E-CI-PLATAFORMA.md) | 1 | Sistema novo + CI | Concluída (2026-12-01) | dependency-cruiser e workflow do GitHub |
| PLAT-07 | [`SPEC-07-GRAVADOR-DE-CONTRATOS-PLATAFORMA.md`](./completed/SPEC-07-GRAVADOR-DE-CONTRATOS-PLATAFORMA.md) | 1 | Sistema novo (testes) | Concluída (2026-12-01) | Gravar e conferir respostas do legado |
| PLAT-08 | [`SPEC-08-REGISTRO-DE-CHAMADAS-LEGADO-PLATAFORMA.md`](./completed/SPEC-08-REGISTRO-DE-CHAMADAS-LEGADO-PLATAFORMA.md) | 2 | Legado + infra | Concluída (2026-12-01) | Linha JSON por chamada; relatório por rota e versão |
| PLAT-09 | [`SPEC-09-VERSAO-MINIMA-LEGADO-PLATAFORMA.md`](./completed/SPEC-09-VERSAO-MINIMA-LEGADO-PLATAFORMA.md) | 2 | Legado | Concluída (2026-12-01) | `426 ERP_DESATUALIZADO` |
| PLAT-10 | [`SPEC-10-MIGRACAO-DE-BASE-LEGADO-PLATAFORMA.md`](./completed/SPEC-10-MIGRACAO-DE-BASE-LEGADO-PLATAFORMA.md) | 2 | Legado (Prisma) | Concluída (2026-12-01) | Fim do `db push` |
| PLAT-11 | [`SPEC-11-INFRA-PRODUCAO-PLATAFORMA.md`](./completed/SPEC-11-INFRA-PRODUCAO-PLATAFORMA.md) | 2 | Infra | Concluída (2026-12-02) | nginx, PM2 e deploy com CI verde |
| PLAT-12 | [`SPEC-12-ATUALIZACAO-DE-SEGURANCA-PLATAFORMA.md`](./completed/SPEC-12-ATUALIZACAO-DE-SEGURANCA-PLATAFORMA.md) | 2 | Legado + sistema novo | Concluída (2026-12-09) | Vulnerabilidades do `npm audit` corrigidas nos dois lados; audit bloqueante no CI (a partir de 2026-12-09) |

## 2. Dependências

```mermaid
graph TD
    P01[PLAT-01 · Esqueleto] --> P02[PLAT-02 · Banco e erros]
    P02 --> P03[PLAT-03 · HTTP]
    P03 --> P04[PLAT-04 · Segurança]
    P02 --> P05[PLAT-05 · Agendador]
    P02 --> P07[PLAT-07 · Gravador de contratos]
    P04 --> P06[PLAT-06 · Fronteiras e CI]
    P05 --> P06
    P08[PLAT-08 · Registro de chamadas] --> P09[PLAT-09 · Versão mínima]
    P10[PLAT-10 · Migração de base] --> P11[PLAT-11 · nginx, PM2, deploy]
    P06 --> P11
    LIC05([LIC-05 no main]) --> P10
    P06 --> P12[PLAT-12 · Segurança das dependências]
```

O bloco 2 independe do bloco 1 (exceto a PLAT-11) e pode andar em paralelo. A ordem dentro de cada bloco segue o diagrama. Detalhes no [roteiro](./ROTEIRO-IMPLEMENTACAO.md).

## 3. Roteamento por tarefa

| Preciso... | Spec | Seção |
|------------|------|-------|
| Ler uma variável de ambiente nova | PLAT-01 | §6.3 |
| Escrever um log | PLAT-01 | §6.4 |
| Fazer consultas numa transação | PLAT-02 | §6.3 |
| Criar um erro de negócio | PLAT-02 | §6.1 |
| Saber o status HTTP de um erro | PLAT-03 | §6.1 |
| Responder no formato antigo | PLAT-03 | §6.5 |
| Declarar quem pode chamar uma rota | PLAT-04 | §6.1 |
| Agendar uma tarefa | PLAT-05 | §6.1 |
| Entender por que o build quebrou numa fronteira | PLAT-06 | §6.1 |
| Gravar o contrato de uma rota antiga | PLAT-07 | §6.5 |
| Ver quem chama uma rota e com que versão | PLAT-08 | §6.2 |
| Virar ou desvirar uma rota no nginx | PLAT-11 | §6.1 |

## 4. Roteamento por arquivo

| Arquivo | Spec |
|---------|------|
| `apps/api/package.json`, `tsconfig*.json`, `vitest.config.ts`, `src/main.ts`, `src/app.module.ts` | PLAT-01 (e acréscimos nas seguintes) |
| `apps/api/src/plataforma/config/`, `plataforma/logs/` | PLAT-01 |
| `apps/api/src/plataforma/banco/`, `plataforma/erros/`, `apps/api/testes/apoio/` | PLAT-02 |
| `apps/api/src/plataforma/http/`, `src/gerar-openapi.ts`, `openapi.json` | PLAT-03 |
| `apps/api/src/plataforma/seguranca/`, `plataforma/saude/` | PLAT-04 |
| `apps/api/src/plataforma/agendador/` | PLAT-05 |
| `apps/api/.dependency-cruiser.cjs`, `.github/workflows/api.yml` | PLAT-06 |
| `apps/api/testes/contrato/` | PLAT-07 |
| `apps/server/src/core/middleware/`, `infra/relatorios/` | PLAT-08, PLAT-09 |
| `prisma.config.ts`, `prisma/migrations/` (base) | PLAT-10 |
| `infra/nginx/`, `infra/pm2.config.js`, `infra/deploy.sh` | PLAT-11 |

## 5. Rotas

| Método e rota | Quem chama · segurança | Spec |
|---------------|------------------------|------|
| `GET /v2/saude` | nginx, PM2, monitoramento · pública | PLAT-04 §4.1 |

## 6. Referências

- Acordo: [`docs/plataforma/ACORDO.md`](../../docs/plataforma/ACORDO.md)
- ADR do portão: [`ADR-004`](../../docs/_arquitetura/adr/ADR-004-CONTRATOS-DO-PORTAO-A-POR-MODULO.md) (Aceita)
- Plano: [`docs/_arquitetura/README.md`](../../docs/_arquitetura/README.md)
- Série que depende desta: [`specs/backup/`](../backup/README.md)
