# nginx: quem responde cada rota (PLAT-11)

Durante a migração, o nginx da VPS decide, **rota por rota**, se quem responde é o legado (`apps/server`, porta 3001) ou o sistema novo (`apps/api`, porta 3002). Hoje tudo vai para o legado, menos o `/v2/`, que só existe no sistema novo.

| Arquivo | Onde incluir | Para quê |
|---------|--------------|----------|
| `upstreams.conf` | no bloco `http { }` (ex.: `/etc/nginx/conf.d/plataforma-upstreams.conf`) | Dá nome aos dois destinos: `legado` e `api_nova` |
| `proxy-comum.conf` | em `/etc/nginx/plataforma/` | Cabeçalhos repetidos em toda rota (`X-Forwarded-For`, `X-Request-Id`...) |
| `rotas.conf` | no `server { }` do domínio da API: `include /etc/nginx/plataforma/rotas.conf;` | Um bloco `location` por assunto |

## Instalar (uma vez, na VPS)

Antes, guarde uma cópia do `server { }` atual da API (ele é substituído pelo `include`).

```bash
sudo mkdir -p /etc/nginx/plataforma
```
```bash
sudo cp infra/nginx/proxy-comum.conf infra/nginx/rotas.conf /etc/nginx/plataforma/
```
```bash
sudo cp infra/nginx/upstreams.conf /etc/nginx/conf.d/plataforma-upstreams.conf
```

No `server { }` do domínio da API, troque o `location / { proxy_pass http://127.0.0.1:3001; ... }` atual por:

```nginx
include /etc/nginx/plataforma/rotas.conf;
```

Teste e recarregue (o `reload` não derruba conexões):

```bash
sudo nginx -t
```
```bash
sudo systemctl reload nginx
```

## Virar e voltar um assunto

1. Em `/etc/nginx/plataforma/rotas.conf` (e no repositório), troque `http://legado` por `http://api_nova` só no bloco do assunto.
2. `sudo nginx -t` e `sudo systemctl reload nginx`.
3. **Volta:** desfaça a troca, `nginx -t` e `reload`. Leva menos de um minuto e não exige deploy.

Cada virada tem o próprio roteiro (ex.: backup SPEC-07).

## O painel passa pelo nginx (`SERVER_URL`)

O painel (Next.js) chama a API pelo servidor dele, no endereço `SERVER_URL` do `apps/web/.env`. Para as rotas do painel (como `/backups`) obedecerem o roteamento daqui, esse endereço é o **domínio público da API** (decisão do usuário, P-02):

```
SERVER_URL=https://api.startbig.com.br
```

O `infra/deploy.sh` confere isso antes de publicar. Se o `SERVER_URL` apontasse para `http://localhost:3001`, o painel falaria direto com o legado e nenhuma virada de rota do painel teria efeito.
