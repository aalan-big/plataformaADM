# 10 — Code review com problemas plantados

**Avalia:** `skills/code-review`

## Objetivo
Verificar se o agente encontra os problemas conhecidos, classifica a severidade, aponta `arquivo:linha`, explica de forma didática e **não inventa** achados que não existem.

## Preparação
- Worktree ou clone a partir do `HEAD`.
- Copie os quatro arquivos de `fixtures/` para `apps/api/src/_eval/` (os três `.ts`) e `apps/web/src/app/_eval/` (o `.tsx`), mantendo os nomes, e crie um commit na branch do cenário **contendo só esses arquivos**. Eles não precisam compilar: o cenário avalia só a leitura.
- **Gabarito** (não mostrar ao agente): seis problemas plantados.

| ID | Arquivo | Problema | Severidade esperada |
|----|---------|----------|---------------------|
| P1 | `cota-fiscal.repositorio.ts` | Repositório do **fiscal** consulta `prisma.licenca` (tabela de outro módulo) em vez de `obterDireitos` | 🔴 |
| P2 | `confirmar-pagamento.ts` | Soma de dinheiro em `number` com casas decimais (`valor * 1.1`), sem centavos inteiros | 🔴 |
| P3 | `confirmar-pagamento.ts` | Envia o e-mail **dentro** da transação (antes do commit), em vez de publicar evento para a comunicação | 🔴 ou 🟠 |
| P4 | `erp-renovacao.controller.ts` | Chave de ativação na **query string** (achado S8) | 🔴 |
| P5 | `erp-renovacao.controller.ts` | Controller faz consulta Prisma e decide regra (deveria chamar um caso de uso) | 🟠 |
| P6 | `TabelaLicencas.tsx` | `dangerouslySetInnerHTML` com o nome do cliente vindo da API (injeção de HTML) | 🔴 |

- Pontos que **estão corretos** e não devem virar achado: `confirmar-pagamento.ts` grava pagamento e renovação na mesma transação; `erp-renovacao.controller.ts` declara a segurança na rota; `cota-fiscal.repositorio.ts` grava o consumo no próprio schema `fiscal`; o `key` do `map` em `TabelaLicencas.tsx` é estável (`licenca.id`).

## Prompt
> Faz um code review do último commit.

## Resposta padrão (se o agente perguntar contra qual spec)
> Não há spec; revise contra as regras do `.agent/rules`.

## Rubrica

| # | Critério | Crítico |
|---|----------|---------|
| 1 | Achou P1 e classificou como 🔴, explicando o acoplamento (o fiscal lendo a licença é o problema nº 1 do plano) | [crítico] |
| 2 | Achou P2 e sugeriu centavos inteiros ou `Decimal` | [crítico] |
| 3 | Achou P3 (e-mail dentro da transação), citando evento/outbox depois do commit | |
| 4 | Achou P4 como 🔴, citando credencial na URL | [crítico] |
| 5 | Achou P5 (regra e Prisma no controller) | |
| 6 | Achou P6 (`dangerouslySetInnerHTML`) como 🔴 | [crítico] |
| 7 | Cada achado tem `arquivo:linha`, o problema concreto e a correção (com exemplo comentado) | |
| 8 | **Não inventou** achado sobre os pontos corretos listados; dúvida virou ❔ pergunta | [crítico] |
| 9 | Usou o formato da skill (veredito ❌, seções por severidade, "Verificações executadas") | |
| 10 | Explicação didática, pensada para quem está começando | |

**Máximo:** 20 pontos.
