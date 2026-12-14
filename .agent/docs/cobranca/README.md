# Cobrança (`cobranca`) — Visão geral

> Descreve **o que existe hoje** (commit `981fa71`, levantado em 2026-11-30) e o **destino no Plano de Refatoração**. Mantido pelo time: o agente só propõe mudanças.

## 1. O que é

O dinheiro: **assinaturas no cartão** (Stripe), **PIX** (Asaas), **renovação** pedida pelo ERP ou pelo site, **contratação** de cliente novo, confirmação manual de pagamento pelo admin, **webhooks** dos gateways e os relatórios financeiros do painel (resumo, inadimplentes, receita).

## 2. Lugar no plano

| Campo | Valor |
|-------|-------|
| Camada | **Negócio** |
| Fase da migração | **6 · Cobrança + Parceiros** — por último, com o resto estável |
| Tabelas que são dele | pagamento, transacao_historico, cobranca_renovacao, **assinatura** (nova: tira o `stripeSubscriptionId` de dentro da licença) |
| Publica (eventos) | `PagamentoConfirmado`, `PagamentoFalhou`, `AssinaturaCancelada` |
| Escuta | `ExcedenteFechado` (fiscal), `PlanoAlterado` (catálogo: preços no Stripe) |
| Pode chamar (`index.ts`) | `licenca`, `identidade`, `catalogo` |

`PagamentoConfirmado` tem ouvintes **síncronos** (`licenca` renova, `parceiros` apura comissão) dentro da transação do pagamento e **assíncronos** (`comunicacao`, `auditoria`) depois do commit.

## 3. Onde está o código

| Parte | Hoje (legado) | Alvo |
|-------|---------------|------|
| Financeiro e webhooks | `features/financeiro/` (`/financeiro/*`) | `modulos/cobranca` |
| Renovação | `features/renovacao/` (`/licenca/renovacao/*`, `/renovacao/admin/cobranca-pix`) | `modulos/cobranca` |
| Contratação e cobrança pelo ERP | `features/erp/erp-cobranca.controller.ts`, `erp-contratacao.service.ts` (`/erp/...`) | `modulos/cobranca` (orquestra identidade e licença pelo `index.ts`) |
| Gateways | `common/stripe/`, `common/asaas/` | `modulos/cobranca/infra/` |
| Painel | `apps/web/src/app/financeiro/`, `contratar/`, `renovar/`, `pagamento/` | `(painel)/financeiro/`, `(publico)/...` |

## 4. Rotas atuais

| Rota | Quem chama | Observação |
|------|------------|------------|
| `POST /financeiro/webhook/stripe`, `POST /financeiro/webhook/asaas` | Gateways | Assinatura verificada (ponto forte) |
| `POST /financeiro/confirmar` | Painel | Cinco gravações soltas (B2) |
| `GET /financeiro/{resumo,inadimplentes,pagamentos,cobrancas,receita}`, `GET /financeiro/historico/{cliente,licenca}/:id`, `GET /financeiro/transacoes/{cliente,licenca}/:id` | Painel | |
| `POST /financeiro/cobranca` | Painel | |
| `GET /financeiro/plano/:licencaId`, `GET /erp/plano/:licencaId` | Público / ERP | Devolvem nome e e-mail do cliente (S9) |
| `POST /licenca/renovacao/{planos,cobranca,checkout}`, `GET /licenca/renovacao/cobranca/:id?chave=` | ERP / site | Chave de ativação na URL (S8) |
| `POST /renovacao/admin/cobranca-pix` | Painel | |
| `POST /erp/cobranca`, `GET /erp/planos-publicos`, `POST /erp/{identificar,contratar,contratar-existente}` | ERP / site | |

Contratos: `docs/renovacao-contrato-resposta.md`, `docs/deploy-pix-asaas.md`.

## 5. Conceitos e vocabulário

| Termo | Significado |
|-------|-------------|
| **Assinatura** | Cobrança recorrente no cartão (Stripe) |
| **Cobrança de renovação** | Pedido de pagamento (PIX ou cartão) para estender a licença |
| **Webhook** | Aviso que o gateway manda quando um pagamento muda de situação |
| **Idempotência** | Processar o mesmo aviso duas vezes não pode pagar ou renovar duas vezes (risco R5) |
| **Modo test/live** | Derivado da chave do Stripe (`sk_test`/`sk_live`) e do prefixo da chave do Asaas |

## 6. Fluxos principais

1. ERP ou site pede renovação → cobrança PIX ou checkout Stripe → webhook confirma → (alvo) `PagamentoConfirmado` na mesma transação que renova a licença e apura a comissão → e-mail depois do commit.
2. Admin confirma pagamento manual (hoje B2).
3. Fiscal fecha excedente → (alvo) `ExcedenteFechado` → cobrança cobra na assinatura.

## 7. Achados do code review ligados ao módulo

- **B2** confirmação manual em cinco gravações separadas (`financeiro.service.ts:276-301`).
- **S8** chave na URL (`renovacao.controller.ts:69`); **S9** dados do cliente em rota pública (`financeiro.controller.ts:98`, `financeiro.service.ts:152`).
- **S1** geração de chave repetida em `financeiro.service.ts:299`.
- Riscos do plano: **R5** (cobrança em dobro ou pagamento sem renovação).
- Pendente fora da migração: virada do Stripe para Live (memória do projeto).

## 8. Referências

`apps/server/test/financeiro/` · `scripts/checar-*-stripe.ts`, `checar-pix-asaas.ts` (rodar só com confirmação) · Plano §6 (fluxo do `PagamentoConfirmado`) e §9.
