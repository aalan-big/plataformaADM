# Plataforma 12 — Atualização de segurança das dependências (legado e sistema novo)

| Campo        | Valor |
|--------------|-------|
| Status       | Concluída (2026-12-09) |
| Lugar        | Legado (`apps/server`) + sistema novo (`apps/api`) + `package-lock.json` |
| Fase         | 0 · Fundação — bloco 2 |
| Dependências | Só começa a partir de **2026-12-09** (o NestJS 11.2.12, que corrige o `multer`, foi publicado em 2026-11-25 e precisa de duas semanas) |
| Bloqueia     | backup SPEC-01 (as gravações devem ser feitas com as versões corrigidas) e backup SPEC-07 (virada exige audit verde) |
| Referência   | Decisão do usuário em 2026-12-01 (PLAT-06); achado **S7** do code review; regra `legacy-server` §1 (atualizar dependência por vulnerabilidade é permitido no legado) |

> **Revisão 1 (2026-12-09) — implementação e decisões do usuário:**
> - **Decisões do usuário (lote de 2026-12-09):** branch nova `fix/seguranca-dependencias` a partir da `develop`; **Nest 11.2.12 + Zod 4.6.7** (a 4.6.7 é a correção da 4.6.6, publicada um dia depois); versões fixas nos dois lados; gravação que mudar só no texto de `detalhes` pode ser regravada sem perguntar (outras diferenças param).
> - **Nenhuma gravação mudou:** `legado-confere` e `adaptador-confere` passaram com as 50 gravações do backup.
> - **O Zod 4.6 trouxe duas mudanças** ([aprendizado](../../../docs/_shared/learn/2026-12-09-zod-4-6-muda-portugues-e-datas.md)): o idioma `pt` virou português de Portugal, então o tradutor do sistema novo passou para `z.locales.ptBR()` (o texto do 422 em `/v2` muda de "Muito pequeno: esperado que number fosse >=1024" para "Pequeno demais: esperava que o número fosse >= 1024"; nenhuma rota `/v2` está no ar); e `datetime()` passou a exigir os segundos, sem efeito hoje (detalhes no aprendizado). O `openapi.json` foi regerado por causa disso.
> - O `npm update` dos pacotes indiretos também mudou `iconv-lite` 0.7.3, `type-is` 2.1.0 e `content-type` 2.1.0 (todos com mais de duas semanas) e removeu 7 pacotes que as versões antigas do Nest e do `multer` puxavam.
>

## 1. Objetivo

Tirar as vulnerabilidades que o `npm audit` acha nas dependências de produção do `apps/api`, que são as **mesmas** que o legado usa hoje, e tornar o audit **bloqueante** no CI.

## 2. Escopo

**Dentro:** atualizar só os pacotes vulneráveis abaixo, no legado e no sistema novo juntos, com versões fixas; rodar as suítes dos dois lados; remover o `continue-on-error` do passo de audit no CI.

**Fora:** as demais vulnerabilidades do legado que não aparecem no audit do `apps/api` (achado S7 completo: 19 vulnerabilidades); atualizar o Next.js do painel.

## 3. Arquivos afetados

| Arquivo | Ação | O quê |
|---------|------|-------|
| `apps/api/package.json` | alterar | `@nestjs/common`, `@nestjs/core`, `@nestjs/platform-express` e `@nestjs/testing` para a versão corrigida (≥ 11.2.12); `zod` ≥ 4.6.6 |
| `apps/server/package.json` | alterar | Os mesmos pacotes do Nest e o `zod` com **versão fixa** (hoje estão `"*"`, achado S7) |
| `packages/schemas/package.json` | alterar | `zod` com versão fixa igual |
| `package-lock.json` | alterar | Inclui `proxy-addr` ≥ 2.0.8, `body-parser` ≥ 2.4.0, `qs` ≥ 6.17.0, `multer` ≥ 2.5.0 trazidos pelas versões novas |
| `.github/workflows/api.yml` | alterar | Tirar o `continue-on-error` do `npm audit` |

## 4. Contrato da API

Nenhuma resposta pode mudar. Ponto de atenção: o Zod novo pode mudar o **texto** das mensagens de validação em inglês que o legado devolve em `detalhes` (`400 BACKUP_DADOS_INVALIDOS`). Por isso esta spec vem **antes** das gravações da backup SPEC-01; se alguma gravação já existir, ela é refeita com aprovação do usuário.

## 5. Dados e eventos

Nenhum.

## 6. Especificação técnica

Vulnerabilidades encontradas em 2026-12-01 (`npm audit --workspace=apps/api --omit=dev`):

| Pacote | Severidade | Problema | Corrigido em |
|--------|------------|----------|--------------|
| `proxy-addr` | crítica | IP falsificado por IPv6 mapeado de IPv4 com `trust proxy` | 2.0.8 |
| `body-parser` | alta | Negação de serviço (limite ignorado; bytes depois do corpo comprimido) | 2.4.0 |
| `multer` (via `@nestjs/platform-express`) | alta | Negação de serviço e burla de limite de arquivo | 2.5.0 (Nest 11.2.12) |
| `zod` | alta | Memória esgotada validando coleções grandes | 4.6.6 |
| `qs` | moderada | Negação de serviço em `stringify` e no limite de arrays | 6.17.0 |

Instalar com o npm 11 (`docs/_shared/learn/2026-12-01-npm-10-quebra-com-vitest.md`) e comparar as versões do lockfile antes e depois: só os pacotes desta tabela e os que eles puxarem podem mudar.

## 7. Decisões desta spec

1. Legado e sistema novo sobem **juntos**: as versões ficam compartilhadas na raiz do monorepo, e atualizar só um lado mudaria o outro mesmo assim.

## 8. Ajustes em outras specs

- **Backup SPEC-07** — o checklist da virada ganha "`npm audit` do CI verde (PLAT-12 concluída)" (nota de revisão já aplicada).

## 9. Critérios de aceite

- [x] `npm audit --workspace=apps/api --omit=dev --audit-level=high` sai com 0
- [x] `npm test --workspace=apps/server` e `npx tsc --noEmit -p apps/server/tsconfig.json` sem erro novo
- [x] `npm run test:api`, `typecheck` e `fronteiras` verdes
- [x] O passo de audit do CI sem `continue-on-error`, e o CI verde
- [x] Nenhuma versão no `apps/server/package.json` com `"*"` para os pacotes desta spec

## 10. Casos de teste

Não há caso novo: a prova é a suíte inteira dos dois lados verde depois da atualização, e as gravações de contrato (quando existirem) conferindo contra o legado.
