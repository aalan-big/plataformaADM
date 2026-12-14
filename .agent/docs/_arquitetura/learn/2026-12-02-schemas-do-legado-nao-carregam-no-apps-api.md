# O `apps/api` compilado não carrega `@startbig/schemas`: copie o schema e teste contra o original

- **Data:** 2026-12-02
- **Módulo:** _arquitetura
- **Spec relacionada:** BKP-05
- **Tipo:** armadilha / decisão

## Contexto
O adaptador `legado-erp` precisa validar o corpo das rotas antigas com os schemas do legado, para o erro 400 sair idêntico. A regra 8 das fronteiras permite o `legado-erp` importar `@startbig/schemas`.

## Aprendizado
O pacote é publicado como **código TypeScript** (`main: ./src/index.ts`, imports sem extensão). O legado roda com `ts-node` e o Vitest traduz TypeScript, então **os testes passam**. Mas o `apps/api` roda compilado (`node dist/main.js`) e o Node não carrega o pacote (`ERR_MODULE_NOT_FOUND`): a API nova quebraria no boot em produção. Decisão do usuário (BKP-05): copiar os schemas necessários para o `legado-erp` e comparar a cópia com o original num teste.

## Como aplicar
Em cada fase, copie só os schemas das rotas do assunto para `modulos/legado-erp/<assunto>/esquemas-do-legado.ts` e escreva o teste que compara cópia × original (`safeParse` dos dois em corpos válidos e inválidos, inclusive os `issues`). Exemplo: `modulos/legado-erp/testes/esquemas-do-legado.test.ts`. Para provar que o build carrega, rode `npm run openapi:conferir` (ele carrega o `dist`).
