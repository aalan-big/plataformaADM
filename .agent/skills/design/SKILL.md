---
name: design
description: Implementa telas e componentes do painel da plataformaADM (Next.js 16 + Tailwind 4) com fidelidade a um design de referência (protótipo, imagem, design system ou tela já existente), reaproveitando os componentes de apps/web/src/components e o padrão visual das telas vizinhas, com componentes pequenos (um por aba ou modal). Termina com verificação visual e relatório de fidelidade. Use ao criar ou ajustar telas e componentes visuais do painel ou das páginas públicas.
---

# Skill `design` — fidelidade ao design de referência

> Caminhos com `@/` são relativos a `.agent/`. Comandos do painel rodam na raiz (`npm run dev`) ou em `apps/web/`.

## 0. Fontes, em ordem de autoridade

1. **Instrução do usuário** na conversa (ex.: "igual à tela de clientes", "troque a cor do botão").
2. **O design de referência** que o usuário forneceu: imagem, PDF, protótipo, link ou o design system do time. Ele manda em **estrutura, textos, espaçamento e hierarquia**.
3. **O que o painel já tem:** componentes de `apps/web/src/components/` (`layout/` com `DashboardShell`, `Header`, `Sidebar`; `marca/`; `notificacao/`), ícones `lucide-react`, utilitários `clsx` e `tailwind-merge`, e as classes Tailwind usadas nas telas vizinhas.
4. **Telas já prontas parecidas** como exemplo de composição. As de `app/debug/` **não** são exemplo (laboratório, achado S4).

> **Ainda não há tokens de tema** (`@theme`) no `apps/web/src/assets/globals.css`. Não invente uma paleta nova numa tela: use as mesmas classes de cor e espaçamento das telas vizinhas. Criar tokens de tema é uma spec própria (proponha ao usuário quando o design pedir cores que se repetem).

Sem design de referência (pedido só em palavras): descreva em 3–5 linhas o que vai construir, mostre ao usuário **antes** de codar telas novas e siga os padrões das telas existentes.

Antes de usar uma API do Next.js (rotas, `Link`, `Image`, Server Actions, `proxy.ts`), leia o guia em `node_modules/next/dist/docs/` (`AGENTS.md`).

---

## 1. Entender o design antes de codar

### 1.1. Achar a referência

- Peça (ou localize) o arquivo ou imagem. Se vier PDF ou imagem, abra e leia cada região.
- Se a tela já existe, abra o `page.tsx` atual e os `_components/` dela para saber o que muda.

### 1.2. Montar o inventário

Antes de escrever código, liste em uma tabela o que a tela tem:

| Região | Elemento | Componente | Observação |
|--------|----------|------------|------------|
| Cabeçalho | Título + botão "Novo cliente" | `Header` existente + botão no padrão das telas vizinhas | texto exato da referência |
| Corpo | Tabela de clientes | componente da tela (`_components/TabelaClientes.tsx`) | colunas, ordem, alinhamento |
| Modal | Perfil do cliente, 4 abas | um componente **por aba** | não repetir o modal de 1.802 linhas |

Inclua **todos os estados**: carregando, vazio, erro (API fora do ar, `erro.codigo` conhecido), com dados, desabilitado, foco, modal aberto.

---

## 2. Implementar

1. **Estrutura primeiro** (`@/rules/frontend-architecture.md`): `page.tsx` monta; `_components/` desenha; `components/` só o que mais de uma tela usa.
2. **Componente pequeno:** um por aba, um por modal, um por bloco que tem estado próprio. Passou de ~300 linhas? Separe antes de continuar.
3. **Server Component por padrão**; `'use client'` só no componente com estado ou evento.
4. **Reaproveite antes de criar:** procure em `components/` e nas telas vizinhas. Faltou um componente que duas telas usam → crie em `components/` e diga ao usuário.
5. **Classes, não valores soltos:** nada de `style={{ color: '#3b82f6' }}`. Valor arbitrário do Tailwind (`w-[437px]`) só quando o design exige medida exata e **com comentário dizendo por quê**.
6. **Textos exatamente** como na referência (acentuação, maiúsculas, pontuação), em PT-BR.
7. **Larguras:** o painel é usado no computador e às vezes no celular do admin (há notificações push). Confira a largura mínima e o que acontece abaixo dela (quebra de linha, rolagem horizontal da tabela).
8. **Acessibilidade mínima:** `label` ligado ao campo, foco visível, botão só de ícone com `aria-label`, contraste legível.
9. **Comente o código** de forma simples: o que cada bloco do JSX e cada hook faz.

### 2.1. Tailwind 4: armadilhas

- Uma classe de cor customizada (`bg-marca-primaria`) só existe se a variável `--color-marca-primaria` estiver declarada no `@theme`. Se não existir, **a classe some em silêncio** (o elemento fica sem cor).
- Botão e item clicável precisam de `cursor-pointer` explícito (o preflight do Tailwind 4 não coloca).
- O `globals.css` esconde a barra de rolagem de todos os elementos: área que rola precisa de outra pista visual (sombra, "ver mais").

---

## 3. Verificação visual (obrigatória)

1. Suba o painel (`npm run dev`, porta **3000**) e a API (skill `verify` §1).
2. Abra a tela e compare **lado a lado** com a referência: estrutura, alinhamento, espaçamento, tamanhos de texto, cores, bordas.
3. Percorra os **estados** do inventário.
4. Teste a largura mínima e uma largura grande.
5. Rode `npx next typegen` e `npx tsc --noEmit -p apps/web/tsconfig.json` (e o lint, se já estiver funcionando: achado B4).
6. Se não conseguiu ver a tela (sem navegador, API sem subir), registre como **"não verificado"**; não declare fidelidade sem ter olhado.

---

## 4. Divergências

Registre toda diferença entre a referência e o resultado, com o motivo:

- cor do design que não existe nas telas vizinhas (usou a mais próxima ou perguntou);
- componente existente que não suporta a variação pedida;
- elemento do design sem dado na API (campo ainda não existe → vira pendência ou spec nova, **não** inventar dado).

Divergência que exige mexer em `components/` usado por outras telas, criar tokens de tema ou mudar a API é **divergência de escopo** (`@/AGENT.md` §7): pergunte antes.

---

## 5. Relatório final

```markdown
### Fidelidade — <Tela ou componente>
- Referência usada: <arquivo/imagem/link>
- Componentes reaproveitados: DashboardShell, Header, ...
- Componentes novos: <lista, com linhas de cada um>
- Estados conferidos: vazio ✅ · erro ✅ · carregando ✅ · modal ✅
- Verificações: typegen ✅ · tsc ✅ · lint <✅ | quebrado (B4)>
- Divergências: <lista com motivo> | nenhuma
- Não verificado: <o que e por quê> | nada
```
