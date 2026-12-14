# Regra — Arquitetura do painel (`apps/web`, Next.js 16)

**Status:** obrigatória · **Escopo:** `apps/web/src/` · **Origem:** Plano de Refatoração §7 e §8 ("Painel em módulos", achado B3), code review (rotas copiadas, componentes gigantes) e o `AGENTS.md` da raiz.

Se esta regra e uma spec divergirem, a spec ativa vence. Nesse caso, pare e pergunte se a regra deve ser atualizada.

> ⚠️ **Antes de escrever código do painel, leia o guia do Next.js instalado** (`node_modules/next/dist/docs/`), como manda o `AGENTS.md`. Esta versão tem mudanças que quebram o que você lembra: por exemplo, o antigo `middleware.ts` aqui se chama `proxy.ts`, e os tipos de rota (`RouteContext`) vêm do `next typegen`.

---

## 1. Estrutura

### 1.1. Hoje

```
apps/web/src/
├── app/
│   ├── <tela>/page.tsx          Telas do admin e páginas públicas misturadas na raiz de app/
│   ├── <tela>/_components/      Componentes de uma tela só
│   ├── api/                     89 rotas de repasse para a API, em três estilos
│   ├── debug/                   Laboratório (achado S4: não pode existir em produção)
│   └── layout.tsx               Layout raiz
├── components/                  layout/ (DashboardShell, Header, Sidebar), marca/, notificacao/
├── lib/server.ts                proxyRequest: repassa uma chamada para a API (achado B3)
├── assets/globals.css           Tailwind 4
└── proxy.ts                     Redireciona para /login quem não tem sessão (ROTAS_PUBLICAS)
```

### 1.2. Alvo

```
apps/web/src/
├── app/
│   ├── (painel)/                Telas do admin. Um layout.tsx com menu e cabeçalho.
│   │   └── <tela>/
│   │       ├── page.tsx         Monta a tela: busca dados e entrega aos componentes
│   │       └── _components/     Componentes só desta tela (um por aba, um por modal)
│   ├── (publico)/               Telas sem login: login, contratar, renovar, pagamento,
│   │                            primeiro-acesso, confirmar-email
│   ├── api/[...caminho]/route.ts   UM repasse genérico para a API (substitui as 89 rotas)
│   └── layout.tsx
├── components/                  Componentes usados por mais de uma tela
├── lib/
│   ├── api.ts                   Cliente tipado que chama o repasse (tipos de @startbig/contratos)
│   └── server.ts                Repasse no servidor: cookie → Authorization, erro tratado
└── proxy.ts                     Sessão e ROTAS_PUBLICAS
```

**Pastas entre parênteses não entram na URL** (*route group* do Next): `app/(painel)/clientes/page.tsx` continua sendo `/clientes`. **Pastas com `_` na frente** são privadas: o Next não cria rota para elas.

A migração para o alvo é **gradual** e acompanha as fases do plano: a tela de um assunto passa a usar o `/v2` e os tipos de `packages/contratos` quando o módulo dela migra. Não mova telas de lugar fora de uma spec.

---

## 2. Responsabilidade de cada parte

| Parte | Faz | **Não faz** |
|-------|-----|-------------|
| `page.tsx` | Monta a tela: lê parâmetros, busca os dados (Server Component quando possível) e entrega por props aos componentes. | Regra de negócio, `fetch` direto para a API (use `lib/`), centenas de linhas de JSX |
| `_components/*.tsx` | Desenha um pedaço da tela; estado visual local; formulário com validação Zod. | Chamar a API sem passar por `lib/`, saber do cookie ou do token |
| `components/` | Componentes usados por mais de uma tela (layout, marca, botões, tabelas). | Texto de negócio fixo de uma tela só |
| `app/api/**/route.ts` | **Só repassar** para a API com o token do cookie. | Regra de negócio, transformar o formato da resposta, falar com o banco |
| `lib/server.ts` | Repasse no servidor: monta a URL (`SERVER_URL`), anexa `Authorization`, **mescla** cabeçalhos recebidos, trata resposta que não é JSON (achado B3). | Lógica de tela |
| `lib/api.ts` (alvo) | Funções tipadas por endpoint, usando os tipos de `packages/contratos`. | Estado, navegação, toast |
| `proxy.ts` | Decide quem precisa de sessão. Toda página pública nova entra em `ROTAS_PUBLICAS`. | Validar o token (isso é da API) |

---

## 3. Regras de dependência

1. **O painel nunca acessa o banco.** Nada de `@startbig/database` nem Prisma em `apps/web` (o `package.json` ainda declara a dependência: não use; remova quando a spec pedir).
2. Tela não importa `_components` de outra tela. Usado por duas telas → `components/`.
3. `components/` não importa de `app/`.
4. Tipos de resposta da API vêm do **contrato** (`packages/contratos`, gerado do OpenAPI do `/v2`), não de interfaces escritas à mão dentro da página (hoje são 117). Enquanto o módulo não migrou, use `packages/schemas` (Zod, `z.infer`).
5. Use o alias `@/` para imports entre pastas de `src/`.

---

## 4. Convenções

- **Componente pequeno:** um componente por aba e por modal. Componente acima de ~300 linhas ou com muitos `useState` soltos (o `ModalPerfilCliente.tsx` tem 1.802 linhas e 53) é achado de revisão: separe por aba e agrupe estado relacionado (`useReducer` ou hook próprio).
- **Server × Client Component:** comece como Server Component; marque `'use client'` só no componente que precisa de estado, efeito ou evento do navegador.
- **Formulário:** schema Zod (de `packages/schemas` ou do contrato) com mensagens em PT-BR.
- **Erros da API:** decida pelo **status** e pelo `erro.codigo` (no `/v2`), nunca comparando o texto da mensagem. Mostre a `mensagem` ao usuário.
- **Página pública nova:** crie em `(publico)/` **e** acrescente o caminho em `ROTAS_PUBLICAS` do `proxy.ts`. Página de cliente presa atrás do login não dá erro visível: ela só some com a venda (comentário do próprio `proxy.ts`).
- **Estilo:** Tailwind 4. Ainda não há tokens de tema (`@theme`) no `globals.css`: siga as classes usadas nas telas vizinhas; criar tokens é spec própria (skill `design`).
- **Nada sensível no navegador:** o token fica no cookie `httpOnly`; não copie para `localStorage`. Sem `dangerouslySetInnerHTML` com dado vindo da API.
- **Teste:** o painel ainda não tem suíte de testes. Lógica nova não trivial (formatação de dinheiro, regras de formulário) vai para função pura testável; a ferramenta de teste do painel é decisão de spec.

---

## 5. Checklist rápido antes de criar um arquivo

1. É **tela** (`page.tsx`), **pedaço de uma tela** (`_components/`), **componente compartilhado** (`components/`), **repasse** (`app/api/`) ou **chamada tipada** (`lib/`)?
2. A tela é pública? Então `(publico)/` e `ROTAS_PUBLICAS`.
3. O tipo da resposta vem do contrato ou do `packages/schemas`, não de uma interface local?
4. O componente passou de ~300 linhas? Separe antes de continuar.
5. Li o guia do Next instalado para a API que estou usando?
