# <Módulo> (`<módulo>`) — Visão geral

> **Modelo.** Copie `docs/_modelo/` para `docs/{módulo}/`, troque os `<marcadores>` e apague esta nota. Este arquivo é **mantido pelo time**: o agente só propõe mudanças.
> Mantenha curto. O agente lê só as seções que a tarefa toca (skill `doc` §2).

## 1. O que é

<Para que o módulo existe, quem usa (admin, ERP das lojas, parceiro, visitante) e o que resolve, em poucas linhas.>

## 2. Lugar no plano

| Campo | Valor |
|-------|-------|
| Camada | <Base · Núcleo · Negócio · Reação · Fora · Infra> |
| Fase da migração | <N — nome da fase> |
| Tabelas que são dele | <lista> |
| Publica (eventos) | <lista ou "(só escuta)"> |
| Escuta | <eventos de outros módulos> |
| Pode chamar (`index.ts`) | <módulos de camada acima> |

## 3. Onde está o código

| Parte | Hoje (legado) | Alvo (sistema novo) |
|-------|---------------|---------------------|
| Regras | `apps/server/src/features/<pasta>/` | `apps/api/src/modulos/<módulo>/dominio` e `aplicacao` |
| Rotas | `<controllers>` | `apps/api/src/modulos/<módulo>/http/` + `legado-erp` |
| Banco | `prisma/schema.prisma` (models <...>) | `apps/api/prisma/schema.prisma`, schema `<módulo>` |
| Painel | `apps/web/src/app/<tela>/` | `apps/web/src/app/(painel)/<tela>/` |

## 4. Rotas atuais

| Rota | Quem chama | Observação |
|------|------------|------------|
| `<MÉTODO> /<rota>` | <ERP · painel · público · webhook> | <duplicada em ...? achado do code review?> |

## 5. Conceitos e vocabulário

| Termo | Significado |
|-------|-------------|
| <Termo> | <Definição simples> |

## 6. Fluxos principais

<Os 2–4 fluxos mais importantes, em passos numerados ou diagrama em texto.>

## 7. Achados do code review ligados ao módulo

<Códigos S/B e problemas de organização que a migração deste módulo precisa resolver.>

## 8. Referências

<Contratos em `docs/erp-*.md`, ACORDO, ADRs, planos.>
