# Prisma 7, gerador `prisma-client`: use `importFileExtension = "js"` no `apps/api`

- **Data:** 2026-12-12
- **Módulo:** _shared
- **Spec relacionada:** FIS-01 (fiscal)
- **Tipo:** armadilha

## Contexto
A base Prisma do `apps/api` usa o gerador novo do Prisma 7 (`prisma-client`), que escreve o client em arquivos `.ts` dentro de `src/plataforma/banco/gerado/` (fora do git).

## Aprendizado
- Por padrão, os arquivos gerados importam uns aos outros com `.ts` no fim (`from "./enums.ts"`). O `tsc` do `apps/api` (`module: nodenext`, emitindo JavaScript) recusa esse import. Com `importFileExtension = "js"` no `generator`, os imports saem com `.js` e compilam.
- O client gerado tem ciclos de import internos: o `no-circular` do dependency-cruiser acusa. Ele fica no `doNotFollow` (como o `node_modules`).
- Sem `DATABASE_URL`, o `prisma.config.ts` não pode montar a URL: o `prisma generate` do CI roda sem banco, então a config só declara `datasource` quando a variável existe.

## Como aplicar
Ao mexer no `apps/api/prisma/schema.prisma` ou criar outro gerador, mantenha `moduleFormat = "cjs"` e `importFileExtension = "js"`, e rode `npm run typecheck --workspace=apps/api` (ele gera o client antes).
