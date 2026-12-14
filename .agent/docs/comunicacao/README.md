# Comunicação (`comunicacao`) — Visão geral

> Descreve **o que existe hoje** (commit `981fa71`, levantado em 2026-11-30) e o **destino no Plano de Refatoração**. Mantido pelo time: o agente só propõe mudanças.

## 1. O que é

Tudo o que sai da plataforma para pessoas: **e-mails** (primeiro acesso, chave de ativação, vencimento, pagamento, backup atrasado, troca de e-mail) com **histórico**, e **notificações push** no celular do admin.

## 2. Lugar no plano

| Campo | Valor |
|-------|-------|
| Camada | **Reação** |
| Fase da migração | **2 · Comunicação** — só reage a eventos: e-mails e push saem dos serviços |
| Tabelas que são dele | email_log, inscricao_push |
| Publica (eventos) | (só escuta) |
| Escuta | Eventos de todos os módulos (`ClienteCadastrado`, `LicencaVencendo`, `PagamentoConfirmado`, `BackupAtrasado`...), sempre **assíncronos** (outbox, depois do commit) |
| Pode chamar (`index.ts`) | Base, Núcleo e Negócio, para ler dados do e-mail |

## 3. Onde está o código

| Parte | Hoje (legado) | Alvo |
|-------|---------------|------|
| Envio de e-mail | `core/email/email.service.ts` + `email-layout.ts` (Resend e/ou SMTP) | `modulos/comunicacao/infra/` (layout reaproveitado) |
| Envio por fora | `features/erp/erp-usuario.service.ts:7` cria o próprio cliente Resend com remetente fixo | removido: todo envio pela comunicação |
| Histórico | `features/email/` (`/email/historico`) | `modulos/comunicacao` |
| Push | `common/notificacao/` (`/notificacao/*`) | `modulos/comunicacao` |
| Disparos | espalhados nos serviços e no `features/cron` | ouvintes de eventos |
| Painel | `apps/web/src/app/email/`, `components/notificacao/` | `(painel)/email/` |

## 4. Rotas atuais

| Rota | Quem chama |
|------|------------|
| `GET /email/historico`, `GET /email/historico/:id` | Painel |
| `GET /notificacao/{config,aparelhos}`, `POST /notificacao/{inscrever,desinscrever,teste}` | Painel |

## 5. Conceitos e vocabulário

| Termo | Significado |
|-------|-------------|
| **Outbox** | Lista de eventos gravada junto com a transação; um trabalhador (pg-boss) entrega depois do commit, então nenhum e-mail sai sobre algo que não foi salvo |
| **Histórico de e-mail** | Registro de cada envio (para o suporte ver o que o cliente recebeu) |
| **Push** | Notificação no celular do admin (Web Push) |

## 6. Fluxos principais

1. Um módulo publica um evento → a outbox entrega à comunicação → ela monta o e-mail, envia e grava o histórico.
2. Admin inscreve o celular → recebe push de pagamento, alerta etc.

## 7. Achados do code review ligados ao módulo

- E-mail por dois caminhos (`EmailService` e o Resend próprio de `erp-usuario.service.ts`).
- E-mail enviado antes de a gravação terminar (parte do B2).

## 8. Referências

`apps/server/test/email/` · `scripts/testar-email-retencao.ts` · Plano §6 (eventos) e §8.
