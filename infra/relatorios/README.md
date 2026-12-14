# Relatórios de operação

## `chamadas-por-rota.mjs` (PLAT-08)

O legado escreve uma linha JSON por chamada no log do PM2 (`tipo: "chamada"`, com rota, status, tempo e versão do ERP). Este relatório lê esse log e mostra:

1. **Por rota:** total de chamadas, quantas deram erro 5xx, e o tempo típico (p50) e o tempo dos 5% mais lentos (p95).
2. **Por rota e versão do ERP:** quantas chamadas cada versão fez. "sem versão" é o ERP antigo, que ainda não manda o cabeçalho `X-ERP-Versao`.

### Na VPS

O log de saída do processo `api` (legado) fica em `~/.pm2/logs/api-out.log` (confira com `pm2 describe api`, linha "out log path").

```bash
node infra/relatorios/chamadas-por-rota.mjs ~/.pm2/logs/api-out.log --desde 2026-12-01 --prefixo /erp/backup
```

Antes de cada virada (ex.: backup SPEC-07), gere o relatório da semana anterior para as rotas que vão virar e guarde a saída: é com ela que a semana de observação é comparada.

Para o risco R8 (a VPS aguentar os dois sistemas), olhe também memória e CPU com `pm2 monit`.

> **Tamanho do log:** com uma linha por chamada (inclusive o heartbeat de cada loja), o log do PM2 cresce mais rápido. Antes do primeiro deploy com a PLAT-08, ative a rotação de logs do PM2 (`pm2 install pm2-logrotate`; por padrão guarda arquivos de até 10 MB). Decisão e execução do usuário.

### Testes

```bash
node --test infra/relatorios/chamadas-por-rota.test.mjs
```
