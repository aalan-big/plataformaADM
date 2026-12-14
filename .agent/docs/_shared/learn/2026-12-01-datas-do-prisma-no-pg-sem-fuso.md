# Datas do Prisma lidas pelo `pg`: converta com `AT TIME ZONE 'UTC'`

- **Data:** 2026-12-01
- **Módulo:** _shared
- **Spec relacionada:** BKP-03
- **Tipo:** armadilha

## Contexto
O sistema novo lê e grava tabelas do legado (`public`) com SQL pela biblioteca `pg`. O Prisma do legado guarda `DateTime` como `timestamp` **sem fuso** (*without time zone*), com o valor em UTC.

## Aprendizado
O `pg` do Node lê e grava esse tipo no **fuso do processo**. Com o processo em `America/Sao_Paulo` (como uma VPS configurada no Brasil), `12:00 UTC` é gravado como `09:00` e as leituras saem 3 h erradas — e nada falha: os testes passam numa máquina em UTC. Provado com `TZ=America/Sao_Paulo` num teste de integração.

## Como aplicar
No SQL, grave com `($n::timestamptz AT TIME ZONE 'UTC')`, passando `data.toISOString()`, e leia com `("coluna" AT TIME ZONE 'UTC') AS "coluna"`. Exemplo pronto: `apps/api/src/modulos/backup/infra/legado/backup-repositorio-sql.ts` (`EM_UTC` e `LER_UTC`). Teste o adaptador com `process.env.TZ = 'America/Sao_Paulo'`.
