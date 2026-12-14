# Backup 07 — Virada no nginx e semana de observação

| Campo        | Valor |
|--------------|-------|
| Status       | Backlog |
| Lugar        | Infra (VPS; executada pelo usuário) + `infra/nginx/rotas.conf` |
| Fase         | 1 · Backup |
| Dependências | SPEC-04, SPEC-05, SPEC-06; PLAT-06, PLAT-08, PLAT-11; **Portão A** e acesso à VPS ([ADR-003](../../docs/backup/adr/ADR-003-REPOSITORIO-E-UM-FORK-VIRADA-DEPOIS.md); a LIC-05 deixou de ser condição) ([ADR-001](../../docs/backup/adr/ADR-001-CONSTRUIR-ANTES-DO-PORTAO-A.md)) |
| Bloqueia     | SPEC-08 |
| Referência   | [acordo](../../docs/backup/ACORDO.md) D-18, D-21; [acordo da plataforma](../../docs/plataforma/ACORDO.md) P-01, P-02; skill `strangler` §5 e §6; regra `strangler-migration` §5 |

> **Revisão 3 (2026-12-03) — ADR-003:** a LIC-05 sai das dependências e do checklist (o repositório é um fork); entra o acesso à VPS. O `X-ERP-Versao` segue como condição da virada. A spec continua em Backlog, pronta para quando houver VPS.
>
> **Revisão 2 (2026-12-01) — P-02 respondido:** o `SERVER_URL` do painel já aponta para o domínio público desde a PLAT-11, então o passo 3 da §6.3 e o passo 3 da §6.4 **não se aplicam** (o painel passa pelo nginx). O item do checklist sobre P-01/P-02 fica cumprido com a PLAT-11 aplicada.
>
> **Revisão 1 (2026-12-01) — plataforma PLAT-06:** o checklist da virada ganhou o `npm audit` verde (PLAT-12), decisão do usuário.

## 1. Objetivo

Passar as 7 rotas antigas do backup e as tarefas agendadas do legado para o sistema novo, com um caminho de volta de menos de um minuto, e observar uma semana antes de mexer no código do legado.

## 2. Escopo

**Dentro:** o diff do `rotas.conf`; a troca das variáveis das tarefas; o `SERVER_URL` do painel, se necessário; o checklist antes da virada; o roteiro de volta; os sinais da semana de observação; o registro no `SUMMARY.md`.

**Fora:** executar a virada (é do usuário, `AGENT.md` §6.3); remover o legado (SPEC-08).

## 3. Arquivos afetados

| Arquivo | Ação | O quê |
|---------|------|-------|
| `infra/nginx/rotas.conf` | alterar | Bloco do backup: `legado` → `api_nova` (§6.2) |
| `docs/virada-backup.md` (raiz) | criar | O roteiro completo da §6, para o usuário seguir na VPS |
| `.agent/docs/_arquitetura/SUMMARY.md` | alterar | Depois que o usuário confirmar: fase 1 "virada em AAAA-MM-DD" |
| `.agent/docs/backup/SUMMARY.md` | alterar | Idem |

## 4. Contrato da API

Nenhuma resposta muda: as rotas antigas passam a ser atendidas pelo `legado-erp`, que responde igual (SPEC-05).

## 5. Dados e eventos

Nenhuma migração. Os dois sistemas gravam na mesma `public.backups` (acordo D-03), por isso a volta não perde dados.

## 6. Especificação técnica

### 6.1. Checklist antes da virada (o usuário marca)

- [ ] `npm audit` do CI verde e bloqueante (plataforma PLAT-12 concluída)
- [ ] Portão A: ERP enviando `X-ERP-Versao` (PLAT-08 mostra versões nas chamadas), versão mínima pronta (PLAT-09), banco do legado com migrações (PLAT-10)
- [ ] ~~LIC-05 em produção~~ (dispensado, ADR-003: o repositório é um fork e a LIC-05 fica na `develop`)
- [ ] Acesso à VPS (sem ele, esta spec fica pronta e parada)
- [ ] CI verde no commit publicado, com as 50 gravações de contrato passando contra o adaptador (SPEC-05)
- [ ] Relatório da semana anterior guardado: `node infra/relatorios/chamadas-por-rota.mjs <log> --desde <data> --prefixo /erp/backup` e `--prefixo /backups` (5xx e p95 por rota)
- [ ] Backup do banco (`pg_dump`) feito no dia
- [ ] `api-nova` no ar na VPS (`pm2 status`), `GET http://127.0.0.1:3002/v2/saude` responde `ok`
- [ ] `apps/api/.env` da VPS com as mesmas `BACKUP_S3_*`, `JWT_SECRET` e `LICENCA_PUBLIC_KEY` do legado
- [ ] P-01 e P-02 da plataforma resolvidos (proxy e `SERVER_URL` conferidos na VPS)
- [ ] Nenhuma outra virada de risco alto na mesma janela
- [ ] Horário fora da janela das rotinas diárias (evitar 00:45–01:30)

### 6.2. Diff do `rotas.conf`

```diff
 # ── backup (fase 1) ────────────────────────────────────────────── LEGADO ───
-location /erp/backup/ { proxy_pass http://legado; include /etc/nginx/plataforma/proxy-comum.conf; }
-location /backups     { proxy_pass http://legado; include /etc/nginx/plataforma/proxy-comum.conf; }
+# ── backup (fase 1) ───────────────────────────────────── SISTEMA NOVO (virada em AAAA-MM-DD) ───
+location /erp/backup/ { proxy_pass http://api_nova; include /etc/nginx/plataforma/proxy-comum.conf; }
+location /backups     { proxy_pass http://api_nova; include /etc/nginx/plataforma/proxy-comum.conf; }
```

### 6.3. Passos da virada (ordem importa)

1. **Desligar as tarefas no legado:** `BACKUP_TAREFAS_NO_LEGADO=false` no `apps/server/.env` → `pm2 restart api` → no log, "tarefas desligadas no legado".
2. **Ligar as tarefas no novo:** `BACKUP_TAREFAS_ATIVAS=true` no `apps/api/.env` → `pm2 restart api-nova` → no log, "tarefas do backup LIGADAS". (Desligar antes de ligar: um intervalo sem tarefas é inofensivo; as duas ligadas ao mesmo tempo, nunca.)
3. **Painel (só se P-02 apontou `localhost:3001`):** `SERVER_URL` do painel passa a apontar para o nginx → `pm2 restart web`.
4. **Rotas:** aplicar o diff da §6.2 → `sudo nginx -t` → `sudo systemctl reload nginx`.
5. **Fumaça:** com uma licença de teste, `GET /erp/backup/status` pelo domínio responde 200 e a linha de log aparece no `api-nova` (não no `api`); `GET /backups` pelo painel abre a tela.

### 6.4. Volta (menos de um minuto, sem deploy)

1. Desfazer o diff da §6.2 → `nginx -t` → `reload`.
2. `BACKUP_TAREFAS_ATIVAS=false` → `pm2 restart api-nova`; `BACKUP_TAREFAS_NO_LEGADO=true` → `pm2 restart api`.
3. Se o `SERVER_URL` foi trocado no passo 3, voltar e `pm2 restart web`.
4. Registrar a causa em `.agent/docs/backup/learn/` e escrever o teste que a reproduz antes de tentar de novo (regra `strangler-migration` §3.5).

### 6.5. Semana de observação

| Sinal | Como medir | Volta se |
|-------|-----------|----------|
| Erros 5xx por rota | Logs do `api-nova` (`tipo: "chamada"`, `status >= 500`) contra o relatório da semana anterior | Maior que no legado |
| p95 por rota | Mesmo relatório (o formato da linha do pino e o do legado têm `rota`, `status` e `duracaoMs`) | Maior que no legado de forma sustentada |
| Chamadas por versão do ERP | Campo `erpVersao` | Alguma versão passando a receber 4xx que antes não recebia |
| Tarefas | Log "tarefa terminou" de `backup.rotina-diaria` todo dia; nenhum "tarefa falhou" | Falha que apaga dado ou não roda |
| Banco | Novas linhas em `public.backups` todo dia, com `CONFIRMADO` | Queda de confirmações |

Dois rollbacks na fase → a migração **pausa** (regra `strangler-migration` §5).

## 7. Decisões desta spec

1. As tarefas trocam **antes** das rotas, na mesma janela (§6.3): rotas e tarefas mexem no mesmo bucket.
2. O relatório da semana anterior é obrigatório antes de virar (sem ele não há com o que comparar).

## 8. Ajustes em outras specs

Nenhum.

## 9. Critérios de aceite

- [ ] `docs/virada-backup.md` tem checklist, passos, volta e sinais, nesta ordem
- [ ] O diff do `rotas.conf` passa no ensaio da PLAT-11 §10.2 (vira e desvira num nginx de teste)
- [ ] Depois que o usuário confirmar a virada: `SUMMARY.md` da arquitetura e do backup atualizados com a data
- [ ] Depois de 7 dias sem sinal de volta: usuário confirma e a SPEC-08 pode começar

## 10. Casos de teste

1. Ensaio local (nginx de teste da PLAT-11): virar → `/erp/backup/status` vai para a 3002; voltar → 3001.
2. Ensaio das variáveis: subir legado e novo localmente com `false`/`true` → só o novo tem agendas `backup.*` e o log do legado diz "desligadas".
3. Ensaio de ponta a ponta (skill `verify`): pelo nginx de teste, envio de um full com o ERP simulado (token de teste) → `ENVIAR` → objeto no bucket falso → `confirmar` → `/status` mostra o full.
