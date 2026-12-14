# Plataforma — Resumo da implementação

_Última atualização: 2026-12-09 (PLAT-01 a PLAT-12, série completa)_

## Onde o módulo está

**Blocos 1 e 2 concluídos (PLAT-01 a PLAT-12).** O `apps/api` existe, compila em `strict`, sobe na porta 3002 e tem CI verde no GitHub. Nenhuma rota de produção usa o sistema novo ainda. Do Portão A, o legado registra as chamadas (PLAT-08), tem o aviso de versão mínima (PLAT-09) e migrações de verdade (PLAT-10); a infraestrutura da VPS (nginx por rota, PM2 com três processos, deploy com CI verde) está pronta no repositório (PLAT-11), **aplicada na VPS só quando o usuário seguir os roteiros**. As dependências de produção estão sem vulnerabilidade alta, e o CI bloqueia se aparecer outra (PLAT-12).

## O que está pronto

| Área | Entrega | Spec |
|------|---------|------|
| Esqueleto | `apps/api`: configuração validada no boot, logs pino em JSON, Vitest (unidade + integração) | PLAT-01 |
| Banco | `BancoDeDados` (SQL parametrizado), `UnidadeDeTrabalho` (transação), `ErroDeNegocio`, banco descartável dos testes | PLAT-02 |
| HTTP | `{ data }`, `{ erro }`, 422 em PT-BR, `@FormatoLegado()`, `openapi.json` | PLAT-03 |
| Segurança | `@RotaDoAdmin/@RotaDoErp/@RotaDoErpLegada/@RotaPublica`, boot falha sem declaração, `X-ERP-Versao`, limite, `GET /v2/saude` | PLAT-04 |
| Agendador | `Agendador` (pg-boss 12.18.2): execução única por disparo | PLAT-05 |
| Fronteiras e CI | dependency-cruiser com 8 regras provadas por teste; `.github/workflows/api.yml` | PLAT-06 |
| Contratos | Ferramenta de gravação e conferência das respostas do legado (`apps/api/testes/contrato/`) | PLAT-07 |
| Legado | Uma linha JSON por chamada + relatório por rota e versão (`infra/relatorios/`) | PLAT-08 |
| Legado | `426 ERP_DESATUALIZADO` com `ERP_VERSAO_MINIMA` | PLAT-09 |
| Legado | Migração de base (`prisma migrate deploy`); `db:push` recusa produção | PLAT-10 |
| Infra | `infra/nginx/` (rota por rota), `infra/pm2.config.js` (`api`, `web`, `api-nova`), `infra/deploy.sh` | PLAT-11 |
| Dependências | Nest 11.2.12 e Zod 4.6.7 fixos nos dois lados; `npm audit` bloqueante no CI | PLAT-12 |

## Arquivos principais

- `apps/api/src/main.ts` — boot: configuração, Helmet, CORS, `trust proxy`, conferência das rotas
- `apps/api/src/plataforma/config/configuracao.ts` — único leitor de `process.env`
- `apps/api/src/plataforma/http/filtro-de-erros.ts` — formatos de erro `/v2` e legado
- `apps/api/src/plataforma/seguranca/guarda-de-rotas.ts` — quem pode chamar cada rota
- `apps/api/.dependency-cruiser.cjs` — regras de fronteira
- `apps/api/testes/contrato/` — gravar e conferir contratos
- `infra/nginx/rotas.conf` — quem responde cada rota (virar e voltar: `infra/nginx/README.md`)
- `infra/deploy.sh` — o deploy da VPS (`npm run deploy`)

## Como usar / integrar

- Módulo novo: rota com um dos quatro decorators de segurança; erro com `ErroDeNegocio(codigo, mensagem, tipo)`; transação com `UnidadeDeTrabalho.executar()`; tarefa com `Agendador.registrar()`; corpo com `createZodDto`; resposta documentada com `@RespostaV2`.
- Rotas antigas no `legado-erp`: `@FormatoLegado()` + `@RotaDoErpLegada()`; status especial com `ErroNoFormatoLegado`.
- Testes de integração: `TESTE_DATABASE_URL` com PostgreSQL local.

## Pendências conhecidas

- **Na VPS, antes do primeiro `npm run deploy` novo (usuário):** seguir `docs/migracao-de-base-legado.md` (o deploy cancela sem isso); `SERVER_URL=https://api.startbig.com.br` no `apps/web/.env`; `apps/api/.env` criado a partir do `.env.example`; `pm2 install pm2-logrotate`; aplicar `infra/nginx/` conforme o README (guardar o `server { }` atual antes). Nessa primeira vez, `git pull` e depois `bash infra/deploy.sh` (o `npm run deploy` antigo pararia no `db:push`).
- ERP desktop: cabeçalho `X-ERP-Versao` pela próxima versão (`docs/erp-cabecalho-versao.md`).
- Zod 4.6: o `datetime()` exige segundos; conferir antes de validar data vinda do ERP (aprendizado em `docs/_shared/learn/`).
- Instalar dependências com o npm 11 (aprendizado em `docs/_shared/learn/`).
