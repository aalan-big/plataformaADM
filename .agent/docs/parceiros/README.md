# Parceiros (`parceiros`) — Visão geral

> Descreve **o que existe hoje** (commit `981fa71`, levantado em 2026-11-30) e o **destino no Plano de Refatoração**. Mantido pelo time: o agente só propõe mudanças.

## 1. O que é

Os **parceiros** (revendas) que trazem clientes, o vínculo parceiro ↔ cliente e as **comissões**: apuradas quando o cliente paga, acompanhadas no repasse e marcadas como pagas pelo admin.

## 2. Lugar no plano

| Campo | Valor |
|-------|-------|
| Camada | **Negócio** |
| Fase da migração | **6 · Cobrança + Parceiros** |
| Tabelas que são dele | parceiro, comissao_parceiro |
| Publica (eventos) | `ComissaoApurada` |
| Escuta | `PagamentoConfirmado` (**síncrono**: a comissão grava na mesma transação do pagamento) |
| Pode chamar (`index.ts`) | `licenca`, `identidade`, `catalogo` (não chama `cobranca`: mesma camada) |

## 3. Onde está o código

| Parte | Hoje (legado) | Alvo |
|-------|---------------|------|
| Regras e rotas | `features/parceiro/` (`/parceiro/*`) | `modulos/parceiros` |
| Painel | `apps/web/src/app/parceiros/` | `(painel)/parceiros/` |

## 4. Rotas atuais

| Rota | Quem chama |
|------|------------|
| `GET /parceiro`, `GET /parceiro/:id`, `POST /parceiro`, `PUT /parceiro/:id`, `PATCH /parceiro/:id/{desativar,reativar}` | Painel |
| `PATCH /parceiro/vincular-cliente` | Painel |
| `GET /parceiro/comissoes`, `GET /parceiro/repasse`, `POST /parceiro/comissoes/pagar` | Painel |

## 5. Conceitos e vocabulário

| Termo | Significado |
|-------|-------------|
| **Parceiro** | Revenda que indica clientes e recebe comissão |
| **Comissão** | Parte de cada pagamento do cliente que vai para o parceiro |
| **Repasse** | Total a pagar aos parceiros num período |

## 6. Fluxos principais

1. Cliente paga → (alvo) ouvinte síncrono de `PagamentoConfirmado` apura a comissão → `ComissaoApurada`.
2. Admin consulta o repasse e marca comissões como pagas.

## 7. Achados do code review ligados ao módulo

- Comissão faz parte das gravações soltas da confirmação de pagamento (B2): no alvo, mesma transação.

## 8. Referências

`prisma/validar-parceiros.ts` · Plano §6.
