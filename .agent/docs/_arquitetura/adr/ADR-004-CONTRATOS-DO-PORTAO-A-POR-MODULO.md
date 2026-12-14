# ADR-004 — O item "testes de contrato" do Portão A é cumprido por módulo

- **Status:** Aceita em 2026-12-01
- **Módulos afetados:** todos os que migram; `plataforma`, `legado-erp`

## 1. Contexto

O Plano (§3.1, pré-requisito 2) e a regra [`strangler-migration`](../../../rules/strangler-migration.md) §1 colocam no Portão A: "testes de contrato das rotas `/erp/*` gravados". Lido ao pé da letra, isso pede gravar **todas** as rotas do ERP (backup, fiscal, licença, cobrança, usuário) antes de a fase 1 virar.

A gravação de um assunto depende de conhecer o comportamento dele naquele momento. O fiscal, a licença e a cobrança ainda vão receber correções no legado antes de migrar (a LIC-05 é um exemplo). Uma gravação feita hoje ficaria velha antes de ser usada, e daria trabalho em dobro.

A regra `strangler-migration` §2.2 já garante a proteção que importa: **nenhuma rota vira sem o teste de contrato dela verde**.

## 2. Decisão

- O Portão A passa a exigir a **ferramenta** de gravação pronta ([acordo da plataforma](../../plataforma/ACORDO.md) D-23) e **as gravações das rotas do módulo que vai virar**.
- Cada série de módulo grava as próprias rotas antigas na primeira spec dela (exemplo: backup SPEC-01).
- Os outros itens do Portão A (`X-ERP-Versao`, versão mínima, migração de base) não mudam.

## 3. Alternativas consideradas

| Alternativa | Por que foi descartada |
|-------------|------------------------|
| Gravar todas as rotas `/erp/*` antes da fase 1 | Trabalho que envelhece antes do uso; atrasa a fase 1 sem proteger a virada dela |
| Não exigir gravação no portão | Perde a garantia de que a ferramenta existe antes da primeira virada |

## 4. Consequências

- **Aceitas:** o indicador "testes de contrato" (plano §9) passa a ser medido por módulo virado, não sobre o total de rotas.
- **Efeitos em regras e docs:** a regra `strangler-migration` §1 (definição do Portão A) e o `_arquitetura/README.md` §3.1 ganham uma nota apontando para esta ADR (aplicadas em 2026-12-01).

## 5. Como reverter

Gravar as rotas que faltam antes da próxima virada. Nada do que foi feito se perde.
