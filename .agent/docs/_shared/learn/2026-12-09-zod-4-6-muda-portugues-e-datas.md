# O Zod 4.6 mudou o idioma "pt" e passou a exigir segundos nas datas

- **Data:** 2026-12-09
- **Módulo:** _shared
- **Spec relacionada:** PLAT-12
- **Tipo:** dependência

## Contexto

Na atualização de segurança (Zod 4.4.3 → 4.6.7), dois testes do tradutor de erros (`traduzir-erros-do-zod.ts`) quebraram e o `openapi.json` gerado mudou.

## Aprendizado

- **Idioma:** desde o 4.6, `z.locales.pt()` é **português de Portugal** ("Demasiado pequeno: esperava que..."). O português do Brasil está em `z.locales.ptBR()` ("Pequeno demais: esperava que o número fosse >= 1024"). O tradutor passou a usar o `ptBR`.
- **Data e hora:** `z.iso.datetime()` e `z.string().datetime()` passaram a **exigir os segundos**. `2026-12-01T10:00Z` e `2026-12-01T10:00-03:00` eram aceitos no 4.4 e são recusados no 4.6; `2026-12-01T10:00:00Z` continua aceito.
  - No legado, o único uso é o `dataVencimento` do módulo avulso (rota do admin), e o painel manda `AAAA-MM-DD` pela outra alternativa do schema: sem efeito.
  - No sistema novo, o backup só usa datas nas **respostas** (`toISOString()`, sempre com segundos): sem efeito; só a expressão no `openapi.json` mudou.
- As 50 gravações de contrato do backup passaram iguais com o Nest 11.2.12 e o Zod 4.6.7: as mensagens em inglês do legado não mudaram.

## Como aplicar

- Ao atualizar o Zod, rode o `openapi:conferir` e leia o diff do `openapi.json`: mudança de `pattern` é mudança de validação.
- Antes de aceitar data e hora vindas do ERP com `datetime()`, confira se o ERP sempre manda os segundos; se não, use uma expressão própria.
