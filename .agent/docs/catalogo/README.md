# Catálogo (`catalogo`) — Visão geral

> Descreve **o que existe hoje** (commit `981fa71`, levantado em 2026-11-30) e o **destino no Plano de Refatoração**. Mantido pelo time: o agente só propõe mudanças.

## 1. O que é

O que a StartBig vende: os **planos** (preço, período, limite de computadores) e os **módulos** contratáveis do ERP (fiscal, financeiro, compras...), com a ligação plano ↔ módulo.

## 2. Lugar no plano

| Campo | Valor |
|-------|-------|
| Camada | **Base** |
| Fase da migração | **4 · Identidade + Catálogo** |
| Tabelas que são dele | plano, modulo, plano_modulo |
| Publica (eventos) | `PlanoAlterado` |
| Escuta | — |
| Pode chamar (`index.ts`) | ninguém (só `plataforma/`) |

## 3. Onde está o código

| Parte | Hoje (legado) | Alvo |
|-------|---------------|------|
| Planos | `features/plano/` (`/plano/*`) | `modulos/catalogo` |
| Módulos | `features/modulo/` (`/modulo/*`) | `modulos/catalogo` |
| Painel | `apps/web/src/app/planos/`, `modulos/` | `(painel)/planos/`, `(painel)/modulos/` |

## 4. Rotas atuais

| Rota | Quem chama | Observação |
|------|------------|------------|
| `GET /plano`, `GET /plano/:id`, `POST /plano`, `PUT /plano/:id`, `PATCH /plano/:id/desativar`, `PATCH /plano/:id/reativar` | Painel | |
| `POST /plano/:id/sincronizar-stripe` | Painel | Fala com o Stripe: no alvo, isso é da **cobrança** reagindo a `PlanoAlterado` (catálogo é Base e não chama cobrança) |
| `GET /modulo`, `PATCH /modulo/:identificador` | Painel | |
| `GET /modulo/licenca/:licencaId`, `POST/DELETE /modulo/licenca/:licencaId/extra[...]` | Painel | Assunto da **licença** (tabela `licenca_modulo_extra`) |
| `GET /licenca/planos`, `GET /erp/planos-publicos` | ERP / site | Leitura pública de planos; hoje em controllers de licença e cobrança |

## 5. Conceitos e vocabulário

| Termo | Significado |
|-------|-------------|
| **Plano** | Pacote vendido: preço por período, vagas de computador, módulos incluídos |
| **Módulo** | Funcionalidade do ERP liberada por licença (`identificador` estável: o token do ERP carrega a lista) |
| **Módulo extra** | Módulo comprado à parte para uma licença (é da licença, não do catálogo) |

## 6. Fluxos principais

1. Admin cria ou altera um plano → (alvo) `PlanoAlterado` → cobrança sincroniza os preços no Stripe.
2. Licença pergunta ao catálogo quais módulos o plano inclui para montar os direitos.

## 7. Achados do code review ligados ao módulo

- Preço do Stripe com letra "O" no lugar de zero já derrubou cobrança (memória do projeto): valide ids externos no cadastro.
- `"*"` nas versões de dependências (S7) afeta o SDK do Stripe usado na sincronização.

## 8. Referências

Plano §6 · `scripts/semear-modulos.ts` (semeia módulos) · `scripts/planos/` (no branch de reorganização).
