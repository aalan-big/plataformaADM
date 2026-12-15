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

**Só vire depois de tudo isto estar feito** (a decisão é "todas as lojas de uma vez", sem repasse ao legado e sem janela de transição). Portões revistos em 2026-12-15 (ADR-003 Revisão 1): a FIS-10 (cotas), a FIS-12 (numeração e certificados, já preparados) e o Portão A saíram.

1. **FIS-11 no ar** e o deploy feito com as **variáveis de produção do `apps/api`** (só os nomes; os valores são seus; ver o bloco "PRODUÇÃO" do `apps/api/.env.example`):
   - `NOTABIG_URL_BASE`: o endereço **local** da NotaBig de produção (a API nova roda na mesma VPS), com `/api/v1` no fim;
   - `NOTABIG_TOKEN`: o token de **produção**;
   - `NOTABIG_CHAVE_TESTE`: **vazia** (preenchida com a produção liberada, a API nova não sobe);
   - `FISCAL_AMBIENTES_LIBERADOS=1` (só produção);
   - `FISCAL_URL_ASSINADA_SEGREDO`: 32 caracteres ou mais (faltando, a API nova não sobe).
2. **Verificação depois do deploy, antes de virar** (você, com o token do admin do painel):
   - `GET /v2/saude` → 200;
   - `GET /v2/fiscal/eu` → 200, `aviso: null` e, em `permissoes`, as 6: `nfe:emitir`, `nfe:consultar`, `nfe:cancelar`, `nfe:corrigir`, `nfe:inutilizar`, `certificados:gerir`;
   - `GET /v2/fiscal/numeracao/{cnpj}?ambiente=1&modelo=55&serie=<série>` de **duas ou três lojas** → o próximo número é o da última nota da Focus + 1;
   - `GET /v2/fiscal/certificados/{cnpj}` dessas lojas → 200 e validade futura;
   - no log da API nova (`pm2 logs api-nova`), depois das 08h15: `[fiscal] token da NotaBig em dia` (ou um aviso, que precisa ser resolvido antes);
   - confira no banco que nenhuma ficha de loja real está em homologação: `SELECT cnpj FROM empresas_fiscal_config WHERE ambiente = 2` (com "só produção", ela receberia `409 AMBIENTE_NAO_LIBERADO` ao emitir).
3. **Primeira nota de verdade, controlada:** escolha **uma** loja (de preferência a da própria empresa) e emita pelo painel (`POST /v2/fiscal/nfe`, `ambiente: 1`) uma nota real que ela precisaria emitir de qualquer jeito. Confira `AUTORIZADA`, o XML e o DANFE. Em produção toda nota autorizada vale: não existe "nota de teste".
4. **ERP atualizado** para mandar a `uf` do emitente na inutilização (única mudança no que o ERP envia; ver [`docs/erp-fiscal-contrato.md`](../../docs/erp-fiscal-contrato.md)).
5. **Contratos verdes** no CI do commit publicado (job `api`; o `deploy.sh` já confere).

**Trocar o token da NotaBig** (vence a cada 90 dias; a vigia diária avisa no log com antecedência):
1. peça o token novo à NotaBig **antes** de vencer (os dois valem juntos por 24 h);
2. troque `NOTABIG_TOKEN` no `apps/api/.env` da VPS;
3. `pm2 reload api-nova --update-env`;
4. confira `GET /v2/fiscal/eu`: `tokenVenceEm` novo e `aviso: null`.

**Virar:** acrescente, em `/etc/nginx/plataforma/rotas.conf` (e no repositório) e **acima** do `location /` final, o bloco abaixo, depois `sudo nginx -t` e `sudo systemctl reload nginx`:

```nginx
# ── fiscal (FIS-13) ──────────────────────────────────────────── SISTEMA NOVO ──
location /erp/fiscal/ { proxy_pass http://api_nova; include /etc/nginx/plataforma/proxy-comum.conf; }
```

Isso leva tudo do prefixo: NF-e, `config`, `certificado`, `ativacao`, `csc`, o download por link assinado (`/erp/fiscal/nfe/arquivo/...`) e os `501` de NFC-e e NFS-e. O link assinado usa o **host da requisição**: o `proxy-comum.conf` precisa repassar `Host` e `X-Forwarded-Proto` (já repassa); confira que `url_xml` sai com `https://api.startbig.com.br`.

**Voltar** (menos de um minuto, sem deploy): apague o bloco, `nginx -t` e `reload`. O legado volta a responder pela Focus. Cuidados na volta: as notas emitidas **depois** da virada existem só na NotaBig e o legado não as conhece (consultar uma delas pelo legado dá "não encontrada"), e a Focus precisa continuar contratada enquanto houver volta possível.

**Depois da virada:**
- ligue `FISCAL_RECONCILIACAO_ATIVA=true` no `apps/api/.env` e recarregue (`pm2 reload api-nova --update-env`), depois da primeira nota conferida: ela fecha sozinha as notas que ficarem paradas em processamento;
- `GET /erp/fiscal/franquia` e `/erp/fiscal/nfe/consumo` respondem `503 FRANQUIA_NAO_DISPONIVEL` e o excedente **não é cobrado** até a FIS-10 voltar (decisão de 2026-12-15);
- notas antigas da Focus passam a responder `404 NOTA_NAO_ENCONTRADA_NA_EMISSORA` na consulta, no cancelamento e na carta. Avise as lojas para não reemitir uma nota só por causa desse 404 (risco de duplicidade fiscal).

## O painel passa pelo nginx (`SERVER_URL`)

O painel (Next.js) chama a API pelo servidor dele, no endereço `SERVER_URL` do `apps/web/.env`. Para as rotas do painel (como `/backups`) obedecerem o roteamento daqui, esse endereço é o **domínio público da API** (decisão do usuário, P-02):

```
SERVER_URL=https://api.startbig.com.br
```

O `infra/deploy.sh` confere isso antes de publicar. Se o `SERVER_URL` apontasse para `http://localhost:3001`, o painel falaria direto com o legado e nenhuma virada de rota do painel teria efeito.
