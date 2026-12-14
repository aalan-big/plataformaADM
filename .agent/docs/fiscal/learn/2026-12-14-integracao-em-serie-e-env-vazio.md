# Testes de integração dividem o banco descartável; variável vazia no `.env` precisa de `preprocess`

- **Data:** 2026-12-14
- **Módulo:** fiscal
- **Spec relacionada:** FIS-05, FIS-07
- **Tipo:** armadilha

## Contexto
O Vitest roda os arquivos de teste em paralelo. Todos os `*.integracao.test.ts` usam o MESMO banco descartável criado pelo `globalSetup`.

## Aprendizado
- Dois arquivos que limpam as mesmas tabelas (`deleteMany` no `beforeEach`) apagavam as linhas um do outro no meio do teste. A solução foi `fileParallelism: false` no projeto `integracao` do `apps/api/vitest.config.ts` (a unidade continua em paralelo).
- Na configuração, `z.literal('').transform(...).or(z.coerce.number()...)` faz o Zod devolver só "Invalid input" quando o número é inválido: a mensagem com o NOME da variável se perde. `z.preprocess(valor => valor === '' ? undefined : valor, esquema.default(x))` mantém a mensagem e trata a linha vazia do `.env` como "use o padrão".

## Como aplicar
Teste de integração novo pode limpar as tabelas do módulo à vontade (roda sozinho). Variável nova com padrão: use o `vazioViraAusente` de `plataforma/config/configuracao.ts`.
