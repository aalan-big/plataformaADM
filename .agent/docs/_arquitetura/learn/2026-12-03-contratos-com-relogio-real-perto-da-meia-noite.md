# Contratos com relógio real: semeie "hoje" a partir de uma âncora segura

- **Data:** 2026-12-03
- **Módulo:** _arquitetura
- **Spec relacionada:** BKP-01
- **Tipo:** armadilha

## Contexto
Os testes de contrato rodam o legado e o adaptador com o relógio de verdade (o legado lê `Date.now()` lá dentro) e semeiam dados "de há N segundos". Regras que contam "envios de hoje" usam o dia de São Paulo.

## Aprendizado
Rodando no primeiro minuto do dia, "há 5 minutos" cai **ontem**: o cenário do limite diário e o `/status` falham sem bug nenhum, só de vez em quando. Confirmações semeadas "60 s depois" da emissão ficam no futuro.

## Como aplicar
Semeie o que precisa ser "hoje" com uma âncora que é `max(agora, meia-noite de São Paulo + 10 min)` e subtraia os segundos dela: exemplo em `apps/api/src/modulos/legado-erp/testes/contrato/backup/semear.ts` (`hojeHa`, com teste próprio). Ainda falha uma execução que **atravessa** a meia-noite.
