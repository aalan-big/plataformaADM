# Plataforma 11 — nginx, PM2 e deploy com CI verde

| Campo        | Valor |
|--------------|-------|
| Status       | Concluída (2026-12-02) |
| Lugar        | Infra (`infra/`, `package.json` da raiz) |
| Fase         | 0 · Fundação — bloco 2 |
| Dependências | PLAT-06 (CI), PLAT-10 (`db:migrar`) |
| Bloqueia     | backup SPEC-07 (virada) |
| Referência   | [acordo](../../../docs/plataforma/ACORDO.md) D-03, D-27, D-28, D-29; pontos P-01 e P-02; fato F7; plano §4.1 e §8 |

> **Revisão 2 (2026-12-02) — implementação:**
> - **Ensaio com nginx 1.24 instalado no ambiente**, não com o contêiner `nginx:1.27` (§9, §10): não há Docker funcionando aqui. As diretivas usadas (`upstream`, `keepalive`, `proxy_pass`, `$request_id`) são as mesmas nas duas versões.
> - O `infra/deploy.sh` ganhou duas travas além da do CI: **cancela se o `SERVER_URL` do painel não for o domínio público** (Revisão 1) e **cancela se a migração de base ainda estiver pendente** (o roteiro da PLAT-10 §6.4 não foi seguido), em vez de só avisar no texto. O CI "em andamento" também cancela; um commit que não mexeu no sistema novo (sem job `api`) só avisa, porque o legado e o painel ainda não têm CI.
> - O deploy também roda `pm2 save` (o `api-nova` sobrevive a um reboot da VPS) e avisa se o `pm2-logrotate` não estiver instalado. A rotação fica no `pm2-logrotate` (comandos no topo do `infra/pm2.config.js`), não no arquivo do PM2.
> - O critério "nenhum arquivo referencia o `ecosystem.config.js`" vale para código e docs de operação; o acordo, esta spec e o README do módulo o citam como **histórico** da decisão D-28 e ficam como estão.
>
> **Revisão 1 (2026-12-01) — respostas do usuário a P-01, P-02 e logs:**
> - **Proxy:** assumir **nginx** (P-01). Se, ao aplicar, a VPS usar outro proxy, esta spec ganha nova revisão antes.
> - **`SERVER_URL` do painel = `https://api.startbig.com.br`** (P-02), configurado no deploy desta spec: o painel passa sempre pelo nginx, e nenhuma virada de rota do painel precisa mexer nele depois. A §6.3 vale assim: o `README.md` do nginx explica a troca, e o `infra/deploy.sh` confere a variável.
> - **Logs:** `infra/pm2.config.js` define `max_size`/rotação com o `pm2-logrotate`, e o guia de deploy manda rodar `pm2 install pm2-logrotate` antes do primeiro deploy com a PLAT-08.
> - **Docker:** fica para depois do legado ([ADR-005](../../../docs/_arquitetura/adr/ADR-005-DOCKER-DEPOIS-DO-LEGADO.md), Proposta). Esta spec continua com PM2.

## 1. Objetivo

Deixar pronto o que a VPS precisa para os dois sistemas rodarem juntos: o nginx decidindo **por rota** quem responde (tudo no legado por enquanto, menos o `/v2`), o PM2 com os três processos e um deploy que não publica código com o CI vermelho nem usa `db push`.

## 2. Escopo

**Dentro:** `infra/nginx/` (upstreams, rotas, cabeçalhos comuns, README); `infra/pm2.config.js`; remoção do `ecosystem.config.js`; `infra/deploy.sh` e o script `deploy` da raiz; atualização do `CLAUDE.md`.

**Fora:** aplicar qualquer coisa na VPS (o usuário aplica); virar rota de módulo (cada série, ex.: backup SPEC-07); TLS e domínio (já existem na VPS).

## 3. Arquivos afetados

| Arquivo | Ação | O quê |
|---------|------|-------|
| `infra/nginx/upstreams.conf` | criar | `upstream legado` e `upstream api_nova` (contexto `http`) |
| `infra/nginx/proxy-comum.conf` | criar | Cabeçalhos e tempos repetidos em toda `location` |
| `infra/nginx/rotas.conf` | criar | As `location` por assunto (contexto `server`) |
| `infra/nginx/README.md` | criar | Como incluir, testar, recarregar e virar/desvirar uma rota |
| `infra/pm2.config.js` | criar | `api`, `web`, `api-nova` |
| `ecosystem.config.js` | remover | Substituído (nomes não batiam com a VPS, F7) |
| `infra/deploy.sh` | criar | O deploy (§6.4) |
| `package.json` (raiz) | alterar | `"deploy": "bash infra/deploy.sh"`; `build` inclui `apps/api` |
| `CLAUDE.md` | alterar | Seção "Deploy": novo fluxo; portas 3000/3001/3002 |
| `.agent/AGENT.md` | alterar | §1: situação do `apps/api` |

## 4. Contrato da API

Nenhuma resposta muda. O nginx passa a mandar `X-Request-Id` e `X-Forwarded-For` para os dois processos.

## 5. Dados e eventos

Nenhum.

## 6. Especificação técnica

### 6.1. nginx

```nginx
# upstreams.conf — incluir dentro do bloco "http { }" (ex.: /etc/nginx/conf.d/).
# "upstream" dá um nome a um destino; as rotas abaixo apontam para estes nomes.
upstream legado   { server 127.0.0.1:3001; keepalive 16; }   # apps/server (processo "api")
upstream api_nova { server 127.0.0.1:3002; keepalive 16; }   # apps/api   (processo "api-nova")
```

```nginx
# proxy-comum.conf — repetido em toda location com "include".
proxy_http_version 1.1;
proxy_set_header Connection "";                       # mantém a conexão com o upstream aberta (keepalive)
proxy_set_header Host $host;
proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;  # o IP real da loja (achado S6)
proxy_set_header X-Forwarded-Proto $scheme;
proxy_set_header X-Request-Id $request_id;           # o mesmo id aparece no nginx e na API
proxy_read_timeout 60s;
```

```nginx
# rotas.conf — incluir dentro do "server { }" do domínio da API.
# Cada bloco é UM assunto. Virar um assunto = trocar "legado" por "api_nova" no bloco dele.

# ── Sistema novo: só ele responde /v2 ─────────────────────────────────────────
location /v2/ { proxy_pass http://api_nova; include /etc/nginx/plataforma/proxy-comum.conf; }

# ── backup (fase 1) ────────────────────────────────────────────── LEGADO ───
location /erp/backup/ { proxy_pass http://legado; include /etc/nginx/plataforma/proxy-comum.conf; }
location /backups     { proxy_pass http://legado; include /etc/nginx/plataforma/proxy-comum.conf; }

# ── todo o resto ───────────────────────────────────────────────── LEGADO ───
location / { proxy_pass http://legado; include /etc/nginx/plataforma/proxy-comum.conf; }
```

- O `README.md` explica: onde copiar os arquivos (`/etc/nginx/plataforma/`), `sudo nginx -t` antes de recarregar, `sudo systemctl reload nginx` (não derruba conexões), e o **roteiro de volta** de qualquer virada (desfazer a troca de upstream e recarregar; leva menos de um minuto).
- **P-01:** se a VPS não usar nginx, esta spec ganha uma nota de revisão antes de ser aplicada.

### 6.2. PM2 (`infra/pm2.config.js`)

```js
// Os três processos da VPS, com os nomes que o deploy usa (F7).
module.exports = {
  apps: [
    { name: 'api',      cwd: './apps/server', script: 'npm', args: 'run start', env: { NODE_ENV: 'production' } },
    { name: 'web',      cwd: './apps/web',    script: 'npm', args: 'run start', env: { NODE_ENV: 'production' } },
    {
      name: 'api-nova',
      cwd: './apps/api',
      script: 'dist/main.js',                              // roda o código compilado (ADR-003)
      node_args: '--enable-source-maps --env-file-if-exists=.env',
      env: { NODE_ENV: 'production', PORT: '3002' },
      kill_timeout: 35000,                                 // dá tempo ao agendador terminar a tarefa em curso (PLAT-05)
    },
  ].map(app => ({ autorestart: true, max_restarts: 10, ...app })),
}
```

### 6.3. `SERVER_URL` do painel (P-02)

O `README.md` do nginx tem uma seção sobre isso: se o `SERVER_URL` do painel na VPS for `http://localhost:3001`, o painel **não** passa pelo nginx e nenhuma virada de rota do painel (`/backups`) tem efeito. Nesse caso, apontar o `SERVER_URL` para o nginx (`http://127.0.0.1` com o `Host` do domínio da API, ou o domínio público) é um passo das viradas que tocam rotas do painel (backup SPEC-07).

### 6.4. Deploy (`infra/deploy.sh`)

```bash
#!/usr/bin/env bash
# Deploy da VPS. Quem roda é o usuário. Para no primeiro erro (set -e).
set -euo pipefail

git pull --ff-only                       # só avança; recusa se a VPS tiver commit próprio
COMMIT=$(git rev-parse HEAD)

# Nada vai para a VPS com CI vermelho (plano §8). Com o "gh" instalado, confere sozinho;
# sem ele, pergunta.
if command -v gh >/dev/null; then
  SITUACAO=$(gh api "repos/{owner}/{repo}/commits/$COMMIT/check-runs" --jq '[.check_runs[] | select(.name=="api") | .conclusion] | first')
  [ "$SITUACAO" = "success" ] || { echo "CI do commit $COMMIT não está verde ($SITUACAO). Deploy cancelado."; exit 1; }
else
  read -r -p "O CI do commit $COMMIT está verde? (s/N) " RESPOSTA
  [ "$RESPOSTA" = "s" ] || exit 1
fi

npm ci                                    # instala exatamente o package-lock (achado S7)
npm run db:migrar                         # prisma migrate deploy (PLAT-10), nunca db push
npm run build                             # painel, legado e apps/api
pm2 reload infra/pm2.config.js --update-env
```

- O script da raiz `build` passa a ser: `npm run build --workspace=apps/web && npm run build --workspace=apps/server && npm run build --workspace=apps/api`.
- **Antes do primeiro uso** do novo deploy, o roteiro da PLAT-10 §6.4 precisa ter sido executado (senão o `migrate deploy` tenta aplicar a base num banco que já a tem).

## 7. Decisões desta spec

1. `/v2/` vai para o sistema novo desde já: só ele tem essas rotas, e o legado responderia 404.
2. `git pull --ff-only` no deploy: impede a VPS de virar uma branch com commits próprios.
3. O `ecosystem.config.js` é removido; o `infra/pm2.config.js` é a única fonte (acordo D-28).

## 8. Ajustes em outras specs

Nenhum.

## 9. Critérios de aceite

- [x] `nginx -t` passa com os três arquivos incluídos numa configuração de teste local (contêiner `nginx:1.27`), e `/v2/saude` vai para a porta 3002 enquanto `/erp/backup/status` vai para a 3001
- [x] `pm2 start infra/pm2.config.js` local sobe os três processos (ou, sem PM2, `node -e "require('./infra/pm2.config.js')"` carrega sem erro e lista os três nomes)
- [x] `bash -n infra/deploy.sh` (checagem de sintaxe) passa e o script não contém `db push`
- [x] `ecosystem.config.js` removido e nenhum arquivo o referencia (`grep`)
- [x] `CLAUDE.md` descreve o novo deploy e as três portas

## 10. Casos de teste

1. Contêiner `nginx:1.27` com os arquivos e dois servidores falsos (3001 e 3002, cada um responde o próprio nome): `/v2/x` → "3002"; `/erp/backup/status` → "3001"; `/clientes` → "3001"; o servidor falso recebe `X-Request-Id` e `X-Forwarded-For`.
2. Trocar `legado` por `api_nova` no bloco do backup e recarregar → `/erp/backup/status` → "3002" (ensaio da virada); desfazer → "3001" (ensaio da volta).
3. `infra/deploy.sh` com `gh` falso que responde `failure` → sai com 1 antes do `npm ci`.
