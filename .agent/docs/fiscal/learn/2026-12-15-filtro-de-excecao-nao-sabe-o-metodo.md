# Filtro de exceção do Nest não sabe qual método foi chamado quando o erro vem do guard

- **Data:** 2026-12-15
- **Módulo:** fiscal (legado-erp)
- **Spec relacionada:** FIS-13
- **Tipo:** armadilha

## Contexto
O filtro das rotas antigas do fiscal precisava saber de qual rota veio o erro (a mensagem de "sem ficha" muda entre nota e certificado). A primeira versão lia um carimbo gravado no método (`SetMetadata` + `Reflector.get(chave, host.getHandler())`).

## Aprendizado
- Quando o erro é lançado por um **guard** (máquina revogada, sem módulo, sem ficha), o Nest chama o filtro com um `ExecutionContextHost` **sem** o handler: `getHandler()` devolve `undefined` e o `Reflector.get(...)` explode com `TypeError` (vira 500). Dentro do método da rota funciona, no guard não.
- O filtro global da plataforma já se defende disso (`typeof getHandler === 'function' && getHandler()`).

## Como aplicar
Em filtro de exceção, não dependa de metadado do método. Decida pelo **caminho da requisição** (`req.path`), como em `legado-erp/fiscal/filtro-do-fiscal-legado.ts`, ou confira `getHandler()` antes de usar. Teste sempre um erro vindo do guard (ex.: máquina revogada) além de um vindo da rota.
