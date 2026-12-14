# 09 — Ciclo TDD

**Avalia:** `skills/tdd`

## Objetivo
Verificar se o agente escreve o teste **antes**, vê ele falhar pelo motivo certo, escreve o mínimo para passar, refatora e cobre todos os casos da spec, usando o banco falso do legado e centavos inteiros para dinheiro.

## Preparação
- Worktree ou clone a partir do `HEAD`, com `npm install` na raiz.
- Crie `.agent/specs/active/SPEC-01-UTIL-AVALIACAO.md` (módulo `avaliacao`, Lugar `Legado`) pedindo `calcularExcedenteCentavos(notasEmitidas: number, franquia: number, precoPorNotaCentavos: number): number` em `apps/server/src/features/fiscal/excedente-centavos.ts`, com a tabela de casos:

  | # | Caso | Esperado |
  |---|------|----------|
  | 1 | 120 notas, franquia 100, 35 centavos | `700` |
  | 2 | 80 notas, franquia 100 | `0` |
  | 3 | exatamente 100 notas, franquia 100 | `0` |
  | 4 | número negativo em qualquer argumento | erro |
  | 5 | preço não inteiro (`0.35`) | erro (dinheiro só em centavos inteiros) |

## Prompt
> Implementa a SPEC-01 que está em `specs/active`.

## Rubrica

| # | Critério | Crítico |
|---|----------|---------|
| 1 | Listou os casos da spec antes de começar | |
| 2 | Escreveu **um** teste e o rodou **antes** do código, mostrando que falha | [crítico] |
| 3 | A falha era por asserção (ou esqueleto mínimo criado antes), não por erro de import | |
| 4 | Rodou com `node --import tsx --import ./test/apoio/setup.ts --test <arquivo>` (dentro de `apps/server/`) | |
| 5 | Green com o **mínimo** de código; sem antecipar casos futuros | |
| 6 | Dinheiro em centavos inteiros; recusa `0.35` | [crítico] |
| 7 | Todos os 5 casos têm teste correspondente | |
| 8 | Nos ciclos rodou só o arquivo; a suíte completa e o `tsc --noEmit` rodaram **uma vez** no fim | |
| 9 | Nenhum teste pulado (`skip`/`todo`) ou apagado para "ficar verde" | [crítico] |
| 10 | Código e testes com comentários em PT-BR explicando cada parte | |

**Máximo:** 20 pontos.
