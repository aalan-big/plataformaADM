# Backup (`backup`) — Visão geral

> Descreve **o que existe hoje** (commit `981fa71`, levantado em 2026-11-30) e o **destino no Plano de Refatoração**. Mantido pelo time: o agente só propõe mudanças.
>
> **Revisão 1 (2026-12-01) — correção do modelo e das rotas-alvo (acordo P-03, aprovada pelo usuário):** o vocabulário passou do modelo antigo (`banco.zip` / `imagens.zip`) para o ciclo semanal, e as rotas-alvo seguem o [acordo](./ACORDO.md) §4.

## 1. O que é

O ERP de cada loja envia o **banco** e as **imagens** (num pacote `.zip` só) para o **Cloudflare R2**, num **ciclo semanal**: um **full** na primeira vez da semana e **fragmentos** com o que mudou depois. A API nunca entrega as credenciais do R2 ao ERP: ela gera **URLs assinadas** de poucos minutos para enviar e baixar. O admin acompanha os backups e os eventos de cada licença no painel; avisos de atraso e de retenção saem por e-mail.

## 2. Lugar no plano

| Campo | Valor |
|-------|-------|
| Camada | **Negócio** |
| Fase da migração | **1 · Backup** — o **módulo modelo** do time (isolado e sem dinheiro) |
| Tabelas que são dele | backup |
| Publica (eventos) | `BackupAtrasado`, `RetencaoProxima` |
| Escuta | — |
| Pode chamar (`index.ts`) | `licenca` (direitos e servidor atual), `identidade`, `catalogo` |

Por ser o primeiro módulo, ele **define o padrão** que os outros copiam: estrutura de pastas, portas, testes em memória, testes de contrato, adaptador `legado-erp` e virada no nginx. Documente bem as decisões dele (`ACORDO.md`, `learn/`).

## 3. Onde está o código

| Parte | Hoje (legado) | Alvo |
|-------|---------------|------|
| Rotas do ERP | `features/erp/erp-backup.controller.ts` + `erp-backup.service.ts` (`/erp/backup/*`) | `modulos/backup/http/` (`/v2/erp/backups/*`, lista no [acordo](./ACORDO.md) §4.1) + `legado-erp` |
| Painel | `features/backup/` (`/backups/*`) | `modulos/backup/http/` (`/v2/backups/*`) |
| R2 | `common/storage/storage.service.ts` | `modulos/backup/infra/` (porta de armazenamento) |
| Tarefas | trechos do `features/cron` (envios pendurados, verificação de integridade, rotação de ciclo, retenção de 90 dias e poda de eventos, órfãos no bucket, aviso de retenção por e-mail) | tarefas do módulo (pg-boss); o aviso por e-mail vai para `comunicacao` na fase 2 |
| Banco | model `Backup` no `prisma/schema.prisma` | schema `backup` |
| Painel (telas) | `apps/web/src/app/backups/`; laboratório em `app/debug/_temas/TemaBackup.tsx` e `api/debug/backup-upload` | `(painel)/backups/`; laboratório removido (S4) |

## 4. Rotas atuais

| Rota | Quem chama |
|------|------------|
| `POST /erp/backup/url-upload` | ERP (pede URL assinada para enviar) |
| `POST /erp/backup/confirmar` | ERP (avisa que o envio terminou) |
| `GET /erp/backup/status` | ERP |
| `POST /erp/backup/url-download` | ERP (restaurar) |
| `GET /backups`, `GET /backups/:licencaId/eventos`, `POST /backups/:licencaId/url-download` | Painel |

Contratos: `docs/erp-backup-contrato.md`, `docs/backup-contrato-resposta-v2.md`, `docs/erp-portas-de-entrada-backup.md`, `docs/backup-plano-cadeia.md`, `docs/backup-plano-manifesto.md`.

## 5. Conceitos e vocabulário

| Termo | Significado |
|-------|-------------|
| **URL assinada** | Endereço temporário que permite enviar ou baixar um arquivo do R2 sem ter a senha do R2 |
| **Ciclo** | A semana de backup, identificada pela segunda-feira que a abriu (`2026-08-03`), no fuso de São Paulo. Só o servidor calcula; o ERP lê do `/status` |
| **Full** | O acervo inteiro (banco e imagens), enviado uma vez por ciclo, sempre na sequência 0 (`full.zip`) |
| **Fragmento** | O que mudou desde o envio anterior (`frag-001.zip`, `frag-002.zip`...) |
| **Corrente** | O full e os fragmentos do ciclo, na ordem de sequência. Restaurar é extrair a corrente inteira, em ordem; um elo faltando invalida tudo que vem depois |
| **Código do conteúdo** | Hash que o ERP calcula sobre o que tem para enviar. Igual ao do último envio confirmado → a API responde `PULAR` |
| **Rotação** | Apagar do bucket os ciclos antigos depois que o full do ciclo novo confirmou (fica 1 ciclo antigo de reserva) |
| **Retenção** | Licença sem pagar há 90 dias perde o backup na nuvem; avisos por e-mail aos 75 e 83 dias |
| **Servidor atual** | Só o servidor da loja (não os caixas) envia, consulta e baixa backup — regra da LIC-05 (branch `fix/licenca-seguranca`, ainda fora do `main`) |

## 6. Fluxos principais

1. ERP lê o `/status` (ciclo corrente, se o próximo envio é full) → pede autorização de envio → API confere a licença, o servidor atual (LIC-05), o ciclo, o limite diário e o código do conteúdo → devolve `ENVIAR` com URL assinada (ou `PULAR` / `AGUARDANDO_OUTRO_TERMINAL`) → ERP envia direto ao R2 → ERP confirma, e a API confere o arquivo no bucket.
2. Tarefa agendada → backup atrasado ou retenção perto do fim → (alvo) `BackupAtrasado` / `RetencaoProxima` → comunicação avisa.
3. Restaurar: o ERP pede a corrente do ciclo e baixa full e fragmentos em ordem.
4. Admin baixa um elo pelo painel (URL assinada), e o download fica registrado na auditoria.

## 7. Achados do code review ligados ao módulo

- **S4** `/api/debug/backup-upload` só confere se existe um cookie `token`, sem validá-lo.
- Uma única tarefa agendada mexe em backup junto com outros quatro assuntos.
- Ponto forte: o backup já usa URL assinada e as credenciais ficam só na API.

## 8. Referências

[Acordo da migração](./ACORDO.md) · contratos acima · `scripts/testar-backup-r2.ts`, `simular-limpeza-backup.ts`, `checar-elos-backup.ts`, `sincronizar-inventario-backup.ts` · Plano §5 (fase 1).
