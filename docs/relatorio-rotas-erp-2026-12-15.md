# Relatório das rotas entre a plataforma e o ERP StartBIG (2026-12-15)

> **O que é:** inventário de **todas** as rotas HTTP da plataforma, validação de cada rota que o ERP chama contra o
> código **real** do legado e comparação entre os três grupos de rotas (legado, adaptador `legado-erp` e `/v2`).
> **Base:** `develop` no commit `629e012` (FIS-09 e FIS-13 concluídas). **Tipo de trabalho:** só análise; nenhum
> código de produção, gravação de contrato, nginx ou `.env` foi alterado. Os scripts usados ficaram fora do repositório.

---

## 1. Resumo executivo (para ler em 2 minutos)

- **Quantas rotas existem.** O legado (`apps/server`) tem **145 métodos de rota**, que viram **150 rotas** quando se
  conta a classe-base do fiscal duas vezes (os 5 métodos de `FiscalErpControllerBase` valem para `/erp/fiscal/nfe/*`
  **e** para `/erp/fiscal/nfce/*`). O plano fala em "146"; a diferença é só de contagem (ver §5.4, item D1). O adaptador
  `legado-erp` tem **18 métodos**, que cobrem **23 caminhos** (dois métodos usam lista de caminhos e curinga). O sistema
  novo tem **37 rotas `/v2`** (16 delas `/v2/erp/*`, para um ERP futuro).
- **O nginx hoje manda tudo para o legado**, menos `/v2/` (`infra/nginx/rotas.conf`). **Nenhuma rota antiga foi virada.**
- **Validação real (testes rodados neste container, PostgreSQL local descartável):**
  - **Backup:** as **50 gravações** de contrato foram reproduzidas pelo **legado real** (51 testes) e pelo **adaptador**
    (50 testes). **Resultado: legado e adaptador IDÊNTICOS** nas 7 rotas antigas do backup.
  - **Fiscal:** as **55 gravações** foram reproduzidas pelo **legado real** (57 testes) e pelo **adaptador** (56 testes).
    **Resultado: 33 gravações idênticas e 22 com diferença DE PROPÓSITO**, todas declaradas e justificadas no teste
    (`ajustar`/`soStatus`). **Nenhuma diferença sem explicação** apareceu nas gravações.
  - **Teste de fumaça novo** (este relatório): as **150 rotas do legado** foram chamadas no código real (controllers,
    guards e middleware reais; services trocados por falsos; rede externa bloqueada) **sem token** e **com token**.
    Todas existem, todas responderam, e a segurança de cada uma bateu com o que está no código, com **uma exceção
    importante** (achado A1).
  - Suíte completa do sistema novo: **1.177 de 1.177 testes** (107 arquivos, com integração). Legado: **321 de 321**.
    `typecheck`, `fronteiras` (0 violações), `openapi:conferir` ("em dia") e `tsc` do legado: **verdes**.
- **Prontas para virar no nginx?**
  - **Backup (7 rotas antigas): tecnicamente prontas** (contratos idênticos e verdes). **Não viram ainda**: falta o
    Portão A (ERP mandando `X-ERP-Versao`, PLAT-12), acesso à VPS e a decisão do usuário (BKP-07).
  - **Fiscal (`/erp/fiscal/*`): NÃO prontas.** A ponte existe e passa nos contratos, mas muda coisas para o ERP de
    propósito (a `uf` obrigatória na inutilização, NFC-e/NFS-e em `501`, franquia em `503`, só homologação, notas
    antigas da Focus como "não encontradas"). Espera FIS-10, FIS-11, FIS-12, o ERP atualizado e a verificação real.
  - **Todo o resto (licença, login, usuário, cobrança, painel): SÓ NO LEGADO**, sem equivalente novo.
- **Achados prioritários** (detalhes no §8):
  1. **A1 — provável bug no legado:** `GET /erp/usuario/confirmar-email` exige o token da licença, mas quem chama é a
     página pública `/confirmar-email` (link do e-mail), **sem token**. Resultado medido: **401**. A troca de e-mail
     pelo ERP provavelmente nunca confirma.
  2. **A2 — painel chama rota que não existe:** o repasse `apps/web/.../api/financeiro/plano-pagamento/[licencaId]`
     chama `/financeiro/plano-pagamento/:id`, que **não existe** no legado (lá é `/financeiro/plano/:licencaId`).
  3. **A3 — 8 rotas `/erp/*` sem nenhuma documentação** em `docs/` (4 delas são do ERP: `auth/reenviar-link`,
     `usuario/titular` GET/PUT e o link `auto-cadastro/confirmar`).
  4. **A4 — diferença de segurança não declarada no contrato do backup:** o adaptador exige o papel `ADMIN` nas 3 rotas
     `/backups*` do painel (decisão DV-35); o legado aceita qualquer token do painel. Impacto baixo hoje (todo usuário
     nasce `ADMIN`), mas não há gravação cobrindo isso.
  5. **A5 — o ERP instalado não manda `uf`:** depois da virada do fiscal, `POST /erp/fiscal/nfe/inutilizar` sem `uf`
     responde `400`. O fiscal só pode virar com o ERP já atualizado.

---

## 2. Como foi verificado (e o que NÃO foi)

### 2.1. Ambiente usado

Tudo neste container, do zero: `npm ci --no-audit --no-fund`; PostgreSQL 16 local (`pg_ctlcluster 16 main start`),
banco de teste descartável (`TESTE_DATABASE_URL=postgresql://postgres:***@localhost:5432/postgres`; os testes criam e
apagam um `teste_api_*`); `npm run prisma:gerar --workspace=apps/api`. Para o teste de fumaça, um segundo banco local
descartável (`fumaca_legado`) recebeu as migrações do legado (`prisma migrate deploy`). **Nenhuma credencial real foi
usada**: chaves RSA e segredo JWT gerados na hora, chave de e-mail fictícia, rede externa bloqueada no processo.

### 2.2. O que foi rodado

| # | O quê | Comando (resumo) | Resultado |
|---|-------|------------------|-----------|
| V1 | Varredura estática das rotas | script com o compilador do TypeScript: acha `@Controller` + `@Get/@Post/...`, expande herança | 150 (legado) · 23 caminhos/18 métodos (adaptador) · 37 (`/v2`) |
| V2 | Contrato do backup, lado do **legado** | `vitest --project integracao src/modulos/legado-erp` (`legado-confere` do backup) | **51/51** ✅ |
| V3 | Contrato do backup, lado do **adaptador** | idem (`adaptador-confere`) | **50/50** ✅ |
| V4 | Contrato do fiscal, lado do **legado** | idem (`legado-confere` do fiscal) | **57/57** ✅ |
| V5 | Contrato do fiscal, lado do **adaptador** | `testes/fiscal-legado-erp-contrato.test.ts` | **56/56** ✅ (55 gravações + "nenhuma ficou de fora") |
| V6 | Integração do adaptador do fiscal | `testes/fiscal-legado-erp.test.ts` | **22/22** ✅ |
| V7 | Códigos do fiscal novo não vazam ao ERP antigo | `testes/fiscal-legado-erp-codigos.test.ts` | **60/60** ✅ |
| V8 | Integração do adaptador do backup (efeitos no banco) | `backup-legado.integracao.test.ts` | **5/5** ✅ |
| V9 | Rotas `/v2/erp/fiscal/*` | `src/modulos/fiscal/testes/rotas-v2-erp.test.ts` | **24/24** ✅ |
| V10 | Padrão das rotas `/v2/erp/*` (carimbo `@RotaDoErp`) | `testes/rotas-do-erp-padrao.test.ts` | **2/2** ✅ |
| V11 | Suíte completa do sistema novo | `npm run test:api` (com PostgreSQL) | **1.177/1.177** ✅ (107 arquivos) |
| V12 | Tipos, fronteiras, OpenAPI | `npm run typecheck`, `fronteiras`, `openapi:conferir` (`--workspace=apps/api`) | ✅ · ✅ (0 violações, 359 módulos) · ✅ ("openapi.json em dia") |
| V13 | Legado: testes e tipos | `npm test --workspace=apps/server`; `npx tsc --noEmit -p apps/server/tsconfig.json` | **321/321** ✅ · ✅ |
| V14 | **Teste de fumaça do legado (novo)** | script que sobe os 22 controllers reais do legado (§2.3) | **150/150 rotas responderam**; 0 tentativas de rede externa |

### 2.3. O teste de fumaça do legado (V14), explicado

Os contratos (V2 a V5) só cobrem as rotas que têm gravação (17 rotas). Para as outras, o teste de fumaça sobe **todos
os controllers reais** do legado num app de teste, com as mesmas peças do `main.ts` e do `app.module.ts`:
`AuthGuard` e `RolesGuard` globais, `ErpLicencaGuard`/`ErpLicencaGuardOpcional` e `ModuloGuard` reais, o middleware de
versão mínima em `/erp` e `/licenca`, e o filtro de erro do legado. **Os services foram trocados por falsos
automáticos** (qualquer método devolve `{ falso: true }`), então nada chega a Stripe, Asaas, Focus, R2 ou e-mail; o que
fala direto com o banco usa o PostgreSQL local descartável. Cada rota recebeu duas chamadas com corpo `{}`:

- **A) sem token** → mostra se a rota existe e se é aberta ou protegida;
- **B) com o token certo** (o da licença, RS256 com os módulos NFE/NFCE/NFSE e sem `hwid`, para `/erp/*` e as
  duplicadas de `/licenca/*`; o do admin, HS256 com `role: ADMIN`, para o resto) → mostra se passa da segurança e se o
  **controller** valida a entrada.

**Limites do teste de fumaça** (por isso ele confere existência, status e segurança, e não o resultado de negócio):
- quando a validação do corpo mora no **service** (licença, login, cobrança, usuário), o service é falso e a resposta
  é `200/201` com `{ falso: true }`: a validação dessas rotas **não foi verificada**;
- o `ThrottlerGuard` (limite de chamadas) e o registro de chamadas (PLAT-08) não foram montados;
- `DELETE /clientes/remover-debug` só recebeu a chamada **sem token** (a chamada autenticada não foi disparada: a rota
  apaga dados, achado S4 do code review).

### 2.4. O que ficou NÃO VERIFICADO (e por quê)

| O quê | Por quê |
|-------|---------|
| Resposta de negócio das rotas de licença, login, usuário, cobrança e contratação (`/erp/conectar`, `/erp/validar`, `/erp/heartbeat`, `/erp/auth/*`, `/erp/usuario/*`, `/erp/cobranca`, `/erp/contratar*`...) | **Sem gravação de contrato** (só backup e fiscal foram gravados, ADR-004: grava-se por módulo, antes da virada dele). Dependem de e-mail, Stripe, Asaas e das chaves RSA reais. Só existência e segurança foram conferidas (V14) |
| Comportamento com a **Focus de verdade**, a **NotaBig de verdade**, o **R2** e o **Stripe/Asaas** | Proibido usar credencial real; as gravações usam serviços simulados |
| `/erp/fiscal/nfse/*`, `/erp/fiscal/nfce/*` (menos `emitir`), `franquia`, `nfe/consumo` e `nfce/consumo` no legado | Sem gravação. Só existência e segurança (V14). No adaptador, o `501`/`503` está coberto por V6 |
| O nginx de verdade e a VPS | Fora do alcance do agente (mexer no nginx é decisão do usuário) |
| Limite de chamadas (`@Throttle`) das rotas de renovação | O `ThrottlerGuard` não foi montado no teste de fumaça |

---

## 3. Inventário — os três grupos

### 3.1. Como ler a tabela do legado

- **Segurança:** "aberta" = sem token; "token da licença (RS256)" = `ErpLicencaGuard` (e recusa máquina revogada);
  "+ módulo X" = `ModuloGuard` com `@RequerModulo` (só bloqueia com `ENTITLEMENTS_ENFORCE=true`); "JWT do painel +
  perfil ADMIN" = `AuthGuard` global + `@Roles('ADMIN')`; "JWT do painel (sem `@Roles`)" = qualquer token do painel passa.
- **Adaptador:** "sim" = o `legado-erp` do sistema novo também responde a esse caminho (desligado até a virada).
- **nginx hoje:** para onde o `infra/nginx/rotas.conf` manda a rota. Hoje, **todas** as rotas antigas vão ao legado.
- **Fumaça:** status HTTP medido no V14 (A sem token → B com token).
- **Gravações:** quantos cenários de contrato existem para a rota (com os códigos dos cenários).

### 3.2. Legado (`apps/server`) — 150 rotas

| # | Método | Caminho | Arquivo:linha (`apps/server/src/`) | Quem chama | Segurança | Adaptador | Equivalente `/v2` | nginx hoje | Fumaça: sem token → com token | Gravações de contrato |
|---|---|---|---|---|---|---|---|---|---|---|
| 1 | POST | `/auth/login` | features/auth/auth.controller.ts:25 | Painel (login) | aberta | — | — | legado | 201 → 201 | — |
| 2 | GET | `/backups` | features/backup/backup.controller.ts:11 | Painel (admin) | JWT do painel (sem `@Roles`) | sim | `GET /v2/backups` | legado | 401 → 200 | 2 (P1, P7) |
| 3 | GET | `/backups/:licencaId/eventos` | features/backup/backup.controller.ts:16 | Painel (admin) | JWT do painel (sem `@Roles`) | sim | `GET /v2/backups/:licencaId/eventos` | legado | 401 → 200 | 2 (P2, P3) |
| 4 | POST | `/backups/:licencaId/url-download` | features/backup/backup.controller.ts:21 | Painel (admin) | JWT do painel (sem `@Roles`) | sim | `POST /v2/backups/:licencaId/downloads` | legado | 401 → 201 | 3 (P4, P5, P6) |
| 5 | GET | `/clientes` | features/cliente/cliente.controller.ts:26 | Painel (admin) | JWT do painel + perfil ADMIN | — | — | legado | 401 → 200 | — |
| 6 | POST | `/clientes` | features/cliente/cliente.controller.ts:37 | Painel (admin) | JWT do painel + perfil ADMIN | — | — | legado | 401 → 201 | — |
| 7 | GET | `/clientes/:id` | features/cliente/cliente.controller.ts:32 | Painel (admin) | JWT do painel + perfil ADMIN | — | — | legado | 401 → 200 | — |
| 8 | PATCH | `/clientes/:id` | features/cliente/cliente.controller.ts:42 | Painel (admin) | JWT do painel + perfil ADMIN | — | — | legado | 401 → 200 | — |
| 9 | PATCH | `/clientes/:id/configuracao-fiscal` | features/cliente/cliente.controller.ts:62 | Painel (admin) | JWT do painel + perfil ADMIN | — | — | legado | 401 → 200 | — |
| 10 | POST | `/clientes/:id/definir-senha` | features/cliente/cliente.controller.ts:57 | Painel (admin) | JWT do painel + perfil ADMIN | — | — | legado | 401 → 201 | — |
| 11 | PATCH | `/clientes/:id/desativar` | features/cliente/cliente.controller.ts:47 | Painel (admin) | JWT do painel + perfil ADMIN | — | — | legado | 401 → 200 | — |
| 12 | POST | `/clientes/:id/reenviar-primeiro-acesso` | features/cliente/cliente.controller.ts:52 | Painel (admin) | JWT do painel + perfil ADMIN | — | — | legado | 401 → 201 | — |
| 13 | DELETE | `/clientes/remover-debug` | features/cliente/cliente.controller.ts:67 | Painel (admin) | JWT do painel + perfil ADMIN | — | — | legado | 401 → não disparada | — |
| 14 | GET | `/email/historico` | features/email/email-historico.controller.ts:11 | Painel (admin) | JWT do painel + perfil ADMIN | — | — | legado | 401 → 200 | — |
| 15 | GET | `/email/historico/:id` | features/email/email-historico.controller.ts:16 | Painel (admin) | JWT do painel + perfil ADMIN | — | — | legado | 401 → 200 | — |
| 16 | GET | `/endereco` | features/endereco/endereco.controller.ts:24 | Painel (admin) | JWT do painel (sem `@Roles`) | — | — | legado | 401 → 200 | — |
| 17 | POST | `/endereco` | features/endereco/endereco.controller.ts:29 | Painel (admin) | JWT do painel (sem `@Roles`) | — | — | legado | 401 → 201 | — |
| 18 | DELETE | `/endereco/:id` | features/endereco/endereco.controller.ts:39 | Painel (admin) | JWT do painel (sem `@Roles`) | — | — | legado | 401 → 200 | — |
| 19 | PUT | `/endereco/:id` | features/endereco/endereco.controller.ts:34 | Painel (admin) | JWT do painel (sem `@Roles`) | — | — | legado | 401 → 200 | — |
| 20 | POST | `/erp/auth/login` | features/erp/erp-auth.controller.ts:10 | ERP | aberta | — | — | legado | 201 → 201 | — |
| 21 | POST | `/erp/auth/primeiro-acesso` | features/erp/erp-auth.controller.ts:23 | ERP | aberta | — | — | legado | 201 → 201 | — |
| 22 | POST | `/erp/auth/reenviar-link` | features/erp/erp-auth.controller.ts:17 | ERP | aberta | — | — | legado | 202 → 202 | — |
| 23 | POST | `/erp/auto-cadastro` | features/erp/erp-licenca.controller.ts:22 | ERP | aberta | — | — | legado | 202 → 202 | — |
| 24 | GET | `/erp/auto-cadastro/confirmar` | features/erp/erp-licenca.controller.ts:30 | Link do e-mail (navegador) | aberta | — | — | legado | 200 → 200 | — |
| 25 | POST | `/erp/backup/confirmar` | features/erp/erp-backup.controller.ts:29 | ERP | token da licença (RS256) | sim | `POST /v2/erp/backups/envios/:uploadId/confirmar` | legado | 401 → 201 | 6 (C1, C2, C3, C4, C5, C6) |
| 26 | GET | `/erp/backup/status` | features/erp/erp-backup.controller.ts:34 | ERP | token da licença (RS256) | sim | `GET /v2/erp/backups/status` | legado | 401 → 200 | 7 (S1, S2, S3, S4, S5, S6, S7) |
| 27 | POST | `/erp/backup/url-download` | features/erp/erp-backup.controller.ts:40 | ERP | token da licença (RS256) | sim | `POST /v2/erp/backups/restauracoes` | legado | 401 → 201 | 7 (D1, D2, D3, D4, D5, D6, D7) |
| 28 | POST | `/erp/backup/url-upload` | features/erp/erp-backup.controller.ts:24 | ERP | token da licença (RS256) | sim | `POST /v2/erp/backups/envios` | legado | 401 → 201 | 23 (U1, U10, U11, U12, U13, U14, U15, U16, U17, U18, U19, U2, U20, U21, U22, U23, U3, U4, U5, U6, U7, U8, U9) |
| 29 | GET | `/erp/chave-publica` | features/erp/erp-licenca.controller.ts:15 | ERP | aberta | — | — | legado | 200 → 200 | — |
| 30 | POST | `/erp/cobranca` | features/erp/erp-cobranca.controller.ts:14 | ERP | aberta | — | — | legado | 201 → 201 | — |
| 31 | POST | `/erp/conectar` | features/erp/erp-licenca.controller.ts:35 | ERP | aberta | — | — | legado | 201 → 201 | — |
| 32 | POST | `/erp/contratar` | features/erp/erp-cobranca.controller.ts:42 | Site público (`/contratar`) | aberta | — | — | legado | 201 → 201 | — |
| 33 | POST | `/erp/contratar-existente` | features/erp/erp-cobranca.controller.ts:48 | Site público (`/contratar`) | aberta | — | — | legado | 201 → 201 | — |
| 34 | POST | `/erp/desconectar` | features/erp/erp-licenca.controller.ts:40 | ERP | aberta | — | — | legado | 201 → 201 | — |
| 35 | POST | `/erp/fiscal/ativacao` | features/fiscal/fiscal.controller.ts:284 | ERP | token da licença (RS256) | sim | — | legado | 401 → 400 | 7 (A1, A2, A3, A4, A5, A6, A7) |
| 36 | POST | `/erp/fiscal/certificado` | features/fiscal/fiscal.controller.ts:268 | ERP | token da licença (RS256) | sim | `— (no /v2 só o admin: POST /v2/fiscal/certificados)` | legado | 401 → 400 | 3 (T1, T2, T3) |
| 37 | GET | `/erp/fiscal/config` | features/fiscal/fiscal.controller.ts:217 | ERP | token da licença (RS256) | sim | `GET /v2/erp/fiscal/config` | legado | 401 → 200 | 4 (G1, G2, G3, G4) |
| 38 | POST | `/erp/fiscal/csc` | features/fiscal/fiscal.controller.ts:309 | ERP | token da licença (RS256) | sim | — | legado | 401 → 400 | 1 (S1) |
| 39 | GET | `/erp/fiscal/franquia` | features/fiscal/fiscal.controller.ts:227 | ERP | token da licença (RS256) | sim | — | legado | 401 → 200 | — |
| 40 | POST | `/erp/fiscal/nfce/cancelar` | features/fiscal/fiscal.controller.ts:99 (herdado) | ERP | token da licença (RS256) + módulo NFCE | sim | — | legado | 401 → 400 | — |
| 41 | GET | `/erp/fiscal/nfce/consultar` | features/fiscal/fiscal.controller.ts:90 (herdado) | ERP | token da licença (RS256) + módulo NFCE | sim | — | legado | 401 → 400 | — |
| 42 | GET | `/erp/fiscal/nfce/consumo` | features/fiscal/fiscal.controller.ts:141 (herdado) | ERP | token da licença (RS256) + módulo NFCE | sim | — | legado | 401 → 200 | — |
| 43 | POST | `/erp/fiscal/nfce/emitir` | features/fiscal/fiscal.controller.ts:72 (herdado) | ERP | token da licença (RS256) + módulo NFCE | sim | — | legado | 401 → 400 | 1 (N1) |
| 44 | POST | `/erp/fiscal/nfce/inutilizar` | features/fiscal/fiscal.controller.ts:116 (herdado) | ERP | token da licença (RS256) + módulo NFCE | sim | — | legado | 401 → 400 | — |
| 45 | POST | `/erp/fiscal/nfe/cancelar` | features/fiscal/fiscal.controller.ts:99 (herdado) | ERP | token da licença (RS256) + módulo NFE | sim | `POST /v2/erp/fiscal/nfe/:ref/cancelamento` | legado | 401 → 400 | 3 (K1, K2, K3) |
| 46 | POST | `/erp/fiscal/nfe/carta-correcao` | features/fiscal/fiscal.controller.ts:174 | ERP | token da licença (RS256) + módulo NFE | sim | `POST /v2/erp/fiscal/nfe/:ref/carta-correcao` | legado | 401 → 400 | 3 (R1, R2, R3) |
| 47 | GET | `/erp/fiscal/nfe/consultar` | features/fiscal/fiscal.controller.ts:90 (herdado) | ERP | token da licença (RS256) + módulo NFE | sim | `GET /v2/erp/fiscal/nfe/:ref` | legado | 401 → 400 | 6 (C1, C2, C3, C4, C5, C6) |
| 48 | GET | `/erp/fiscal/nfe/consumo` | features/fiscal/fiscal.controller.ts:141 (herdado) | ERP | token da licença (RS256) + módulo NFE | sim | — | legado | 401 → 200 | — |
| 49 | POST | `/erp/fiscal/nfe/emitir` | features/fiscal/fiscal.controller.ts:72 (herdado) | ERP | token da licença (RS256) + módulo NFE | sim | `POST /v2/erp/fiscal/nfe` | legado | 401 → 400 | 24 (E1, E10, E11, E12, E13, E14, E15, E16, E17, E18, E2, E3, E4, E5, E6, E7, E8, E9, Z1, Z2, Z3, Z4, Z5, Z6) |
| 50 | POST | `/erp/fiscal/nfe/inutilizar` | features/fiscal/fiscal.controller.ts:116 (herdado) | ERP | token da licença (RS256) + módulo NFE | sim | `POST /v2/erp/fiscal/nfe/inutilizacao` | legado | 401 → 400 | 3 (I1, I2, I3) |
| 51 | POST | `/erp/fiscal/nfse/cancelar` | features/fiscal/fiscal-nfse.controller.ts:75 | ERP | token da licença (RS256) + módulo NFSE | sim | — | legado | 401 → 400 | — |
| 52 | GET | `/erp/fiscal/nfse/consultar` | features/fiscal/fiscal-nfse.controller.ts:70 | ERP | token da licença (RS256) + módulo NFSE | sim | — | legado | 401 → 400 | — |
| 53 | GET | `/erp/fiscal/nfse/consumo` | features/fiscal/fiscal-nfse.controller.ts:100 | ERP | token da licença (RS256) + módulo NFSE | sim | — | legado | 401 → 200 | — |
| 54 | POST | `/erp/fiscal/nfse/emitir` | features/fiscal/fiscal-nfse.controller.ts:59 | ERP | token da licença (RS256) + módulo NFSE | sim | — | legado | 401 → 400 | — |
| 55 | GET | `/erp/fiscal/nfse/habilitacao` | features/fiscal/fiscal-nfse.controller.ts:95 | ERP | token da licença (RS256) + módulo NFSE | sim | — | legado | 401 → 200 | — |
| 56 | GET | `/erp/fiscal/nfse/municipio` | features/fiscal/fiscal-nfse.controller.ts:85 | ERP | token da licença (RS256) + módulo NFSE | sim | — | legado | 401 → 200 | — |
| 57 | POST | `/erp/heartbeat` | features/erp/erp-licenca.controller.ts:46 | ERP | token da licença OPCIONAL | — | — | legado | 201 → 201 | — |
| 58 | POST | `/erp/identificar` | features/erp/erp-cobranca.controller.ts:33 | Site público (`/contratar`) | aberta | — | — | legado | 201 → 201 | — |
| 59 | GET | `/erp/plano/:licencaId` | features/erp/erp-cobranca.controller.ts:19 | ERP | aberta | — | — | legado | 200 → 200 | — |
| 60 | GET | `/erp/planos-publicos` | features/erp/erp-cobranca.controller.ts:27 | Site público (`/contratar`) | aberta | — | — | legado | 200 → 200 | — |
| 61 | POST | `/erp/usuario/alterar-senha` | features/erp/erp-usuario.controller.ts:38 | ERP | token da licença (RS256) | — | — | legado | 401 → 201 | — |
| 62 | GET | `/erp/usuario/confirmar-email` | features/erp/erp-usuario.controller.ts:55 | Página `/confirmar-email` do painel | token da licença (RS256) | — | — | legado | 401 → 200 | — |
| 63 | GET | `/erp/usuario/dados` | features/erp/erp-usuario.controller.ts:17 | ERP | token da licença (RS256) | — | — | legado | 401 → 200 | — |
| 64 | POST | `/erp/usuario/solicitar-novo-email` | features/erp/erp-usuario.controller.ts:46 | ERP | token da licença (RS256) | — | — | legado | 401 → 201 | — |
| 65 | GET | `/erp/usuario/titular` | features/erp/erp-usuario.controller.ts:25 | ERP | token da licença (RS256) | — | — | legado | 401 → 200 | — |
| 66 | PUT | `/erp/usuario/titular` | features/erp/erp-usuario.controller.ts:30 | ERP | token da licença (RS256) | — | — | legado | 401 → 200 | — |
| 67 | POST | `/erp/validar` | features/erp/erp-licenca.controller.ts:52 | ERP | aberta | — | — | legado | 201 → 201 | — |
| 68 | POST | `/financeiro/cobranca` | features/financeiro/financeiro.controller.ts:104 | Painel (repasse público de renovação) | aberta | — | — | legado | 201 → 201 | — |
| 69 | GET | `/financeiro/cobrancas` | features/financeiro/financeiro.controller.ts:51 | Painel (admin) | JWT do painel + perfil ADMIN | — | — | legado | 401 → 200 | — |
| 70 | POST | `/financeiro/confirmar` | features/financeiro/financeiro.controller.ts:91 | Painel (admin) | JWT do painel + perfil ADMIN | — | — | legado | 401 → 201 | — |
| 71 | GET | `/financeiro/historico/cliente/:clienteId` | features/financeiro/financeiro.controller.ts:69 | Painel (admin) | JWT do painel + perfil ADMIN | — | — | legado | 401 → 200 | — |
| 72 | GET | `/financeiro/historico/licenca/:licencaId` | features/financeiro/financeiro.controller.ts:74 | Painel (admin) | JWT do painel + perfil ADMIN | — | — | legado | 401 → 200 | — |
| 73 | GET | `/financeiro/inadimplentes` | features/financeiro/financeiro.controller.ts:35 | Painel (admin) | JWT do painel + perfil ADMIN | — | — | legado | 401 → 200 | — |
| 74 | GET | `/financeiro/pagamentos` | features/financeiro/financeiro.controller.ts:40 | Painel (admin) | JWT do painel + perfil ADMIN | — | — | legado | 401 → 200 | — |
| 75 | GET | `/financeiro/plano/:licencaId` | features/financeiro/financeiro.controller.ts:98 | Painel (repasse público de renovação) | aberta | — | — | legado | 200 → 200 | — |
| 76 | GET | `/financeiro/receita` | features/financeiro/financeiro.controller.ts:58 | Painel (admin) | JWT do painel + perfil ADMIN | — | — | legado | 401 → 200 | — |
| 77 | GET | `/financeiro/resumo` | features/financeiro/financeiro.controller.ts:30 | Painel (admin) | JWT do painel + perfil ADMIN | — | — | legado | 401 → 200 | — |
| 78 | GET | `/financeiro/transacoes/cliente/:clienteId` | features/financeiro/financeiro.controller.ts:79 | Painel (admin) | JWT do painel + perfil ADMIN | — | — | legado | 401 → 200 | — |
| 79 | GET | `/financeiro/transacoes/licenca/:licencaId` | features/financeiro/financeiro.controller.ts:84 | Painel (admin) | JWT do painel + perfil ADMIN | — | — | legado | 401 → 200 | — |
| 80 | POST | `/financeiro/webhook/asaas` | features/financeiro/financeiro.controller.ts:121 | Asaas (webhook) | aberta | — | — | legado | 201 → 201 | — |
| 81 | POST | `/financeiro/webhook/stripe` | features/financeiro/financeiro.controller.ts:110 | Stripe (webhook) | aberta | — | — | legado | 201 → 201 | — |
| 82 | POST | `/fiscal/clientes/:id/nfse-rota` | features/fiscal/fiscal-admin.controller.ts:175 | Painel (admin) | JWT do painel (sem `@Roles`) | — | — | legado | 401 → 400 | — |
| 83 | GET | `/fiscal/clientes/:id/saude` | features/fiscal/fiscal-admin.controller.ts:112 | Painel (admin) | JWT do painel (sem `@Roles`) | — | — | legado | 401 → 200 | — |
| 84 | POST | `/fiscal/excedentes/fechar` | features/fiscal/fiscal-admin.controller.ts:96 | Painel (admin) | JWT do painel (sem `@Roles`) | — | — | legado | 401 → 201 | — |
| 85 | GET | `/fiscal/licencas/:id/consumo` | features/fiscal/fiscal-admin.controller.ts:56 | Painel (admin) | JWT do painel (sem `@Roles`) | — | — | legado | 401 → 200 | — |
| 86 | GET | `/fiscal/licencas/:id/franquia` | features/fiscal/fiscal-admin.controller.ts:70 | Painel (admin) | JWT do painel (sem `@Roles`) | — | — | legado | 401 → 200 | — |
| 87 | POST | `/fiscal/licencas/:id/notas-extras` | features/fiscal/fiscal-admin.controller.ts:63 | Painel (admin) | JWT do painel (sem `@Roles`) | — | — | legado | 401 → 400 | — |
| 88 | GET | `/fiscal/municipios` | features/fiscal/fiscal-admin.controller.ts:150 | Painel (admin) | JWT do painel (sem `@Roles`) | — | — | legado | 401 → 200 | — |
| 89 | PATCH | `/fiscal/municipios/:ibge` | features/fiscal/fiscal-admin.controller.ts:161 | Painel (admin) | JWT do painel (sem `@Roles`) | — | — | legado | 401 → 200 | — |
| 90 | POST | `/fiscal/municipios/:ibge/atualizar` | features/fiscal/fiscal-admin.controller.ts:156 | Painel (admin) | JWT do painel (sem `@Roles`) | — | — | legado | 401 → 201 | — |
| 91 | GET | `/licenca` | features/dispositivos/dispositivo.controller.ts:45 | Painel (admin) | JWT do painel (sem `@Roles`) | — | — | legado | 401 → 200 | — |
| 92 | POST | `/licenca` | features/dispositivos/dispositivo.controller.ts:55 | Painel (admin) | JWT do painel (sem `@Roles`) | — | — | legado | 401 → 201 | — |
| 93 | DELETE | `/licenca/:id` | features/dispositivos/dispositivo.controller.ts:72 | Painel (admin) | JWT do painel (sem `@Roles`) | — | — | legado | 401 → 200 | — |
| 94 | GET | `/licenca/:id` | features/dispositivos/dispositivo.controller.ts:66 | Painel (admin) | JWT do painel (sem `@Roles`) | — | — | legado | 401 → 200 | — |
| 95 | PATCH | `/licenca/:id/adicionar-extra` | features/dispositivos/dispositivo.controller.ts:128 | Painel (admin) | JWT do painel (sem `@Roles`) | — | — | legado | 401 → 200 | — |
| 96 | PATCH | `/licenca/:id/bloquear` | features/dispositivos/dispositivo.controller.ts:138 | Painel (admin) | JWT do painel (sem `@Roles`) | — | — | legado | 401 → 200 | — |
| 97 | PATCH | `/licenca/:id/cortesia` | features/dispositivos/dispositivo.controller.ts:118 | Painel (admin) | JWT do painel (sem `@Roles`) | — | — | legado | 401 → 200 | — |
| 98 | PATCH | `/licenca/:id/reativar` | features/dispositivos/dispositivo.controller.ts:153 | Painel (admin) | JWT do painel (sem `@Roles`) | — | — | legado | 401 → 200 | — |
| 99 | PATCH | `/licenca/:id/remover-extra` | features/dispositivos/dispositivo.controller.ts:133 | Painel (admin) | JWT do painel (sem `@Roles`) | — | — | legado | 401 → 200 | — |
| 100 | POST | `/licenca/:id/renovar` | features/dispositivos/dispositivo.controller.ts:113 | Painel (admin) | JWT do painel (sem `@Roles`) | — | — | legado | 401 → 201 | — |
| 101 | PATCH | `/licenca/:id/resetar-usuarios` | features/dispositivos/dispositivo.controller.ts:123 | Painel (admin) | JWT do painel (sem `@Roles`) | — | — | legado | 401 → 200 | — |
| 102 | PATCH | `/licenca/:id/revogar` | features/dispositivos/dispositivo.controller.ts:148 | Painel (admin) | JWT do painel (sem `@Roles`) | — | — | legado | 401 → 200 | — |
| 103 | PATCH | `/licenca/:id/suspender` | features/dispositivos/dispositivo.controller.ts:143 | Painel (admin) | JWT do painel (sem `@Roles`) | — | — | legado | 401 → 200 | — |
| 104 | PATCH | `/licenca/:id/trocar-dispositivo` | features/dispositivos/dispositivo.controller.ts:158 | Painel (admin) | JWT do painel (sem `@Roles`) | — | — | legado | 401 → 200 | — |
| 105 | PATCH | `/licenca/:id/trocar-plano` | features/dispositivos/dispositivo.controller.ts:163 | Painel (admin) | JWT do painel (sem `@Roles`) | — | — | legado | 401 → 200 | — |
| 106 | GET | `/licenca/alertas` | features/dispositivos/dispositivo.controller.ts:39 | Painel (admin) | JWT do painel (sem `@Roles`) | — | — | legado | 401 → 200 | — |
| 107 | POST | `/licenca/auto-cadastro` | features/dispositivos/dispositivo.controller.ts:79 | ERP antigo (duplicada de `/erp/*`) | aberta | — | — | legado | 202 → 202 | — |
| 108 | GET | `/licenca/chave-publica` | features/dispositivos/dispositivo.controller.ts:27 | ERP antigo (duplicada de `/erp/*`) | aberta | — | — | legado | 200 → 200 | — |
| 109 | GET | `/licenca/cliente/:clienteId` | features/dispositivos/dispositivo.controller.ts:60 | Painel (admin) | JWT do painel (sem `@Roles`) | — | — | legado | 401 → 200 | — |
| 110 | POST | `/licenca/conectar` | features/dispositivos/dispositivo.controller.ts:86 | ERP antigo (duplicada de `/erp/*`) | aberta | — | — | legado | 201 → 201 | — |
| 111 | POST | `/licenca/desconectar` | features/dispositivos/dispositivo.controller.ts:92 | ERP antigo (duplicada de `/erp/*`) | aberta | — | — | legado | 201 → 201 | — |
| 112 | POST | `/licenca/heartbeat` | features/dispositivos/dispositivo.controller.ts:100 | ERP antigo (duplicada de `/erp/*`) | token da licença OPCIONAL | — | — | legado | 201 → 201 | — |
| 113 | GET | `/licenca/planos` | features/dispositivos/dispositivo.controller.ts:33 | Painel (admin) | JWT do painel (sem `@Roles`) | — | — | legado | 401 → 200 | — |
| 114 | POST | `/licenca/renovacao/checkout` | features/renovacao/renovacao.controller.ts:55 | Página pública de renovação | aberta + limite de chamadas | — | — | legado | 201 → 201 | — |
| 115 | POST | `/licenca/renovacao/cobranca` | features/renovacao/renovacao.controller.ts:42 | Página pública de renovação | aberta + limite de chamadas | — | — | legado | 201 → 201 | — |
| 116 | GET | `/licenca/renovacao/cobranca/:id` | features/renovacao/renovacao.controller.ts:65 | Página pública de renovação | aberta + limite de chamadas | — | — | legado | 200 → 200 | — |
| 117 | POST | `/licenca/renovacao/planos` | features/renovacao/renovacao.controller.ts:28 | Página pública de renovação | aberta + limite de chamadas | — | — | legado | 201 → 201 | — |
| 118 | POST | `/licenca/validar` | features/dispositivos/dispositivo.controller.ts:107 | ERP antigo (duplicada de `/erp/*`) | aberta | — | — | legado | 201 → 201 | — |
| 119 | GET | `/modulo` | features/modulo/modulo.controller.ts:70 | Painel (admin) | JWT do painel + perfil ADMIN | — | — | legado | 401 → 200 | — |
| 120 | PATCH | `/modulo/:identificador` | features/modulo/modulo.controller.ts:80 | Painel (admin) | JWT do painel + perfil ADMIN | — | — | legado | 401 → 404 | — |
| 121 | GET | `/modulo/licenca/:licencaId` | features/modulo/modulo.controller.ts:97 | Painel (admin) | JWT do painel + perfil ADMIN | — | — | legado | 401 → 404 | — |
| 122 | POST | `/modulo/licenca/:licencaId/extra` | features/modulo/modulo.controller.ts:104 | Painel (admin) | JWT do painel + perfil ADMIN | — | — | legado | 401 → 400 | — |
| 123 | DELETE | `/modulo/licenca/:licencaId/extra/:identificador` | features/modulo/modulo.controller.ts:155 | Painel (admin) | JWT do painel + perfil ADMIN | — | — | legado | 401 → 404 | — |
| 124 | GET | `/notificacao/aparelhos` | common/notificacao/notificacao.controller.ts:40 | Painel (admin) | JWT do painel + perfil ADMIN | — | — | legado | 401 → 200 | — |
| 125 | GET | `/notificacao/config` | common/notificacao/notificacao.controller.ts:30 | Painel (admin) | JWT do painel + perfil ADMIN | — | — | legado | 401 → 200 | — |
| 126 | POST | `/notificacao/desinscrever` | common/notificacao/notificacao.controller.ts:63 | Painel (admin) | JWT do painel + perfil ADMIN | — | — | legado | 401 → 201 | — |
| 127 | POST | `/notificacao/inscrever` | common/notificacao/notificacao.controller.ts:45 | Painel (admin) | JWT do painel + perfil ADMIN | — | — | legado | 401 → 500 | — |
| 128 | POST | `/notificacao/teste` | common/notificacao/notificacao.controller.ts:74 | Painel (admin) | JWT do painel + perfil ADMIN | — | — | legado | 401 → 201 | — |
| 129 | GET | `/parceiro` | features/parceiro/parceiro.controller.ts:21 | Painel (admin) | JWT do painel + perfil ADMIN | — | — | legado | 401 → 200 | — |
| 130 | POST | `/parceiro` | features/parceiro/parceiro.controller.ts:46 | Painel (admin) | JWT do painel + perfil ADMIN | — | — | legado | 401 → 201 | — |
| 131 | GET | `/parceiro/:id` | features/parceiro/parceiro.controller.ts:41 | Painel (admin) | JWT do painel + perfil ADMIN | — | — | legado | 401 → 200 | — |
| 132 | PUT | `/parceiro/:id` | features/parceiro/parceiro.controller.ts:51 | Painel (admin) | JWT do painel + perfil ADMIN | — | — | legado | 401 → 200 | — |
| 133 | PATCH | `/parceiro/:id/desativar` | features/parceiro/parceiro.controller.ts:56 | Painel (admin) | JWT do painel + perfil ADMIN | — | — | legado | 401 → 200 | — |
| 134 | PATCH | `/parceiro/:id/reativar` | features/parceiro/parceiro.controller.ts:61 | Painel (admin) | JWT do painel + perfil ADMIN | — | — | legado | 401 → 200 | — |
| 135 | GET | `/parceiro/comissoes` | features/parceiro/parceiro.controller.ts:26 | Painel (admin) | JWT do painel + perfil ADMIN | — | — | legado | 401 → 200 | — |
| 136 | POST | `/parceiro/comissoes/pagar` | features/parceiro/parceiro.controller.ts:75 | Painel (admin) | JWT do painel + perfil ADMIN | — | — | legado | 401 → 201 | — |
| 137 | GET | `/parceiro/repasse` | features/parceiro/parceiro.controller.ts:36 | Painel (admin) | JWT do painel + perfil ADMIN | — | — | legado | 401 → 200 | — |
| 138 | PATCH | `/parceiro/vincular-cliente` | features/parceiro/parceiro.controller.ts:69 | Painel (admin) | JWT do painel + perfil ADMIN | — | — | legado | 401 → 200 | — |
| 139 | GET | `/plano` | features/plano/plano.controller.ts:26 | Painel (admin) | JWT do painel + perfil ADMIN | — | — | legado | 401 → 200 | — |
| 140 | POST | `/plano` | features/plano/plano.controller.ts:38 | Painel (admin) | JWT do painel + perfil ADMIN | — | — | legado | 401 → 201 | — |
| 141 | GET | `/plano/:id` | features/plano/plano.controller.ts:32 | Painel (admin) | JWT do painel + perfil ADMIN | — | — | legado | 401 → 200 | — |
| 142 | PUT | `/plano/:id` | features/plano/plano.controller.ts:43 | Painel (admin) | JWT do painel + perfil ADMIN | — | — | legado | 401 → 200 | — |
| 143 | PATCH | `/plano/:id/desativar` | features/plano/plano.controller.ts:57 | Painel (admin) | JWT do painel + perfil ADMIN | — | — | legado | 401 → 200 | — |
| 144 | PATCH | `/plano/:id/reativar` | features/plano/plano.controller.ts:62 | Painel (admin) | JWT do painel + perfil ADMIN | — | — | legado | 401 → 200 | — |
| 145 | POST | `/plano/:id/sincronizar-stripe` | features/plano/plano.controller.ts:52 | Painel (admin) | JWT do painel + perfil ADMIN | — | — | legado | 401 → 201 | — |
| 146 | POST | `/renovacao/admin/cobranca-pix` | features/renovacao/renovacao-admin.controller.ts:24 | Painel (admin) | JWT do painel + perfil ADMIN | — | — | legado | 401 → 201 | — |
| 147 | GET | `/usuario` | features/usuario/usuario.controller.ts:26 | Painel (admin) | JWT do painel + perfil ADMIN | — | — | legado | 401 → 200 | — |
| 148 | POST | `/usuario` | features/usuario/usuario.controller.ts:31 | Painel (admin) | JWT do painel + perfil ADMIN | — | — | legado | 401 → 201 | — |
| 149 | DELETE | `/usuario/:id` | features/usuario/usuario.controller.ts:41 | Painel (admin) | JWT do painel + perfil ADMIN | — | — | legado | 401 → 200 | — |
| 150 | PUT | `/usuario/:id` | features/usuario/usuario.controller.ts:36 | Painel (admin) | JWT do painel + perfil ADMIN | — | — | legado | 401 → 200 | — |

> Observações sobre a tabela: as 5 rotas "(herdado)" de `nfe` e `nfce` são o mesmo código
> (`FiscalErpControllerBase`). `GET /erp/usuario/confirmar-email` aparece com **401 sem token**: é o achado A1.
> `POST /notificacao/inscrever` deu **500** com corpo vazio (o controller lê `body.keys.p256dh` sem validar; rota do
> painel, achado A8). `PATCH /modulo/:identificador` e `GET /modulo/licenca/:licencaId` deram 404 porque usam o banco
> direto e o banco de teste estava vazio (esperado).

### 3.3. Adaptador `legado-erp` (`apps/api`) — 18 métodos, 23 caminhos (desligado: o nginx não manda nada para ele)

`RotaDoErpLegada` = token da licença RS256, **sem** exigir `X-ERP-Versao` (o ERP antigo não manda), erro no formato do
legado. `RotaDoAdmin` = token do painel **com** papel `ADMIN`. `RotaPublica` = sem token (o link assinado do arquivo).

| Método | Caminho | Arquivo:linha (`apps/api/src/modulos/legado-erp/`) | Segurança |
|---|---|---|---|
| GET | `/backups` | backup/backups-legado.controller.ts:35 | RotaDoAdmin |
| GET | `/backups/:licencaId/eventos` | backup/backups-legado.controller.ts:41 | RotaDoAdmin |
| POST | `/backups/:licencaId/url-download` | backup/backups-legado.controller.ts:47 | RotaDoAdmin |
| POST | `/erp/backup/confirmar` | backup/erp-backup-legado.controller.ts:51 | MaquinaNaoRevogadaGuard RotaDoErpLegada |
| GET | `/erp/backup/status` | backup/erp-backup-legado.controller.ts:59 | MaquinaNaoRevogadaGuard RotaDoErpLegada |
| POST | `/erp/backup/url-download` | backup/erp-backup-legado.controller.ts:65 | MaquinaNaoRevogadaGuard RotaDoErpLegada |
| POST | `/erp/backup/url-upload` | backup/erp-backup-legado.controller.ts:36 | MaquinaNaoRevogadaGuard RotaDoErpLegada |
| POST | `/erp/fiscal/ativacao` | fiscal/config-legado.controller.ts:51 | ErpFiscalGuard SemModuloFiscal RotaDoErpLegada |
| POST | `/erp/fiscal/certificado` | fiscal/config-legado.controller.ts:43 | ErpFiscalGuard SemModuloFiscal RotaDoErpLegada |
| GET | `/erp/fiscal/config` | fiscal/config-legado.controller.ts:37 | ErpFiscalGuard SemModuloFiscal RotaDoErpLegada |
| POST | `/erp/fiscal/csc` | fiscal/config-legado.controller.ts:68 | ErpFiscalGuard SemModuloFiscal RotaDoErpLegada |
| GET | `/erp/fiscal/franquia` | fiscal/nao-suportado-legado.controller.ts:26 | RotaDoErpLegada |
| ALL | `/erp/fiscal/nfce` | fiscal/nao-suportado-legado.controller.ts:18 | RotaDoErpLegada |
| ALL | `/erp/fiscal/nfce/*path` | fiscal/nao-suportado-legado.controller.ts:18 | RotaDoErpLegada |
| GET | `/erp/fiscal/nfe/arquivo/:assinatura` | fiscal/arquivo-legado.controller.ts:36 | RotaPublica |
| POST | `/erp/fiscal/nfe/cancelar` | fiscal/nfe-legado.controller.ts:74 | ErpFiscalGuard RotaDoErpLegada |
| POST | `/erp/fiscal/nfe/carta-correcao` | fiscal/nfe-legado.controller.ts:105 | ErpFiscalGuard RotaDoErpLegada |
| GET | `/erp/fiscal/nfe/consultar` | fiscal/nfe-legado.controller.ts:65 | ErpFiscalGuard RotaDoErpLegada |
| GET | `/erp/fiscal/nfe/consumo` | fiscal/nao-suportado-legado.controller.ts:26 | RotaDoErpLegada |
| POST | `/erp/fiscal/nfe/emitir` | fiscal/nfe-legado.controller.ts:46 | ErpFiscalGuard RotaDoErpLegada |
| POST | `/erp/fiscal/nfe/inutilizar` | fiscal/nfe-legado.controller.ts:83 | ErpFiscalGuard RotaDoErpLegada |
| ALL | `/erp/fiscal/nfse` | fiscal/nao-suportado-legado.controller.ts:18 | RotaDoErpLegada |
| ALL | `/erp/fiscal/nfse/*path` | fiscal/nao-suportado-legado.controller.ts:18 | RotaDoErpLegada |

Rota que **só existe no adaptador**: `GET /erp/fiscal/nfe/arquivo/:assinatura` (o download por link assinado que
substitui os links da Focus; testado em V6, teste 38).

### 3.4. Sistema novo `/v2` (`apps/api`) — 37 rotas (o nginx já manda `/v2/` para o sistema novo)

`RotaDoErp` = token RS256 **e** `X-ERP-Versao` obrigatório; sucesso em `{ data }`, erro em `{ erro }`.

| Método | Caminho | Arquivo:linha (`apps/api/src/`) | Segurança | Quem chama |
|---|---|---|---|---|
| GET | `/v2/backups` | modulos/backup/http/backups.controller.ts:24 | RotaDoAdmin | painel/admin |
| POST | `/v2/backups/:licencaId/downloads` | modulos/backup/http/backups.controller.ts:38 | RotaDoAdmin | painel/admin |
| GET | `/v2/backups/:licencaId/eventos` | modulos/backup/http/backups.controller.ts:31 | RotaDoAdmin | painel/admin |
| POST | `/v2/erp/backups/envios` | modulos/backup/http/erp-backups.controller.ts:48 | MaquinaNaoRevogadaGuard RotaDoErp | ERP futuro (ainda não chama) |
| POST | `/v2/erp/backups/envios/:uploadId/confirmar` | modulos/backup/http/erp-backups.controller.ts:67 | MaquinaNaoRevogadaGuard RotaDoErp | ERP futuro (ainda não chama) |
| POST | `/v2/erp/backups/restauracoes` | modulos/backup/http/erp-backups.controller.ts:75 | MaquinaNaoRevogadaGuard RotaDoErp | ERP futuro (ainda não chama) |
| GET | `/v2/erp/backups/status` | modulos/backup/http/erp-backups.controller.ts:41 | MaquinaNaoRevogadaGuard RotaDoErp | ERP futuro (ainda não chama) |
| GET | `/v2/erp/fiscal/config` | modulos/fiscal/http/erp-fiscal.controller.ts:25 | ErpFiscalGuard RotaDoErp SemModuloFiscal | ERP futuro (ainda não chama) |
| POST | `/v2/erp/fiscal/nfe` | modulos/fiscal/http/erp-nfe.controller.ts:59 | ErpFiscalGuard RotaDoErp | ERP futuro (ainda não chama) |
| GET | `/v2/erp/fiscal/nfe/:ref` | modulos/fiscal/http/erp-nfe.controller.ts:81 | ErpFiscalGuard RotaDoErp | ERP futuro (ainda não chama) |
| POST | `/v2/erp/fiscal/nfe/:ref/cancelamento` | modulos/fiscal/http/erp-nfe-eventos.controller.ts:67 | ErpFiscalGuard RotaDoErp | ERP futuro (ainda não chama) |
| GET | `/v2/erp/fiscal/nfe/:ref/cancelamento/xml` | modulos/fiscal/http/erp-nfe-arquivos.controller.ts:73 | ErpFiscalGuard RotaDoErp | ERP futuro (ainda não chama) |
| POST | `/v2/erp/fiscal/nfe/:ref/carta-correcao` | modulos/fiscal/http/erp-nfe-eventos.controller.ts:87 | ErpFiscalGuard RotaDoErp | ERP futuro (ainda não chama) |
| GET | `/v2/erp/fiscal/nfe/:ref/carta-correcao/:sequencia/pdf` | modulos/fiscal/http/erp-nfe-arquivos.controller.ts:93 | ErpFiscalGuard RotaDoErp | ERP futuro (ainda não chama) |
| GET | `/v2/erp/fiscal/nfe/:ref/carta-correcao/:sequencia/xml` | modulos/fiscal/http/erp-nfe-arquivos.controller.ts:83 | ErpFiscalGuard RotaDoErp | ERP futuro (ainda não chama) |
| GET | `/v2/erp/fiscal/nfe/:ref/danfe` | modulos/fiscal/http/erp-nfe-arquivos.controller.ts:63 | ErpFiscalGuard RotaDoErp | ERP futuro (ainda não chama) |
| GET | `/v2/erp/fiscal/nfe/:ref/xml` | modulos/fiscal/http/erp-nfe-arquivos.controller.ts:53 | ErpFiscalGuard RotaDoErp | ERP futuro (ainda não chama) |
| POST | `/v2/erp/fiscal/nfe/conferir` | modulos/fiscal/http/erp-nfe.controller.ts:46 | ErpFiscalGuard RotaDoErp | ERP futuro (ainda não chama) |
| POST | `/v2/erp/fiscal/nfe/inutilizacao` | modulos/fiscal/http/erp-nfe-eventos.controller.ts:106 | ErpFiscalGuard RotaDoErp | ERP futuro (ainda não chama) |
| POST | `/v2/fiscal/certificados` | modulos/fiscal/http/certificados.controller.ts:24 | RotaDoAdmin | painel/admin |
| GET | `/v2/fiscal/certificados/:cnpj` | modulos/fiscal/http/certificados.controller.ts:37 | RotaDoAdmin | painel/admin |
| GET | `/v2/fiscal/eu` | modulos/fiscal/http/eu.controller.ts:23 | RotaDoAdmin | painel/admin |
| POST | `/v2/fiscal/nfe` | modulos/fiscal/http/nfe.controller.ts:37 | RotaDoAdmin | painel/admin |
| GET | `/v2/fiscal/nfe/:ref` | modulos/fiscal/http/nfe.controller.ts:50 | RotaDoAdmin | painel/admin |
| POST | `/v2/fiscal/nfe/:ref/cancelamento` | modulos/fiscal/http/eventos.controller.ts:49 | RotaDoAdmin | painel/admin |
| GET | `/v2/fiscal/nfe/:ref/cancelamento/xml` | modulos/fiscal/http/arquivos.controller.ts:75 | RotaDoAdmin | painel/admin |
| POST | `/v2/fiscal/nfe/:ref/carta-correcao` | modulos/fiscal/http/eventos.controller.ts:74 | RotaDoAdmin | painel/admin |
| GET | `/v2/fiscal/nfe/:ref/carta-correcao/:sequencia/pdf` | modulos/fiscal/http/arquivos.controller.ts:95 | RotaDoAdmin | painel/admin |
| GET | `/v2/fiscal/nfe/:ref/carta-correcao/:sequencia/xml` | modulos/fiscal/http/arquivos.controller.ts:85 | RotaDoAdmin | painel/admin |
| GET | `/v2/fiscal/nfe/:ref/danfe` | modulos/fiscal/http/arquivos.controller.ts:63 | RotaDoAdmin | painel/admin |
| GET | `/v2/fiscal/nfe/:ref/xml` | modulos/fiscal/http/arquivos.controller.ts:53 | RotaDoAdmin | painel/admin |
| POST | `/v2/fiscal/nfe/conferir` | modulos/fiscal/http/nfe.controller.ts:58 | RotaDoAdmin | painel/admin |
| POST | `/v2/fiscal/nfe/inutilizacao` | modulos/fiscal/http/inutilizacao.controller.ts:28 | RotaDoAdmin | painel/admin |
| GET | `/v2/fiscal/numeracao/:cnpj` | modulos/fiscal/http/numeracao.controller.ts:34 | RotaDoAdmin | painel/admin |
| PUT | `/v2/fiscal/numeracao/:cnpj` | modulos/fiscal/http/numeracao.controller.ts:43 | RotaDoAdmin | painel/admin |
| GET | `/v2/saude` | plataforma/saude/saude.controller.ts:25 | RotaPublica | monitoramento |
| GET | `/v2/saude/versao` | plataforma/saude/saude-versao.controller.ts:32 | RotaPublica | monitoramento |

---

## 4. Validação real, rota por rota, das rotas do legado que o ERP chama

**Legenda:** ✅✅ = validada de verdade contra o legado **com contrato** (a requisição gravada chegou ao código real
do legado e a resposta foi comparada campo a campo) · ✅ = validada pelo **teste de fumaça** (existência, status e
segurança no código real; resposta de negócio não comparada) · ❌ = sem validação de negócio (motivo na coluna).

### 4.1. Backup (fase 1)

| Rota do legado | Validação | Cenários | Resultado no legado | Resultado no adaptador |
|---|---|---|---|---|
| `GET /erp/backup/status` | ✅✅ | S1 a S7 (7) | 7/7 iguais à gravação | 7/7 iguais |
| `POST /erp/backup/url-upload` | ✅✅ | U1 a U23 (23), inclui sem token (U21) e máquina revogada (U22) | 23/23 | 23/23 |
| `POST /erp/backup/confirmar` | ✅✅ | C1 a C6 (6) | 6/6 | 6/6 |
| `POST /erp/backup/url-download` | ✅✅ | D1 a D7 (7) | 7/7 | 7/7 |
| `GET /backups` (painel) | ✅✅ | P1, P7 | 2/2 | 2/2 |
| `GET /backups/:licencaId/eventos` (painel) | ✅✅ | P2, P3 | 2/2 | 2/2 |
| `POST /backups/:licencaId/url-download` (painel) | ✅✅ | P4, P5, P6 | 3/3 | 3/3 |

O R2 foi simulado por um servidor S3 falso local (`servidor-s3-falso.ts`); o banco foi o PostgreSQL local.

### 4.2. Fiscal (fase 3)

| Rota do legado | Validação | Cenários | Legado | Adaptador |
|---|---|---|---|---|
| `POST /erp/fiscal/nfe/emitir` | ✅✅ | E1 a E18, Z1 a Z6 (24) | 24/24 | 24/24 (9 com diferença de propósito, §5.1) |
| `GET /erp/fiscal/nfe/consultar` | ✅✅ | C1 a C6 (6) | 6/6 | 6/6 (3 de propósito) |
| `POST /erp/fiscal/nfe/cancelar` | ✅✅ | K1 a K3 (3) | 3/3 | 3/3 (2 de propósito) |
| `POST /erp/fiscal/nfe/carta-correcao` | ✅✅ | R1 a R3 (3) | 3/3 | 3/3 (1 de propósito) |
| `POST /erp/fiscal/nfe/inutilizar` | ✅✅ | I1 a I3 (3) | 3/3 | 3/3 (2 de propósito; as 3 com `uf` acrescentada) |
| `GET /erp/fiscal/config` | ✅✅ | G1 a G4 (4) | 4/4 | 4/4 (3 de propósito) |
| `POST /erp/fiscal/certificado` | ✅✅ | T1 a T3 (3) | 3/3 | 3/3 idênticas |
| `POST /erp/fiscal/ativacao` | ✅✅ | A1 a A7 (7) | 7/7 | 7/7 idênticas |
| `POST /erp/fiscal/csc` | ✅✅ | S1 (1) | 1/1 | 1/1 (vira `501`, de propósito) |
| `POST /erp/fiscal/nfce/emitir` | ✅✅ | N1 (1) | 1/1 | 1/1 (vira `501`, de propósito) |
| `GET /erp/fiscal/nfce/consultar`, `POST /erp/fiscal/nfce/{cancelar,inutilizar}` | ✅ | — | fumaça: 401 → 400 | `501` (V6) |
| `GET /erp/fiscal/nfe/consumo`, `GET /erp/fiscal/nfce/consumo` | ✅ | — | fumaça: 401 → 200 | `nfe/consumo` → `503`; `nfce/consumo` → `501` (V6) |
| `GET /erp/fiscal/franquia` | ✅ | — | fumaça: 401 → 200 | `503` (V6) |
| `/erp/fiscal/nfse/{emitir,consultar,cancelar,consumo,habilitacao,municipio}` | ✅ | — | fumaça: 401 → 400 ou 200 | `501` (V6) |

A Focus foi simulada (`focus-falsa.ts`) na gravação do legado; a NotaBig foi simulada no adaptador.
**Por que as rotas `nfce`/`nfse`/`franquia`/`consumo` não têm contrato:** o adaptador não as atende igual (responde
`501`/`503` por decisão do usuário), então gravar o legado não serviria de gabarito; a regra nova está nos testes V6.

### 4.3. Licença, login, usuário e cobrança (fases 4, 5 e 6) — só no legado

Todas existem e responderam no teste de fumaça (V14). **Nenhuma tem gravação de contrato** (ADR-004: grava-se antes
da virada de cada módulo), e a validação do corpo mora nos services, que eram falsos no teste. **Por isso a resposta de
negócio delas NÃO foi verificada.**

| Rota do legado | Validação | Sem token | Com token | Observação |
|---|---|---|---|---|
| `GET /erp/chave-publica` (e `/licenca/chave-publica`) | ✅ | 200 | 200 | Devolve `{ publicKey }` (a chave de teste) |
| `POST /erp/auto-cadastro` (e `/licenca/auto-cadastro`) | ✅ | 202 | 202 | Aberta. Depende de e-mail |
| `GET /erp/auto-cadastro/confirmar` | ✅ | 200 | 200 | Aberta (link do e-mail) |
| `POST /erp/auth/login` · `primeiro-acesso` · `reenviar-link` | ✅ | 201 · 201 · 202 | igual | Abertas |
| `POST /erp/conectar` (e `/licenca/conectar`) | ✅ | 201 | 201 | Aberta (a chave de ativação vai no corpo) |
| `POST /erp/heartbeat` (e `/licenca/heartbeat`) | ✅ | 201 | 201 | Token **opcional** (`ErpLicencaGuardOpcional`) |
| `POST /erp/validar` (e `/licenca/validar`) | ✅ | 201 | 201 | Aberta |
| `POST /erp/desconectar` (e `/licenca/desconectar`) | ✅ | 201 | 201 | Aberta |
| `GET /erp/usuario/{dados,titular}` · `PUT titular` · `POST {alterar-senha,solicitar-novo-email}` | ✅ | 401 | 200/201 | Token da licença |
| `GET /erp/usuario/confirmar-email` | ✅ | **401** | 200 | **Achado A1**: deveria ser aberta |
| `GET /erp/plano/:licencaId` · `POST /erp/cobranca` | ✅ | 200 · 201 | igual | Abertas. Dependem de Stripe/Asaas |
| `GET /erp/planos-publicos` · `POST /erp/{identificar,contratar,contratar-existente}` | ✅ | 200/201 | igual | Abertas; quem chama é o **site** (`/contratar`), não o ERP |

O middleware de versão mínima (PLAT-09) estava montado: **sem `X-ERP-Versao`, nenhuma rota recusou** (comportamento
esperado; o legado só recusa quando o cabeçalho existe e está abaixo da mínima).

---

## 5. Comparação

### 5.1. (a) Legado × adaptador — deveriam ser IDÊNTICAS

**Backup: 50 de 50 gravações idênticas.** O teste do adaptador (`adaptador-confere.integracao.test.ts`) não tem nenhum
ajuste: compara a resposta inteira com a gravação.

**Fiscal: 33 idênticas e 22 com diferença declarada.** Cada diferença está escrita no próprio teste
(`apps/api/testes/fiscal-legado-erp-contrato.test.ts`, campos `ajustar` e `soStatus`), e o teste "nenhuma gravação
ficou de fora" garante que as 55 passaram por ali. A lista completa:

| # | Gravação(ões) | O que muda | Por quê (motivo declarado) |
|---|---|---|---|
| F1 | E2, E3, E4, E5, E9, E12, Z3, C2 | `numero` e `serie` vêm preenchidos mesmo com a nota processando ou rejeitada | A plataforma dá o número no ato (o contador é dela); a Focus só dava depois |
| F2 | C4 | Nota rejeitada consultada traz `numero: 10, serie: 1` | Mesmo motivo do F1 |
| F3 | C3, K1 | Nota cancelada traz `url_pdf` e `url_xml` (links assinados) | Decisão da spec FIS-13 §4.2: nota cancelada tem arquivos |
| F4 | I1 | `url_xml` passa a `null` na inutilização | A NotaBig não devolve arquivo da inutilização |
| F5 | I2 | Chave de idempotência repetida devolve `status: "autorizado"` (o legado devolvia `"erro"`) | **Correção de um bug do legado**: ele guardava o corpo já traduzido e o devolvia torto |
| F6 | I1, I2, I3 | O corpo do teste ganha `uf: "CE"` | **Mudança de contrato de entrada**: a NotaBig exige a UF; sem ela → `400` (achado A5) |
| F7 | E17 | Só o status é comparado (`503` nos dois) | O texto era da Focus |
| F8 | E18 | **`502` vira `503`** | Focus fora do ar dava `502`; NotaBig sem resposta dá `503`. O ERP trata os dois como "tente de novo" |
| F9 | K3, R3 | Só o status é comparado (`422` nos dois) | O texto "Nota fiscal nao autorizada" era da Focus |
| F10 | G1, G3, G4 | Lista de `pendencias` da config muda (sai a do CSC) | NFC-e acabou, então o CSC deixou de ser pendência |
| F11 | S1 (`csc`), N1 (`nfce/emitir`) | `201` vira **`501 DOCUMENTO_NAO_SUPORTADO`** | Decisão do usuário: NFC-e e NFS-e não existem nesta plataforma |
| F12 | Z2 | Mesma resposta (`403`), mas o módulo `NFE` é lido **do banco**, não do token | O sistema novo não confia no token para direito de módulo |

**Diferenças que NÃO estão nas gravações**, mas que o código e os testes de integração (V6) mostram:

| # | Rota | Legado | Adaptador | Declarada? |
|---|---|---|---|---|
| F13 | `GET /erp/fiscal/franquia`, `GET /erp/fiscal/nfe/consumo` | `200` com a franquia/consumo | `503 FRANQUIA_NAO_DISPONIVEL` | Sim: `docs/erp-fiscal-contrato.md` item 7, até a FIS-10 |
| F14 | `* /erp/fiscal/nfce/*`, `* /erp/fiscal/nfse/*` (11 rotas do legado) | Responde (valida o corpo, emite pela Focus) | `501` depois do token, para qualquer método e caminho | Sim: item 6 |
| F15 | Ambiente de produção (`ambiente: 1`) | Emite pela Focus | `409` até a FIS-11 (só homologação) | Sim: item 8 |
| F16 | Nota emitida pela Focus antes da virada | Consulta normal | `404 NOTA_NAO_ENCONTRADA_NA_EMISSORA` | Sim: item 5 |
| F17 | `url_pdf`/`url_xml` | Links da Focus | Links assinados da própria plataforma, 24 h | Sim: item 4 |
| F18 | `numero` mandado no `payload` | Usado | Descartado (a plataforma numera) | Sim: item 2 |
| F19 | `GET /backups*` (3 rotas do painel) com token de usuário **sem** papel `ADMIN` | Passa (o legado não tem `@Roles` ali) | `403 SEM_PERMISSAO` | **Parcial**: é a decisão DV-35 do sistema novo, mas **não está declarada no contrato do backup** nem tem gravação (achado A4) |

**Conclusão (a):** não apareceu **nenhuma diferença sem explicação** entre legado e adaptador. A única que não está
declarada no lugar certo é a F19 (segurança mais rígida no painel do backup).

### 5.2. (b) Legado × `/v2` — diferentes por desenho

O `/v2` é para um ERP **futuro** (o instalado ainda não chama). O mapa:

| Rota antiga | Rota `/v2` | O que muda |
|---|---|---|
| `GET /erp/backup/status` | `GET /v2/erp/backups/status` | Envelope `{ data }` |
| `POST /erp/backup/url-upload` | `POST /v2/erp/backups/envios` | Sem `hwid` no corpo (vem só do token); `201` só com `acao: ENVIAR`, `200` com `PULAR`/`AGUARDANDO_OUTRO_TERMINAL` (o legado dá `201` sempre); `BACKUP_HWID_DIVERGENTE` deixa de existir |
| `POST /erp/backup/confirmar` | `POST /v2/erp/backups/envios/{uploadId}/confirmar` | `uploadId` sai do corpo e vai para a URL; corpo `{ ok, erro? }`; `200` (o legado dá `201`) |
| `POST /erp/backup/url-download` | `POST /v2/erp/backups/restauracoes` | `200` (o legado dá `201`); `{ ciclo? }` |
| `GET /backups`, `GET /backups/:id/eventos` | `GET /v2/backups`, `GET /v2/backups/:id/eventos` | Envelope `{ data }`; exige papel `ADMIN` |
| `POST /backups/:id/url-download` | `POST /v2/backups/:id/downloads` | Corpo `{ ciclo?, sequencia? }`; novo erro `404 BACKUP_ELO_NAO_ENCONTRADO` |
| `GET /erp/fiscal/config` | `GET /v2/erp/fiscal/config` | Envelope `{ data }`, nomes do painel |
| `POST /erp/fiscal/nfe/emitir` | `POST /v2/erp/fiscal/nfe` | `201` criou / `200` já existia; sem `numero`; resposta do painel (não os 16 campos `snake_case` do legado) |
| `GET /erp/fiscal/nfe/consultar?ref=` | `GET /v2/erp/fiscal/nfe/{ref}` | `ref` vai na URL |
| `POST /erp/fiscal/nfe/cancelar` | `POST /v2/erp/fiscal/nfe/{ref}/cancelamento` | `ref` na URL; `200` (o legado dá `201`) |
| `POST /erp/fiscal/nfe/carta-correcao` | `POST /v2/erp/fiscal/nfe/{ref}/carta-correcao` | `ref` na URL; `200` |
| `POST /erp/fiscal/nfe/inutilizar` | `POST /v2/erp/fiscal/nfe/inutilizacao` | `201`/`200` |
| `url_pdf`/`url_xml` (links) | `GET /v2/erp/fiscal/nfe/{ref}/{xml,danfe,cancelamento/xml,carta-correcao/{n}/{xml,pdf}}` | Arquivo pedido com token, bytes puros |
| — | `POST /v2/erp/fiscal/nfe/conferir` | **Só no novo**: confere a NF-e sem emitir |
| `POST /erp/fiscal/certificado`, `ativacao`, `csc` | — (só no painel: `/v2/fiscal/certificados`) | O `.pfx` e a senha deixam de passar pelo ERP |

Regras que valem para **todo** `/v2/erp/*` (`docs/erp-v2-padrao.md`) e que o legado não tem: `X-ERP-Versao`
**obrigatório** (`400 ERP_VERSAO_AUSENTE`, `426 ERP_DESATUALIZADO`); erro sempre em `{ erro: { codigo, mensagem,
detalhes } }` (o legado mistura `{ statusCode, path, message }`, `codigo` solto e `detalhes`); corpo inválido em
**`422 ENTRADA_INVALIDA`** (o legado usa `400`, com `BACKUP_DADOS_INVALIDOS` ou "Estrutura JSON inválida"); códigos do
fiscal novos (`MODULO_FISCAL_NAO_CONTRATADO`, `EMPRESA_FISCAL_NAO_CONFIGURADA`, `CNPJ_DIFERENTE_DA_LICENCA`,
`AMBIENTE_NAO_LIBERADO`, `LICENCA_*`...). O teste V7 confirma que **nenhum** desses códigos novos vaza para as rotas
antigas.

### 5.3. (c) Rotas sem equivalente

- **SÓ NO LEGADO (ERP):** `/erp/chave-publica`, `/erp/auto-cadastro`, `/erp/auto-cadastro/confirmar`,
  `/erp/auth/{login,primeiro-acesso,reenviar-link}`, `/erp/{conectar,desconectar,heartbeat,validar}`,
  `/erp/usuario/*` (6), `/erp/plano/:licencaId`, `/erp/cobranca`, as 6 duplicadas em `/licenca/*`.
  Também `/erp/fiscal/nfse/*` (6), `/erp/fiscal/nfce/*` (5), `franquia` e `consumo`: o adaptador as "atende" só com
  `501`/`503`, então não há equivalente funcional.
- **SÓ NO LEGADO (site e painel):** `/erp/{planos-publicos,identificar,contratar,contratar-existente}`,
  `/licenca/renovacao/*` (4), `/auth/login` e as outras 91 rotas (painel, webhooks do Stripe e do Asaas e os repasses públicos do financeiro: (`/clientes`, `/licenca` admin, `/plano`,
  `/modulo`, `/parceiro`, `/financeiro`, `/fiscal/*` admin, `/notificacao`, `/usuario`, `/endereco`, `/email`,
  `/renovacao/admin`). Recebem o módulo novo nas fases 4 a 6).
- **SÓ NO NOVO:** `GET /erp/fiscal/nfe/arquivo/:assinatura` (adaptador); `POST /v2/erp/fiscal/nfe/conferir` e as
  5 rotas de arquivo `/v2/erp/fiscal/nfe/{ref}/...`; as 16 rotas `/v2/fiscal/*` do painel; `GET /v2/saude` e
  `/v2/saude/versao`.

### 5.4. (d) Documentação × código

| # | Divergência | Onde |
|---|---|---|
| D1 | O plano fala em **146 rotas**; a varredura acha **145 métodos de rota** (150 contando a herança do fiscal duas vezes). Provável que a contagem do plano seja de uma versão anterior (antes/depois de LIC-06 ou da NFS-e). Não afeta nada, mas a referência "146" não serve para conferir inventário | `.agent/docs/_arquitetura/README.md:23` |
| D2 | **8 rotas `/erp/*` não aparecem em nenhum documento de `docs/`**: `POST /erp/auth/reenviar-link`, `GET /erp/auto-cadastro/confirmar`, `GET`/`PUT /erp/usuario/titular`, `GET /erp/usuario/confirmar-email`, `GET /erp/planos-publicos`, `POST /erp/identificar`, `POST /erp/contratar`, `POST /erp/contratar-existente` (as 4 últimas são do site; o `README` do `legado-erp` cita só 2 delas) | `docs/erp-portas-de-entrada.md` §3 |
| D3 | `docs/erp-portas-de-entrada.md` não lista as rotas fiscais: remete ao `erp-fiscal-contrato.md`, que só descreve o que a **ponte nova** faz. As rotas do **legado** `nfse/{habilitacao,municipio,consumo}` e `nfce/consumo`, usadas pelo ERP de hoje, não estão em documento de contrato nenhum (só em planejamentos de `docs/fiscal-v2/`) | `docs/erp-portas-de-entrada.md` §3, `docs/erp-fiscal-contrato.md` |
| D4 | O `README` do `legado-erp` (§3) diz que o fiscal "vai ser atendido na fase 3" e não registra a FIS-13 (a ponte já existe, desligada). Também não cita `nfe/consumo`, `nfse/habilitacao`, `nfse/municipio`, nem a rota nova `nfe/arquivo/:assinatura` | `.agent/docs/legado-erp/README.md` §3 |
| D5 | `docs/erp-fiscal-contrato.md` diz que a `uf` "é a única mudança de contrato", mas a mesma seção lista 8 mudanças. A frase quer dizer "única mudança no que o ERP **envia**"; vale reescrever para não confundir | `docs/erp-fiscal-contrato.md` item 1 |
| D6 | O comentário do controller diz que `confirmar-email` "não precisa de token de licença", mas o `@UseGuards(ErpLicencaGuard)` da classe continua valendo (o `@Public()` só desliga o guard **global**). Código e comentário discordam (achado A1) | `apps/server/src/features/erp/erp-usuario.controller.ts:55-58` |
| D7 | `infra/nginx/rotas.conf` ainda não tem bloco do fiscal (cai no `location /`); o bloco a acrescentar está só no `infra/nginx/README.md` §"Fiscal". Está certo assim (desligado de propósito), mas quem ler só o `rotas.conf` não vê o fiscal | `infra/nginx/rotas.conf` |

---

## 6. Classificação final de cada rota que o ERP (ou o site) chama

| Rota antiga | Legado × adaptador | Legado × `/v2` |
|---|---|---|
| `GET /erp/backup/status` | **IDÊNTICA** | DIFERENTE DE PROPÓSITO (envelope) |
| `POST /erp/backup/url-upload` | **IDÊNTICA** | DIFERENTE DE PROPÓSITO (hwid só do token, status 200/201) |
| `POST /erp/backup/confirmar` | **IDÊNTICA** | DIFERENTE DE PROPÓSITO (`uploadId` na URL, 200) |
| `POST /erp/backup/url-download` | **IDÊNTICA** | DIFERENTE DE PROPÓSITO (200) |
| `GET /backups`, `GET /backups/:id/eventos`, `POST /backups/:id/url-download` | **IDÊNTICA** nas gravações; DIFERENTE DE PROPÓSITO para token sem `ADMIN` (F19, DV-35) | DIFERENTE DE PROPÓSITO |
| `POST /erp/fiscal/nfe/emitir` | DIFERENTE DE PROPÓSITO (F1, F8, F12, F15, F18) | DIFERENTE DE PROPÓSITO |
| `GET /erp/fiscal/nfe/consultar` | DIFERENTE DE PROPÓSITO (F1, F2, F3, F16, F17) | DIFERENTE DE PROPÓSITO |
| `POST /erp/fiscal/nfe/cancelar` | DIFERENTE DE PROPÓSITO (F3, F9, F16) | DIFERENTE DE PROPÓSITO |
| `POST /erp/fiscal/nfe/carta-correcao` | DIFERENTE DE PROPÓSITO (F9, F16) | DIFERENTE DE PROPÓSITO |
| `POST /erp/fiscal/nfe/inutilizar` | DIFERENTE DE PROPÓSITO (F4, F5, **F6: `uf` obrigatória**) | DIFERENTE DE PROPÓSITO |
| `GET /erp/fiscal/config` | DIFERENTE DE PROPÓSITO (F10) | DIFERENTE DE PROPÓSITO |
| `POST /erp/fiscal/certificado` | **IDÊNTICA** (T1-T3) | SÓ NO LEGADO para o ERP (no novo, só o painel) |
| `POST /erp/fiscal/ativacao` | **IDÊNTICA** (A1-A7) | SÓ NO LEGADO para o ERP |
| `POST /erp/fiscal/csc` | DIFERENTE DE PROPÓSITO (`501`, F11) | SÓ NO LEGADO |
| `* /erp/fiscal/nfce/*` (5) | DIFERENTE DE PROPÓSITO (`501`, F11/F14) | SÓ NO LEGADO |
| `* /erp/fiscal/nfse/*` (6) | DIFERENTE DE PROPÓSITO (`501`, F14) | SÓ NO LEGADO |
| `GET /erp/fiscal/franquia`, `GET /erp/fiscal/nfe/consumo` | DIFERENTE DE PROPÓSITO (`503`, F13) | SÓ NO LEGADO |
| `GET /erp/fiscal/nfe/arquivo/:assinatura` | SÓ NO NOVO | — |
| Licença, login, usuário, cobrança, contratação, renovação (§5.3) | SÓ NO LEGADO | SÓ NO LEGADO |

**DIFERENTE SEM EXPLICAÇÃO:** nenhuma.

---

## 7. Conclusão: o que pode virar no nginx

Regras (não mudam com este relatório): a virada só vem com o **Portão A**, os **contratos verdes** e a **decisão do
usuário**; o agente **não** mexe no nginx (`AGENT.md` §6.3, skill `strangler` §5).

| Assunto | Situação técnica | Pode virar agora? | O que falta |
|---|---|---|---|
| Backup (`/erp/backup/*` e `/backups*`) | Contratos 50/50 idênticos, verdes neste container; bloco pronto no `rotas.conf` | **Não ainda** | Portão A (ERP mandando `X-ERP-Versao`, PLAT-12), acesso à VPS, BKP-07, decisão do usuário; nas tarefas, `BACKUP_TAREFAS_NO_LEGADO=false` e `BACKUP_TAREFAS_ATIVAS=true` na mesma janela. Recomendado: resolver ou aceitar o F19 antes |
| Fiscal (`/erp/fiscal/*`) | Contratos 55/55 verdes (22 com diferença declarada); bloco **não** existe no `rotas.conf` | **Não** | FIS-10 (franquia), FIS-11 (produção), FIS-12 (sair da Focus), teste real em homologação com a NotaBig, `FISCAL_URL_ASSINADA_SEGREDO` configurado, **ERP atualizado mandando `uf`**, aviso às lojas sobre NFC-e/NFS-e e sobre notas antigas da Focus |
| Licença, login, usuário, cobrança, painel | Sem módulo novo, sem gravação | **Não** | Fases 4, 5 e 6 |

**Riscos para quando virar:**
1. **Inutilização quebra para o ERP de hoje** (F6/A5): sem `uf`, `400`. Virar o fiscal antes do ERP atualizado faz a
   inutilização falhar em todas as lojas.
2. **NFC-e e NFS-e param** (F14): qualquer loja que emite NFC-e ou NFS-e pelo ERP recebe `501` depois da virada.
3. **Notas antigas viram "não encontradas"** (F16): risco de a loja reemitir e gerar duplicidade fiscal.
4. **Franquia some** (F13): o ERP passa a ler `503` até a FIS-10.
5. **`502` vira `503`** na emissão com a emissora fora do ar (F8): confirmar que o ERP trata `503` como "tente de
   novo com a mesma `ref`" (a doc diz que sim, não há como verificar sem o código do ERP).
6. **Painel do backup**: um usuário do painel com `tipoUsuario` diferente de `ADMIN` perde acesso (F19).

---

## 8. Achados prioritários

| # | Prioridade | Achado | Evidência | Sugestão (não implementada: legado congelado, só bug/segurança) |
|---|---|---|---|---|
| A1 | **Alta** | `GET /erp/usuario/confirmar-email` exige o token da licença, mas é chamada pela página pública `apps/web/src/app/confirmar-email/page.tsx:16` **sem** `Authorization`. A troca de e-mail pelo ERP provavelmente nunca confirma | Fumaça V14: **401** sem token; `erp-usuario.controller.ts`: `@UseGuards(ErpLicencaGuard)` na classe vale mesmo com `@Public()` no método | Bug do legado (permitido corrigir). Mover a rota para um controller sem o guard da classe, com teste. **Confirmar antes em homologação** |
| A2 | Média | O painel repassa `/financeiro/plano-pagamento/:licencaId`, que **não existe** no legado (existe `/financeiro/plano/:licencaId`). A página `/renovar` que usa esse repasse deve receber 404 | `apps/web/src/app/api/financeiro/plano-pagamento/[licencaId]/route.ts:5`; nenhuma rota `plano-pagamento` em `apps/server` | Corrigir o caminho no repasse do painel (ajuste no painel, trilha leve) |
| A3 | Média | 8 rotas `/erp/*` sem documentação (D2), 4 delas usadas pelo ERP | Grep em `docs/` | Acrescentar ao `docs/erp-portas-de-entrada.md` (as do site podem ir num doc do site) |
| A4 | Média | Diferença de segurança F19 (papel `ADMIN` nas rotas `/backups*`) não declarada no contrato do backup | `guarda-de-rotas.ts:41-44` × `backup.controller.ts` sem `@Roles` | Registrar no `README` do contrato do backup ou numa gravação com token sem `ADMIN`, antes da BKP-07 |
| A5 | Alta (para a virada do fiscal) | O ERP instalado não manda `uf` na inutilização | `esquemas-do-legado.ts:53`; V6 ("sem uf → 400") | Condição da virada já registrada no `infra/nginx/README.md`; manter no checklist |
| A6 | Baixa | As rotas do painel `/backups*`, `/endereco*`, `/fiscal/*` (admin) e `/licenca` (admin) **não têm `@Roles('ADMIN')`** no legado: qualquer token válido do painel passa | Varredura V1; fumaça V14 (com token admin passaram; sem `@Roles` não há conferência de perfil) | Segurança do legado: avaliar se existe `tipoUsuario` diferente de `ADMIN` em produção; se existir, é correção de segurança |
| A7 | Baixa | Contagem "146 rotas" do plano não bate (D1) | V1 | Atualizar a referência ou registrar a contagem por método |
| A8 | Baixa | `POST /notificacao/inscrever` com corpo vazio dá **500** (lê `body.keys.p256dh` sem validar) | Fumaça V14 | Bug pequeno do legado (painel) |
| A9 | Baixa | Docs desatualizados: `README` do `legado-erp` sem a FIS-13 (D4) e frase "única mudança" (D5) | — | Ajuste de docs |

---

## 9. Como reproduzir

```bash
# 1) Ambiente (uma vez por container)
npm ci --no-audit --no-fund
pg_ctlcluster 16 main start
su postgres -c "psql -c \"ALTER USER postgres PASSWORD '<senha-local>'\""
export TESTE_DATABASE_URL=postgresql://postgres:<senha-local>@localhost:5432/postgres   # banco LOCAL descartável
npm run prisma:gerar --workspace=apps/api

# 2) Contratos e integração do adaptador (V2 a V8), dentro de apps/api
npx vitest run --project integracao src/modulos/legado-erp testes/fiscal-legado-erp-contrato.test.ts \
  testes/fiscal-legado-erp.test.ts testes/fiscal-legado-erp-codigos.test.ts

# 3) Rotas /v2 do ERP (V9 e V10), dentro de apps/api
npx vitest run src/modulos/fiscal/testes/rotas-v2-erp.test.ts testes/rotas-do-erp-padrao.test.ts

# 4) Suíte completa e checagens (V11 a V13), na raiz
npm run test:api
npm run typecheck --workspace=apps/api && npm run fronteiras --workspace=apps/api && npm run openapi:conferir --workspace=apps/api
npm test --workspace=apps/server && npx tsc --noEmit -p apps/server/tsconfig.json
```

A varredura estática (V1) e o teste de fumaça (V14) foram scripts descartáveis, fora do repositório (regra de não
criar código fora de spec). O §2.3 descreve exatamente o que o teste de fumaça monta; ele pode virar um teste
permanente do `apps/api/testes/contrato/` se o usuário quiser (sugestão, não feito).
