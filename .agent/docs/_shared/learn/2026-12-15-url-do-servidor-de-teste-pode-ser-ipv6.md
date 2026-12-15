# A URL do servidor de teste pode ser IPv6 (`http://[::1]:porta`): escape tudo antes de pôr numa regex

- **Data:** 2026-12-15
- **Módulo:** _shared
- **Spec relacionada:** FIS-13 (teste 24 de `apps/api/testes/fiscal-legado-erp.test.ts`)
- **Tipo:** armadilha

## Contexto
O teste montava uma regex com o endereço do app de teste (`app.getUrl()`) e só escapava o ponto. Na sessão na nuvem o endereço era `http://127.0.0.1:porta` e passava; no runner do GitHub Actions o Node escuta em IPv6 e o endereço é `http://[::1]:porta`. Na regex, `[::1]` vira um **conjunto de caracteres** (casa um só caractere), e o teste falhou só no CI (desde o commit `9d76adf`).

## Aprendizado
Verde aqui não garante verde no CI quando o teste depende do endereço da máquina. Todo texto que entra numa `new RegExp(...)` precisa de **todos** os caracteres especiais escapados (`texto.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')`), não só o ponto.

## Como aplicar
Ao conferir uma URL que contém o endereço do app de teste, escape o endereço inteiro, ou compare com `startsWith(app.url)` mais uma regex só do resto do caminho.
