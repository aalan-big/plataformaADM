# <Módulo> — Resumo da implementação

> **Modelo.** Reescrito (não acumulado) ao concluir uma spec avulsa ou a última spec de uma série (skill `doc` §7.1).

_Última atualização: AAAA-MM-DD (SPEC-XX)_

## Onde o módulo está

Legado | Em construção em apps/api | Rotas viradas (desde AAAA-MM-DD) | Legado removido

## O que está pronto

| Área | Entrega | Spec |
|------|---------|------|
| API /v2 | `<MÉTODO> /v2/<rota>` | 01 |
| Legado-erp | `<MÉTODO> /erp/<rota>` (contrato verde) | 02 |
| Painel | Tela `<tela>` | 03 |

## Arquivos principais

- `apps/api/src/modulos/<módulo>/aplicacao/<acao>.ts` — <o que faz>
- `apps/web/src/app/(painel)/<tela>/page.tsx` — <o que faz>

## Como usar / integrar

O que o `index.ts` expõe, eventos publicados, rotas `/v2` e rotas antigas atendidas pelo `legado-erp`.

## Pendências conhecidas

- Itens adiados, dívidas técnicas e decisões em aberto.
