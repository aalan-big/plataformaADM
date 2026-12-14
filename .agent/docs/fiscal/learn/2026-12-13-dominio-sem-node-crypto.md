# O domínio não pode importar `node:crypto` (nem outro módulo do Node)

- **Data:** 2026-12-13
- **Módulo:** fiscal
- **Spec relacionada:** FIS-05
- **Tipo:** armadilha

## Contexto
A FIS-05 §6.1 punha o `hashDoTexto` (sha256 da justificativa/correção) em `dominio/evento.ts`, importando `createHash` de `node:crypto`.

## Aprendizado
A regra `dominio-puro` do `.dependency-cruiser.cjs` recusa **qualquer** import fora do próprio domínio, inclusive os módulos do Node (`node:crypto`). Conferido com um arquivo de prova: `npm run fronteiras` falha. Objetos globais do JavaScript (`Intl`, `TextEncoder`) e o `Buffer` usados sem import não são acusados, mas para manter o domínio portável comparamos bytes como números (ex.: `%PDF-` = `0x25 0x50 0x44 0x46 0x2d`).

## Como aplicar
Função pura que precisa de uma biblioteca do Node vai para `aplicacao/` (ex.: `aplicacao/hash-do-texto.ts`). Antes de seguir uma spec que importa algo no domínio, rode `npm run fronteiras --workspace=apps/api`.
