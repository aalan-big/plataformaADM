# Painel (`painel`) — Visão geral

> Descreve **o que existe hoje** (commit `981fa71`, levantado em 2026-11-30) e o **destino no Plano de Refatoração**. Mantido pelo time: o agente só propõe mudanças.

## 1. O que é

O **painel administrativo** (Next.js 16) usado pela StartBig para gerenciar clientes, licenças, planos, módulos, financeiro, parceiros, fiscal, backups, e-mails e notificações, e as **páginas públicas** que o cliente final usa (contratar, renovar, pagamento, primeiro acesso, confirmar e-mail). O painel nunca acessa o banco: repassa tudo para a API.

## 2. Lugar no plano

| Campo | Valor |
|-------|-------|
| Camada | Fora da API (consumidor do contrato `/v2`) |
| Fase da migração | Contínua: cada tela passa a usar o `/v2` quando o módulo dela migra |
| Regra | `@/rules/frontend-architecture.md` |

## 3. Onde está o código

| Parte | Hoje | Alvo |
|-------|------|------|
| Telas do admin | `apps/web/src/app/{dashboard,clientes,dispositivos,planos,modulos,parceiros,financeiro,fiscal,backups,email}/` | `app/(painel)/...` |
| Páginas públicas | `app/{login,contratar,renovar,pagamento,primeiro-acesso,confirmar-email}/` | `app/(publico)/...` |
| Repasse para a API | `app/api/**/route.ts` (89 rotas, três estilos) + `lib/server.ts` (`proxyRequest`) | `app/api/[...caminho]/route.ts` (um repasse genérico) |
| Tipos | 117 tipos declarados dentro das páginas; `packages/schemas` | `packages/contratos` (gerado do OpenAPI) |
| Sessão | `proxy.ts` (`ROTAS_PUBLICAS`), cookie `token` | igual, com cookie `secure` em produção |
| Laboratório | `app/debug/`, `app/api/debug/*` | removido de produção (S4) |
| Compartilhados | `components/layout`, `marca`, `notificacao` | `components/` |

## 4. Conceitos e vocabulário

| Termo | Significado |
|-------|-------------|
| **Repasse (BFF)** | Rota `/api/*` do próprio Next que só encaminha a chamada para a API com o token do cookie |
| **Route group** | Pasta entre parênteses que organiza telas sem mudar a URL |
| **`proxy.ts`** | Nesta versão do Next, o antigo `middleware.ts`: decide quem precisa de login |

## 5. Achados do code review ligados ao painel

- **B3** `proxyRequest` chama `res.json()` sem proteção e descarta os cabeçalhos de `init.headers` (`lib/server.ts:18`).
- **B4** `npm run lint` não roda: `eslint` e `eslint-config-next` fora do `package.json`.
- **B5** a mensagem de erro do login fala em "porta 4000" (`api/auth/login/route.ts:15`).
- **S4** `/debug` nas rotas públicas; `/api/debug/backup-upload` sem validar o token.
- **S5** cookie `secure` só com `COOKIE_SECURE=true` (`api/auth/login/route.ts:32`).
- **S7** Next.js 16.4.3 com vulnerabilidade conhecida (o build avisa).
- `ModalPerfilCliente.tsx` com 1.802 linhas e 53 `useState`; `dispositivos/_components/ModalDetalhe.tsx` com 1.094 linhas.
- Dois webhooks do Stripe no painel (`app/api/financeiro/webhook/stripe`, `app/api/erp/webhook/stripe`); `apps/web/src/features/cliente` e `packages/ui` sem uso; `@startbig/database` declarado como dependência do painel.

## 6. Referências

`AGENTS.md` (guia do Next em `node_modules/next/dist/docs/`) · `@/rules/frontend-architecture.md` · skill `design`.
