# Adaptador do ERP antigo (`legado-erp`) — Visão geral

> Descreve **o que existe hoje** (commit `981fa71`, levantado em 2026-11-30) e o **destino no Plano de Refatoração**. Mantido pelo time: o agente só propõe mudanças.
>
> **Atualização (2026-12-03, aprovada pelo usuário):** o módulo nasceu em `apps/api/src/modulos/legado-erp/` com as rotas do backup (§3).

## 1. O que é

O módulo que mantém o **ERP antigo** funcionando durante a migração. Ele atende as rotas antigas (`/erp/*` e `/licenca/*`) **com o mesmo caminho, segurança e formato de resposta** do legado, traduzindo cada chamada para os casos de uso dos módulos novos. Não tem tabela nem regra de negócio. É apagado na fase 7, quando nenhuma loja chamar mais as rotas antigas.

## 2. Lugar no plano

| Campo | Valor |
|-------|-------|
| Camada | **Fora** do desenho: lê o `index.ts` de qualquer módulo; **nenhum módulo depende dele** |
| Fase da migração | Cresce junto com cada módulo (fases 1 a 6); some na fase 7 |
| Tabelas que são dele | nenhuma |
| Publica (eventos) | nenhum |
| Testes | **testes de contrato**: requisições e respostas reais do legado, gravadas (skill `strangler` §2) |

## 3. Rotas antigas e o módulo que vai atendê-las

| Rotas antigas (hoje no legado) | Módulo novo |
|--------------------------------|-------------|
| `POST /erp/backup/{url-upload,confirmar,url-download}`, `GET /erp/backup/status` e as do painel `GET /backups`, `GET /backups/:licencaId/eventos`, `POST /backups/:licencaId/url-download` | `backup` (fase 1) — **atendidas pelo adaptador (BKP-05, 2026-12-02)**, com as 50 gravações de contrato verdes; o nginx ainda manda para o legado até a virada (BKP-07) |
| `/erp/fiscal/nfe/*`, `/erp/fiscal/nfce/*`, `/erp/fiscal/nfse/*`, `GET /erp/fiscal/{config,franquia}`, `POST /erp/fiscal/{certificado,ativacao,csc}` | `fiscal` (fase 3) |
| `POST /erp/auth/{login,primeiro-acesso}`, `/erp/usuario/*` | `identidade` (fase 4) |
| `POST /erp/{conectar,desconectar,heartbeat,validar,auto-cadastro}`, `GET /erp/chave-publica` e as **duplicadas** em `/licenca/*` | `licenca` (fase 5) |
| `POST /erp/cobranca`, `GET /erp/plano/:licencaId`, `GET /erp/planos-publicos`, `POST /erp/{identificar,contratar,contratar-existente}`, `/licenca/renovacao/*` | `cobranca` (fase 6) |

A lista de referência das rotas que o ERP chama é `docs/erp-portas-de-entrada.md` (e `docs/erp-portas-de-entrada-backup.md`). Antes de cada fase, confira se ela continua igual ao código.

## 4. Regras do adaptador

- **Responder igual.** Inclusive formatos estranhos do legado (`{ msg, data }`, erro em `mensagem`, objeto puro). Não "melhore" a resposta.
- **Sem regra de negócio.** Se precisa decidir algo, a decisão é do módulo, exposta no `index.ts` dele.
- **Duplicadas apontam para o mesmo tradutor** (`/licenca/conectar` e `/erp/conectar`).
- **Aceita chamada sem `X-ERP-Versao`** (o ERP antigo não manda), mas registra a chamada por rota para o indicador "chamadas às rotas antigas".
- **Nenhuma rota vira no nginx sem o teste de contrato dela verde.**

## 5. Referências

Plano §5 e §6 ("O contrato com o ERP") · `@/rules/api-contract.md` §1 e §8 · skill `strangler`.
