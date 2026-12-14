---
name: handbook
description: Documenta um módulo da plataformaADM para pessoas (dono do negócio, suporte, implantação das lojas, QA e engenharia) em três artefatos complementares — Visão Geral, Especificação de Negócio e Documentação Técnica — escritos a partir do repositório e entregues como Markdown em .agent/docs/{módulo}/handbook/. Use sob demanda ou quando a skill doc §7.4 sugerir.
---

# Skill `handbook` — os três artefatos de um módulo

> Caminhos com `@/` são relativos a `.agent/`. Os modelos ficam em `@/skills/handbook/templates/`.
>
> Esta skill **não altera código**. A saída são três arquivos Markdown em `@/docs/{módulo}/handbook/`. Quando roda sozinha, a tarefa é da **trilha leve** (`@/AGENT.md` §3.2).

## 0. Princípios

- **Três artefatos, três públicos, um entendimento.** Cada um responde a uma pergunta:

  | Artefato | Pergunta | Público | Modelo |
  |----------|----------|---------|--------|
  | 🧭 **Visão Geral** | O quê e para quê, sem jargão | Dono do negócio, suporte, implantação nas lojas | `templates/visao-geral.md` |
  | 📐 **Especificação de Negócio** | Quais regras o sistema **precisa** cumprir | Produto, QA, engenharia, suporte | `templates/negocio.md` |
  | ⚙️ **Documentação Técnica** | Como foi construído | Engenharia, revisores técnicos, auditoria | `templates/tecnico.md` |

- **Cada informação tem um dono só.** As regras numeradas vivem na Especificação de Negócio. A Visão Geral explica em linguagem simples e aponta para lá. A Técnica cita os IDs (`RN-LICENCA-07`) em vez de reescrever a regra.
- **Tudo vem do repositório.** Cada fato tem uma fonte (spec, ADR, plano, código, teste, contrato `docs/erp-*.md`). Fato sem fonte é suposição: confira no código ou pergunte. Nunca invente ator, regra, prazo, valor ou mensagem.
- **O código vence a spec.** Documente o que **está** implementado. Durante a migração, diga **onde** cada parte roda (legado ou sistema novo). Se spec e código divergem, registre no relatório e pergunte.
- **Idioma:** PT-BR. Identificadores de código só na Técnica, entre crases.
- **Sem segredos:** nunca leia `.env`, chaves, tokens nem o banco de produção. Nos exemplos, pessoas, CNPJ e e-mails fictícios (`@example.com`).
- **Mostrar antes de publicar.** Os rascunhos são mostrados ao usuário. Publicar em outro lugar é decisão dele (§5).

## 1. Entradas

Leia na ordem, só o que o módulo tiver:

| Fonte | Alimenta |
|-------|----------|
| Linha do módulo no `@/AGENT.md` §1 e `@/docs/_arquitetura/README.md` §4.2 | Camada, tabelas, eventos, onde o código vive hoje e no alvo |
| `@/docs/{módulo}/SUMMARY.md`, `CHANGELOG.md` e `README.md` | O que está pronto, conceitos, fluxos, pendências |
| `@/docs/{módulo}/ACORDO.md` e `adr/`; `@/docs/_arquitetura/adr/` | Decisões de negócio e de arquitetura |
| `@/specs/{módulo}/README.md` e `completed/` | Critérios de aceite (regras), textos de tela, casos alternativos |
| `@/docs/{módulo}/learn/README.md` | Limitações e armadilhas |
| `docs/erp-*.md` (raiz) | Contrato com o ERP: rotas, erros, mensagens |
| Código: `apps/api/src/modulos/{módulo}/` e/ou `apps/server/src/features/...` | Rotas, regras, erros, tabelas |
| Painel: `apps/web/src/app/...` | Telas, textos, validações |
| `prisma/schema.prisma` e `apps/api/prisma/` | Tabelas, colunas, migrações |
| Testes | Arquivos e contagem real (§3.2) |

## 2. Preparar

1. **Módulo e nome.** Identifique o módulo do Harness e o nome em PT-BR para título.
2. **Escopo dos artefatos.** Módulos de infraestrutura (`plataforma`, `legado-erp`, `auditoria`) normalmente têm só a Documentação Técnica. Confirme com o usuário antes de pular algum.
3. **Modo: criar ou atualizar.** Procure os arquivos em `@/docs/{módulo}/handbook/`. Se existirem, **modo atualizar**: leia os três por inteiro antes de escrever (IDs publicados e trechos escritos à mão são preservados). Se não, **modo criar**.
4. **Prefixo dos IDs.** O nome do módulo em maiúsculas sem acento (`LICENCA`, `FISCAL`, `COBRANCA`); confirme com o usuário no modo criar.

## 3. Levantar os fatos

### 3.1. Tabela de fatos (rascunho de trabalho, no scratchpad)

```markdown
| # | Fato | Fonte | Artefatos |
|---|------|-------|-----------|
| 1 | Licença revogada não conecta | `aplicacao/conectar-erp.ts` · Spec 03 §4 | N, V, T |
| 2 | O token do ERP vale 7 dias | `features/dispositivos/dispositivo.service.ts:<linha>` | N, T |
```

Valores (prazos, limites, mensagens, códigos) são conferidos no código: o número e o texto do documento são os do código.

### 3.2. Números medidos, não lembrados

```bash
# Testes do legado ligados ao assunto
npm test --workspace=apps/server 2>&1 | tail -5
```
```bash
# Testes do módulo no sistema novo
npx vitest run apps/api/src/modulos/licenca
```

Se um comando falhar por ambiente, escreva o número com "aproximadamente", a partir de `grep -c "it("`, e registre no relatório como "não verificado".

### 3.3. Lacunas

Informações que não estão no repositório (atores externos, "Para quem é", acordos comerciais com as lojas): junte e pergunte **em um único lote**, com uma recomendação para cada.

## 4. Redigir

Escreva os três rascunhos em `@/docs/{módulo}/handbook/` (`negocio.md`, `tecnico.md`, `visao-geral.md`) a partir dos modelos. Ordem: **Negócio → Técnica → Visão Geral**.

### 4.1. Cabeçalho comum

- **Títulos:** `📐 Especificação de Negócio · <Módulo>`, `🧭 Visão Geral · <Módulo>`, `⚙️ Documentação Técnica · <Módulo>`.
- **Aviso de abertura** (citação `>`) com o link dos outros dois.
- **Metadados:** módulo, situação (inclusive "no legado" / "migrado em AAAA-MM-DD"), público e "Atualizado em" (`DD/MM/AAAA`).
- **Seção que não se aplica é removida**, nunca deixada vazia.

### 4.2. Regras de escrita por artefato

**Visão Geral**
- Sem jargão técnico: nada de token, endpoint, tabela, evento ou nome de arquivo. Nomes de tela e botão entre aspas, como aparecem no painel ou no ERP.
- "Em 30 segundos" abre com uma comparação do dia a dia da loja (ex.: "a licença é como a chave da loja: sem ela, o ERP não abre").
- Jornadas numeradas do ponto de vista de quem usa (admin no painel, dono da loja no ERP).
- Cabe em 2 a 3 páginas.

**Especificação de Negócio**
- Sem termos de implementação. A regra diz **o que** acontece.
- Cada regra atômica, verificável, com ID `RN-<PREFIXO>-NN`; casos de uso `UC-<PREFIXO>-NN`.
- "Mensagens ao usuário" com o texto **exato** da tela ou da API.
- **Regra fiscal ou financeira** cita a origem (norma, contrato da Focus, documento do usuário); sem origem, vai para "Lacunas".

**Documentação Técnica**
- Identificadores copiados do código (rotas, colunas, códigos de erro, variáveis de ambiente, nomes de teste).
- Arquitetura geral pertence às `rules/` e ao plano: descreva só o que o módulo usa ou acrescenta.
- Tabela de erros com status, quando ocorre e mensagem, conferidos no código.
- "Configuração" lista nome, padrão e regra de cada variável **sem valores reais**.
- Enquanto o módulo estiver em migração, a seção "Onde roda" diz o que está no legado e o que está no sistema novo.

### 4.3. IDs estáveis

- Um ID publicado nunca muda de número nem é reaproveitado.
- Regra removida: riscada (`~~RN-LICENCA-12~~`) com motivo e data.
- Regra alterada: mantém o ID e ganha `(alterada em DD/MM/AAAA)`.

### 4.4. Checklist antes de mostrar

- [ ] Todo fato tem fonte; toda RN é rastreável a spec, ADR, plano ou código.
- [ ] Mensagens, prazos, limites e rotas conferidos por `grep`, não de memória.
- [ ] Contagens de testes de comandos (§3.2) ou marcadas como aproximadas.
- [ ] Nenhuma regra redigida em dois artefatos.
- [ ] Situação bate com o `SUMMARY.md` do módulo e com `@/docs/_arquitetura/SUMMARY.md`.
- [ ] Visão Geral sem jargão; Negócio sem termos de implementação.
- [ ] Nenhum segredo, chave, `DATABASE_URL` ou dado pessoal real.
- [ ] Modo atualizar: nenhum ID renumerado; trechos escritos à mão preservados ou a remoção listada.

## 5. Revisar e entregar

### 5.1. Revisão do usuário

Entregue os três rascunhos e o relatório (§6). No modo atualizar, mostre o que muda em cada arquivo. Espere a aprovação.

### 5.2. Publicação externa (opcional, só se o usuário pedir)

Os arquivos em `@/docs/{módulo}/handbook/` já são a entrega. Publicar em outra ferramenta só depois da aprovação, **uma vez**. Se o conector falhar duas vezes com o mesmo sintoma, pare (`@/AGENT.md` §7).

## 6. Relatório ao usuário

- Módulo, modo (criar ou atualizar) e artefatos produzidos, com caminhos.
- No modo atualizar: regras novas, alteradas e removidas, por ID.
- Fontes principais lidas.
- Divergências entre spec e código, com a decisão do usuário.
- O que ficou "não verificado" e por quê.
- Lacunas que dependem do usuário.
