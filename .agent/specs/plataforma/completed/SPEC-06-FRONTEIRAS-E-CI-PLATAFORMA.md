# Plataforma 06 — Regras de fronteira e CI

| Campo        | Valor |
|--------------|-------|
| Status       | Concluída (2026-12-01) |
| Lugar        | Sistema novo (`apps/api`) + GitHub Actions |
| Fase         | 0 · Fundação — bloco 1 |
| Dependências | PLAT-01 a PLAT-05 |
| Bloqueia     | PLAT-11; backup SPEC-07 (a virada exige CI verde) |
| Referência   | [acordo](../../../docs/plataforma/ACORDO.md) D-07, D-21, D-22; regra `backend-architecture` §2 e §3; risco R3 |

> **Revisão 1 (2026-12-01) — implementação:**
> - `npm audit` no CI como **aviso** (`continue-on-error`), **decisão do usuário**: as 6 vulnerabilidades encontradas estão em pacotes que o legado também usa, e a correção do `multer` (Nest 11.2.12) só passa na regra das duas semanas em 2026-12-09. A correção conjunta virou a **PLAT-12**; o audit verde entrou no checklist da virada do backup.
> - `dependency-cruiser` fixado em **18.7.1**: a 18.7.2 subiria o `semver` que o legado usa em produção (pelo `jsonwebtoken`). A 18.7.1 ainda sobe `acorn` (usado pelo `ts-node` do legado, no modo interativo) e `enhanced-resolve` (build do Tailwind do painel), sem efeito em respostas da API.
> - As regras valem só para arquivos de `src/`, e o cruiser não entra em `packages/database`, `packages/schemas` e `packages/ui`: sem isso, o import permitido de `@startbig/schemas` pelo `legado-erp` traria violações de dentro do pacote do legado.
> - O miniprojeto tem a própria `.dependency-cruiser.cjs` (as mesmas regras, outra pasta base) e o teste chama o executável direto: o `npx` dentro de um workspace roda a partir de `apps/api` e analisaria o `src/` de verdade.
> - `AGENT.md` §6.1 lista `fronteiras` e `openapi:conferir`; `CLAUDE.md` descreve o CI.
> - CI verificado no GitHub: execução `46765080794`, todos os passos verdes.

## 1. Objetivo

Fazer o build **quebrar** quando alguém atravessa uma fronteira (um módulo importando o que não deve) e rodar tipos, fronteiras, OpenAPI, testes e build a cada push. É o que mantém o monólito modular modular (plano, conclusão).

## 2. Escopo

**Dentro:** `.dependency-cruiser.cjs` com as oito regras de D-21; script `fronteiras`; workflow `.github/workflows/api.yml`; testes das próprias regras.

**Fora:** CI do legado e do painel (D-22); deploy automático (D-29).

## 3. Arquivos afetados

| Arquivo | Ação | O quê |
|---------|------|-------|
| `apps/api/package.json` | alterar | `dependency-cruiser` 18.7.2 (dev); script `fronteiras` |
| `apps/api/.dependency-cruiser.cjs` | criar | As regras (§6.1) |
| `apps/api/testes/fronteiras/` | criar | Mini-projeto com imports proibidos, usado pelo teste (§10) |
| `apps/api/testes/fronteiras.test.ts` | criar | Roda o cruiser no mini-projeto e confere cada violação |
| `.github/workflows/api.yml` | criar | Pipeline (§6.2) |
| `CLAUDE.md` | alterar | Seção "Deploy (hoje)": "Há CI para `apps/api`" |
| `.agent/AGENT.md` | alterar | §6.1: script `deps:check` passa a se chamar `fronteiras` |

## 4. Contrato da API

Nenhum.

## 5. Dados e eventos

Nenhum. O CI sobe um `postgres:16` descartável.

## 6. Especificação técnica

### 6.1. Regras (`.dependency-cruiser.cjs`)

Camadas dos módulos (regra `backend-architecture` §2): **base** = `identidade`, `catalogo`; **nucleo** = `licenca`; **negocio** = `fiscal`, `backup`, `cobranca`, `parceiros`; **reacao** = `comunicacao`, `auditoria`; **fora** = `legado-erp`.

| # | Nome da regra | Proíbe |
|---|---------------|--------|
| 1 | `so-pelo-index` | Importar arquivo de **outro** módulo que não seja o `index.ts` dele |
| 2 | `camada-acima` | Importar módulo de camada **igual ou abaixo** (ex.: `backup` → `cobranca`; `licenca` → `backup`) |
| 3 | `plataforma-nao-conhece-modulos` | `src/plataforma/**` importar `src/modulos/**` |
| 4 | `dominio-puro` | `modulos/*/dominio/**` importar qualquer coisa fora do próprio `dominio/`, exceto `src/plataforma/erros/erro-de-negocio.ts` (inclui pacotes do `node_modules`) |
| 5 | `aplicacao-sem-infra` | `modulos/*/aplicacao/**` importar `infra/` ou `http/` (de qualquer módulo), ou `src/plataforma/**` exceto `erros/erro-de-negocio.ts` e `banco/unidade-de-trabalho.ts` (quem registra tarefas no agendador é a `infra` do módulo) |
| 6 | `ninguem-importa-legado-erp` | Qualquer arquivo fora de `modulos/legado-erp/**` e de `src/app.module.ts` importar `modulos/legado-erp/**` |
| 7 | `sem-codigo-do-legado` | Importar `apps/server/**` ou `@startbig/database` |
| 8 | `schemas-do-legado-so-no-adaptador` | Importar `@startbig/schemas` fora de `modulos/legado-erp/**` |

Mais duas regras do próprio dependency-cruiser: `no-circular` (sem ciclos) e `not-to-unresolvable` (sem import quebrado). Todas com `severity: 'error'`.

```js
// Trecho comentado de uma regra. "from" = quem importa; "to" = o que é importado.
{
  name: 'dominio-puro',
  comment: 'O domínio é regra pura: não conhece Nest, banco, HTTP nem outro módulo (acordo D-07).',
  severity: 'error',
  from: { path: '^src/modulos/([^/]+)/dominio/' },
  to: {
    // Tudo que NÃO for o próprio domínio nem o arquivo de erro da plataforma é proibido.
    pathNot: ['^src/modulos/$1/dominio/', '^src/plataforma/erros/erro-de-negocio\\.ts$'],
  },
},
```

Os testes (`**/testes/**`) seguem as mesmas regras, com uma exceção: podem importar arquivos internos do **próprio** módulo (para testar a camada).

**Nunca** acrescentar exceção a estas regras sem ADR aprovada (regra `backend-architecture` §2.6).

### 6.2. Workflow (`.github/workflows/api.yml`)

```yaml
# Roda a cada push e pull request que mexa no sistema novo ou no que ele usa.
name: api
on:
  push:
    paths: ['apps/api/**', 'packages/**', 'prisma/**', '.github/workflows/api.yml', 'package-lock.json']
  pull_request:
    paths: ['apps/api/**', 'packages/**', 'prisma/**', '.github/workflows/api.yml', 'package-lock.json']

jobs:
  api:
    runs-on: ubuntu-24.04
    services:
      postgres:                       # banco descartável, só para os testes de integração
        image: postgres:16
        env: { POSTGRES_PASSWORD: teste }
        ports: ['5432:5432']
        options: >-
          --health-cmd "pg_isready -U postgres" --health-interval 5s --health-retries 10
    env:
      TESTE_DATABASE_URL: postgresql://postgres:teste@localhost:5432/postgres
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with: { node-version: '22.12', cache: npm }
      - run: npm ci                                   # instala exatamente o package-lock
      - run: npx prisma generate                      # o legado e os testes de contrato usam o client
      - run: npm run typecheck --workspace=apps/api
      - run: npm run fronteiras --workspace=apps/api
      - run: npm run openapi:conferir --workspace=apps/api
      - run: npm test --workspace=apps/api
      - run: npm run build --workspace=apps/api
      - run: npm audit --workspace=apps/api --omit=dev --audit-level=high
```

- O `TESTE_DATABASE_URL` usa host `localhost`, aceito pelo guarda da PLAT-02.
- As versões das *actions* (`@v4`) e do Node ficam fixas.
- Os testes de contrato que dependem de gravações ainda não feitas são marcados como pendentes **com o motivo** (`it.todo`), nunca pulados em silêncio.

## 7. Decisões desta spec

1. O script se chama `fronteiras` (não `deps:check`, como o `AGENT.md` §6.1 previa). O `AGENT.md` é ajustado.
2. O audit olha só as dependências de produção do `apps/api`, com corte em `high` (D-22).

## 8. Ajustes em outras specs

Nenhum.

## 9. Critérios de aceite

- [x] `npm run fronteiras --workspace=apps/api` passa no código das PLAT-01 a PLAT-05
- [x] O teste da §10 prova que cada uma das 8 regras quebra com um import proibido
- [x] O workflow roda num push da branch e fica verde
- [x] `CLAUDE.md` e `AGENT.md` atualizados

## 10. Casos de teste — `testes/fronteiras.test.ts`

Mini-projeto em `testes/fronteiras/src/` com um import proibido por arquivo. O teste roda o dependency-cruiser nele com a mesma configuração e confere o nome da regra violada:

1. `modulos/backup/aplicacao/x.ts` importa `modulos/licenca/dominio/y.ts` → `so-pelo-index`.
2. `modulos/licenca/index.ts` importado por `modulos/identidade/...` → `camada-acima`.
3. `modulos/backup/...` importa `modulos/fiscal/index.ts` (mesma camada) → `camada-acima`.
4. `plataforma/http/x.ts` importa `modulos/backup/index.ts` → `plataforma-nao-conhece-modulos`.
5. `modulos/backup/dominio/x.ts` importa `@nestjs/common` → `dominio-puro`; importa `plataforma/erros/erro-de-negocio.ts` → **permitido**.
6. `modulos/backup/aplicacao/x.ts` importa `../infra/y` → `aplicacao-sem-infra`; importa `plataforma/banco/unidade-de-trabalho.ts` → **permitido**; importa `plataforma/banco/banco-de-dados.ts` → `aplicacao-sem-infra`.
7. `modulos/backup/http/x.ts` importa `modulos/legado-erp/index.ts` → `ninguem-importa-legado-erp`.
8. Qualquer arquivo importa `@startbig/database` → `sem-codigo-do-legado`.
9. `modulos/backup/...` importa `@startbig/schemas` → `schemas-do-legado-so-no-adaptador`; `modulos/legado-erp/...` importa → **permitido**.
10. Dois arquivos que se importam mutuamente → `no-circular`.
