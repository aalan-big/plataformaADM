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

## Fiscal: virar e voltar `/erp/fiscal/` (FIS-13)

A ponte do fiscal no sistema novo está pronta, mas o `rotas.conf` **ainda manda `/erp/fiscal/` para o legado** (cai no `location /` final). Este roteiro é do **usuário**; o agente não mexe no nginx de produção.

**Só vire depois de tudo isto estar feito** (a decisão é "todas as lojas de uma vez", sem repasse ao legado e sem janela de transição):

1. **FIS-10** (franquia e cota) no ar. Até lá `GET /erp/fiscal/franquia` e `/erp/fiscal/nfe/consumo` respondem `503 FRANQUIA_NAO_DISPONIVEL`.
2. **FIS-11** (produção e operação): sem ela a plataforma só emite em homologação e a ficha de produção recebe `409`.
3. **FIS-12** (semente da numeração e certificados no cofre da NotaBig): sem a semente, a primeira emissão de cada loja responde `409` (numeração não iniciada); sem o certificado no cofre, a NotaBig recusa a nota.
4. **Variáveis do `apps/api` na VPS** (só os nomes; os valores são seus): `NOTABIG_URL_BASE`, `NOTABIG_TOKEN`, `FISCAL_AMBIENTES_LIBERADOS` e **`FISCAL_URL_ASSINADA_SEGREDO`** (32 caracteres ou mais). Com a NotaBig configurada e esta última **faltando, a API nova não sobe**.
5. **ERP atualizado** para mandar a `uf` do emitente na inutilização (única mudança de contrato; ver [`docs/erp-fiscal-contrato.md`](../../docs/erp-fiscal-contrato.md)).
6. O teste real em homologação com a NotaBig (emissão, cancelamento, carta e inutilização) feito por você.

**Virar:** acrescente, em `/etc/nginx/plataforma/rotas.conf` (e no repositório) e **acima** do `location /` final, o bloco abaixo, depois `sudo nginx -t` e `sudo systemctl reload nginx`:

```nginx
# ── fiscal (FIS-13) ──────────────────────────────────────────── SISTEMA NOVO ──
location /erp/fiscal/ { proxy_pass http://api_nova; include /etc/nginx/plataforma/proxy-comum.conf; }
```

Isso leva tudo do prefixo: NF-e, `config`, `certificado`, `ativacao`, `csc`, o download por link assinado (`/erp/fiscal/nfe/arquivo/...`) e os `501` de NFC-e e NFS-e. O link assinado usa o **host da requisição**: o `proxy-comum.conf` precisa repassar `Host` e `X-Forwarded-Proto` (já repassa); confira que `url_xml` sai com `https://api.startbig.com.br`.

**Voltar** (menos de um minuto, sem deploy): apague o bloco, `nginx -t` e `reload`. O legado volta a responder pela Focus. Cuidados na volta: as notas emitidas **depois** da virada existem só na NotaBig e o legado não as conhece (consultar uma delas pelo legado dá "não encontrada"), e a Focus precisa continuar contratada enquanto houver volta possível.

**Depois da virada:** notas antigas da Focus passam a responder `404 NOTA_NAO_ENCONTRADA_NA_EMISSORA` na consulta, no cancelamento e na carta. Avise as lojas para não reemitir uma nota só por causa desse 404 (risco de duplicidade fiscal).

## O painel passa pelo nginx (`SERVER_URL`)

O painel (Next.js) chama a API pelo servidor dele, no endereço `SERVER_URL` do `apps/web/.env`. Para as rotas do painel (como `/backups`) obedecerem o roteamento daqui, esse endereço é o **domínio público da API** (decisão do usuário, P-02):

```
SERVER_URL=https://api.startbig.com.br
```

O `infra/deploy.sh` confere isso antes de publicar. Se o `SERVER_URL` apontasse para `http://localhost:3001`, o painel falaria direto com o legado e nenhuma virada de rota do painel teria efeito.
