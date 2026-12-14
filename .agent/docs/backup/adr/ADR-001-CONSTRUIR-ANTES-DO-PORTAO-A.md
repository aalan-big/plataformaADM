# ADR-001 — O código do backup é construído antes do Portão A; a virada espera o portão

- **Status:** Aceita em 2026-12-01
- **Módulos afetados:** `backup`, `plataforma`

## 1. Contexto

A regra [`strangler-migration`](../../../rules/strangler-migration.md) §1 diz que a fase 1 (`backup`) **só começa** quando o Portão A é atravessado: ERP enviando `X-ERP-Versao`, testes de contrato gravados, aviso de versão mínima e banco do legado com migrações.

Esses pré-requisitos dependem de uma versão nova do ERP desktop e de mudanças no deploy da VPS. O código do backup no sistema novo não depende deles para ser escrito e testado: até a virada ele não recebe nenhuma chamada de produção e não cria nenhuma tabela no schema `public` ([acordo](../ACORDO.md) D-03 e D-04). Por isso o risco R7, que é o motivo da migração do legado no portão, não aparece enquanto o módulo só existe no repositório.

## 2. Decisão

- O módulo `backup` (e a parte da série `plataforma` de que ele precisa) é construído **em paralelo** aos pré-requisitos da fase 0.
- A **virada** das rotas do backup no nginx continua exigindo o Portão A inteiro, além da LIC-05 em produção e dos testes de contrato verdes no CI (acordo D-21).
- `@/docs/_arquitetura/SUMMARY.md` passa a mostrar a fase 1 como "Em construção (antes do Portão A, ADR-001 do backup)".

## 3. Alternativas consideradas

| Alternativa | Por que foi descartada |
|-------------|------------------------|
| Esperar o Portão A para começar o código | Deixa o time parado enquanto o ERP desktop não ganha a versão com `X-ERP-Versao`; não reduz risco, porque construir não toca produção |
| Virar antes do Portão A | Sem `X-ERP-Versao` não dá para medir quem chama as rotas antigas, e sem migrações no legado o `db push` ainda pode alterar o banco compartilhado (R4, R7) |

## 4. Consequências

- **Aceitas:** o backup fica pronto antes de poder virar. Se a fase 0 mudar alguma decisão da plataforma (formato de erro, guard, agendador), o backup precisa de uma revisão antes da virada.
- **Efeitos em regras e docs:** a regra `strangler-migration` §1 ganha uma nota apontando para esta ADR ("construir pode começar antes do portão; virar, não"). Proposta de atualização na mesma tarefa, para o usuário aprovar.

## 5. Como reverter

Parar o trabalho no backup e voltar à ordem estrita. Nada em produção depende desta decisão: o código construído fica no repositório sem rota virada.
