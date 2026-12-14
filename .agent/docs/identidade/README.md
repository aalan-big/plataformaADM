# Identidade (`identidade`) — Visão geral

> Descreve **o que existe hoje** (commit `981fa71`, levantado em 2026-11-30) e o **destino no Plano de Refatoração**. Mantido pelo time: o agente só propõe mudanças.

## 1. O que é

Quem é quem: os **usuários do painel** (admin da StartBig), os **clientes** (lojas, pessoa física ou jurídica) com seus endereços, e o **acesso do dono da loja** pelo ERP (login, primeiro acesso, troca de senha e de e-mail).

## 2. Lugar no plano

| Campo | Valor |
|-------|-------|
| Camada | **Base** |
| Fase da migração | **4 · Identidade + Catálogo** |
| Tabelas que são dele | usuario, cliente, cliente_pf, cliente_pj, endereco |
| Publica (eventos) | `ClienteCadastrado`, `ClienteAlterado`, `ClienteDesativado` |
| Escuta | — |
| Pode chamar (`index.ts`) | ninguém (só `plataforma/`) |

## 3. Onde está o código

| Parte | Hoje (legado) | Alvo |
|-------|---------------|------|
| Login do painel | `features/auth/` (`POST /auth/login`) | `modulos/identidade` + `plataforma/seguranca` |
| Usuários do painel | `features/usuario/` | `modulos/identidade` |
| Clientes | `features/cliente/` (`pf/`, `pj/`) | `modulos/identidade` |
| Endereços | `features/endereco/` | `modulos/identidade` |
| Acesso do dono da loja (ERP) | `features/erp/erp-auth.*` (`/erp/auth/*`), `features/erp/erp-usuario.*` (`/erp/usuario/*`) | `modulos/identidade` (o plano junta "login, conexão, perfil" do ERP em `licenca` e `identidade`) |
| Painel | `apps/web/src/app/clientes/` (`ModalPerfilCliente.tsx` com **1.802 linhas e 53 `useState`**), `login/`, `primeiro-acesso/`, `confirmar-email/` | `(painel)/clientes/` com um componente por aba; `(publico)/...` |

## 4. Rotas atuais

| Rota | Quem chama | Observação |
|------|------------|------------|
| `POST /auth/login` | Painel | Só o limite global de 100/min (S6) |
| `GET/POST/PUT/DELETE /usuario[/:id]` | Painel | |
| `GET /clientes`, `GET /clientes/:id`, `POST /clientes`, `PATCH /clientes/:id`, `PATCH /clientes/:id/desativar`, `POST /clientes/:id/reenviar-primeiro-acesso`, `POST /clientes/:id/definir-senha` | Painel | |
| `PATCH /clientes/:id/configuracao-fiscal` | Painel | Assunto do **fiscal** (vai para lá na migração) |
| `DELETE /clientes/remover-debug` | Painel (debug) | Apaga clientes, pagamentos e histórico sem auditoria (S4) |
| `GET/POST/PUT/DELETE /endereco[/:id]` | Painel | |
| `POST /erp/auth/login`, `POST /erp/auth/primeiro-acesso` | ERP | |
| `GET /erp/usuario/dados`, `POST /erp/usuario/alterar-senha`, `POST /erp/usuario/solicitar-novo-email`, `GET /erp/usuario/confirmar-email` | ERP / link de e-mail | `confirmar-email` sempre 401 (B1) |

## 5. Conceitos e vocabulário

| Termo | Significado |
|-------|-------------|
| **Usuário** | Pessoa da StartBig que entra no painel (perfil ADMIN) |
| **Cliente** | A loja que contrata o ERP; PF ou PJ |
| **Primeiro acesso** | Link enviado por e-mail para o dono da loja criar a senha |
| **Desativar** | Tirar o cliente de uso sem apagar o histórico (o alvo para toda exclusão) |

## 6. Fluxos principais

1. **Cadastro de cliente** pelo painel → (alvo) `ClienteCadastrado` → comunicação manda o primeiro acesso.
2. **Login do dono da loja** no ERP (`/erp/auth/login`) → senha conferida → acesso ao perfil.
3. **Troca de e-mail** pelo ERP → link por e-mail → confirmação (quebrada hoje: B1).

## 7. Achados do code review ligados ao módulo

- **B1** `@UseGuards(ErpLicencaGuard)` na classe de `erp-usuario.controller.ts:12` ignora o `@Public()` de `:39`.
- **S4** `DELETE /clientes/remover-debug` (`cliente.controller.ts:67`).
- **S5** cookie de sessão só `secure` com `COOKIE_SECURE=true`; logout não revoga o JWT (8 h).
- **S6** login sem limite de tentativas próprio.
- **S10** o mesmo `tokenEmail` serve a primeiro acesso e troca de e-mail, em texto puro (`erp-auth.service.ts:120`, `erp-usuario.service.ts:127`).
- E-mail por fora do `EmailService`: `erp-usuario.service.ts:7` cria o próprio cliente Resend.
- Nomes misturados (`findUserByEmail` ao lado de `findLicencaByChave`).

## 8. Referências

Plano §6 (tabela de módulos) e §8 · `apps/web/src/proxy.ts` (`ROTAS_PUBLICAS`).
