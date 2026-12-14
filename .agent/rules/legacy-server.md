# Regra — Legado congelado (`apps/server` e `packages/database`)

**Status:** obrigatória · **Escopo:** `apps/server/`, `packages/database/`, `packages/schemas/` (enquanto usados pelo legado), `prisma/schema.prisma` (schema `public`) · **Origem:** Plano de Refatoração §4 ("Legado congelado") e [ADR-001](../docs/_arquitetura/adr/ADR-001-STRANGLER-FIG.md).

Se esta regra e uma spec divergirem, a spec ativa vence. Nesse caso, pare e pergunte se a regra deve ser atualizada.

---

## 1. O que pode entrar no legado

| Pode | Não pode |
|------|----------|
| Correção de **bug** com teste que o reproduz | Funcionalidade nova (tela, rota, regra, integração) |
| Correção de **segurança** (achados S1–S10 do code review e novos) | Refatoração "para ficar mais bonito" ou reorganizar pastas |
| Pré-requisitos da fase 0: `X-ERP-Versao` registrado, aviso de versão mínima, migração de base do banco, testes de contrato | Mudar formato de resposta, status ou rota que o ERP ou o painel já usam (ver `api-contract.md` §8) |
| Remover o código de um assunto **depois** que o módulo novo assumiu as rotas (skill `strangler` §6) | Copiar padrão do legado para o sistema novo |
| Atualizar dependência por vulnerabilidade (achado S7), com versão fixa | Trocar dependência por gosto |

Pedido de funcionalidade nova no legado → explique a regra em uma linha e proponha onde ela nasce no sistema novo (módulo e camada). Se o módulo ainda não existe em `apps/api`, **pergunte** ao usuário: antecipar a fase, esperar, ou abrir exceção registrada em ADR (`@/docs/{módulo}/adr/`).

---

## 2. Mapa do legado (para achar o código a corrigir)

```
apps/server/src/
├── main.ts            Porta (PORT, padrão 3001), CORS, Helmet, filtro global
├── app.module.ts      Módulos e guards globais (AuthGuard, RolesGuard, Throttler 100/min)
├── core/
│   ├── config/secrets.ts          JWT e validarSegredosProducao()
│   ├── decorators/                @Public, @Roles, @RequerModulo
│   ├── email/                     EmailService + layout dos e-mails
│   ├── filters/                   http-exception.filter.ts (formato de erro)
│   ├── guards/                    auth, roles, modulo, erp-licenca
│   └── validators/
├── common/            Clientes externos: asaas, stripe, focus-nfe, storage (R2), notificacao (push), cripto
└── features/          Um assunto por pasta: auth, backup, cliente (pf, pj), cron, dispositivos (rota /licenca),
                       email, endereco, erp (rotas /erp/*), financeiro, fiscal, modulo, parceiro, plano,
                       renovacao, usuario
packages/database/src/repositories/   Repositórios Prisma (usados só em parte: 17 arquivos fazem prisma.* direto)
packages/schemas/src/                 Schemas Zod compartilhados com o painel
prisma/schema.prisma                  29 models, schema public
```

Armadilhas conhecidas do legado (do code review):

- **Roda com `ts-node --transpile-only`:** erro de tipo não impede a API de subir. Rode `npx tsc --noEmit -p apps/server/tsconfig.json` depois de mexer.
- **`strict: false`:** `null` e `undefined` passam sem aviso; confira à mão.
- **`@UseGuards(ErpLicencaGuard)` na classe ignora `@Public()`** (achado B1): ao mexer em controller do ERP, confira a segurança método a método.
- **Mesma rota em dois lugares:** `/licenca/conectar` e `/erp/conectar` (e validar, heartbeat, desconectar, auto-cadastro, chave pública). Corrigiu numa, confira a outra.
- **Três formatos de resposta** (`{ data }`, `{ msg, data }`, objeto puro) e erro em `message`, `erro` ou `mensagem`. **Mantenha o formato que a rota já usa.**
- **E-mail por dois caminhos:** `EmailService` e um cliente Resend próprio em `features/erp/erp-usuario.service.ts`.
- **`features/cron`** mexe em licença, cobrança, fiscal, backup e e-mail numa tarefa só: mudança ali afeta tudo.

---

## 3. Como corrigir no legado

1. Trilha **leve** se for pontual e dentro de um assunto; **completa** se mexer em licença, cobrança, fiscal, contrato com o ERP ou no `schema.prisma`.
2. Escreva primeiro o teste que reproduz o bug (`apps/server/test/<assunto>/<nome>.test.ts`, com `node:test` e os simuladores de `test/apoio/`; skill `tdd` §3).
3. Corrija o **mínimo**. Siga o estilo do arquivo vizinho (inclusive o formato de resposta), não o do sistema novo.
4. Se o mesmo assunto já foi migrado para `apps/api`, a correção vai **também** lá (ou só lá, se as rotas já viraram). Diga ao usuário onde corrigiu.
5. Mudou `prisma/schema.prisma`? Siga a skill `migration` §4 (o legado está saindo do `db push`).
6. Rode `npm test --workspace=apps/server` e o `tsc --noEmit` uma vez no fim.

---

## 4. Checklist rápido

1. É bug ou segurança? Se não, não é no legado.
2. Tem teste que falhava antes da correção?
3. O formato da resposta e a rota continuam **idênticos** para o ERP e o painel?
4. A mesma lógica existe duplicada (`/licenca/*` e `/erp/*`)? Corrigi as duas?
5. O assunto já existe em `apps/api`? Corrigi lá também?
