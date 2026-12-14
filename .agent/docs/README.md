# `docs/` — Conhecimento consolidado por módulo

A memória de longo prazo do projeto. Enquanto `specs/` diz **o que fazer**, `docs/` guarda **o que já existe, por que foi feito assim, para onde vai na refatoração e o que aprendemos no caminho**. É o **primeiro lugar** que o agente lê em qualquer tarefa (skill `doc`).

> Não confunda com a pasta `docs/` da **raiz** do repositório: lá ficam os contratos com o ERP (`erp-*.md`, `backup-*.md`, `renovacao-*.md`) e guias de operação. Eles são lidos pelo time e pelo agente, e os READMEs daqui apontam para eles em vez de copiá-los.

## Estrutura

```
docs/
├── _arquitetura/              # O Plano de Refatoração resumido (README), a fase atual (SUMMARY),
│   ├── adr/                   #   as decisões do projeto (ADR-001 a 003)
│   └── learn/                 #   e os aprendizados da migração
├── _shared/
│   └── learn/                 # Aprendizados que valem para o projeto todo (ferramentas, Prisma, Next, VPS, testes)
├── _modelo/                   # Modelo de pasta de módulo (copie ao criar um módulo novo)
└── {módulo}/                  # licenca, fiscal, backup...
    ├── README.md              # Visão geral: lugar no plano, código hoje e alvo, rotas, achados. Mantido pelo time
    ├── SUMMARY.md             # Estado ATUAL da implementação (reescrito ao concluir a spec avulsa ou a série)
    ├── CHANGELOG.md           # Histórico de alterações (acumulado, mais recente no topo)
    ├── ACORDO.md              # Decisões numeradas do planejamento (skill `spec`)
    ├── adr/                   # Decisões que mudam uma premissa (ADR-NNN-TITULO.md)
    ├── archive/               # Documentos superados, lidos só para histórico
    ├── handbook/              # Visão Geral, Especificação de Negócio e Documentação Técnica (skill `handbook`)
    ├── learn/                 # Aprendizados da sessão: AAAA-MM-DD-slug.md + README.md (índice)
    └── design/                # Referências visuais (imagens, PDFs, protótipos) e LINKS.md
```

## Módulos documentados

Os módulos seguem o Plano de Refatoração (`_arquitetura/README.md` §4.2). Cada um tem `README.md`; `SUMMARY.md`, `CHANGELOG.md` e `learn/` nascem na primeira tarefa dele (modelo em `_modelo/`).

| Módulo | Camada | Fase | Para que serve | README |
|--------|--------|------|----------------|--------|
| `plataforma` | Infra | 0 | Config, banco, eventos, HTTP, segurança, logs, CI, nginx | [`plataforma/`](./plataforma/README.md) |
| `backup` | Negócio | 1 | Backups do ERP no Cloudflare R2 (módulo modelo) | [`backup/`](./backup/README.md) |
| `comunicacao` | Reação | 2 | E-mails, histórico e push | [`comunicacao/`](./comunicacao/README.md) |
| `fiscal` | Negócio | 3 | NF-e, NFC-e, NFS-e pela Focus, franquia e excedente | [`fiscal/`](./fiscal/README.md) |
| `identidade` | Base | 4 | Usuários do painel, clientes, endereços, acesso do dono da loja | [`identidade/`](./identidade/README.md) |
| `catalogo` | Base | 4 | Planos e módulos vendáveis | [`catalogo/`](./catalogo/README.md) |
| `licenca` | Núcleo | 5 | Chave, conexão, sessões, direitos, troca de servidor | [`licenca/`](./licenca/README.md) |
| `cobranca` | Negócio | 6 | Stripe, Asaas, renovação, contratação, webhooks | [`cobranca/`](./cobranca/README.md) |
| `parceiros` | Negócio | 6 | Parceiros e comissões | [`parceiros/`](./parceiros/README.md) |
| `auditoria` | Reação | — | Quem fez o quê | [`auditoria/`](./auditoria/README.md) |
| `legado-erp` | Fora | 1–6 | Atende as rotas antigas do ERP durante a migração | [`legado-erp/`](./legado-erp/README.md) |
| `painel` | — | contínua | Painel Next.js e páginas públicas | [`painel/`](./painel/README.md) |

## Quem escreve o quê

| Arquivo | Autor | Quando |
|---------|-------|--------|
| `_arquitetura/README.md` e `adr/` | Time (o agente só **propõe**, com ADR) | Quando o plano muda |
| `_arquitetura/SUMMARY.md` | Agente | Quando uma fase ou um módulo muda de situação (skills `doc` §7 e `strangler` §7) |
| `README.md` do módulo | Time (o agente só **propõe** mudanças) | Mudança de arquitetura do módulo ou quando o código muda de lugar. Mantenha curto |
| `SUMMARY.md` | Agente | Ao concluir uma spec avulsa ou a última spec de uma série (skill `doc` §7.1) |
| `CHANGELOG.md` | Agente | Ao concluir cada spec (skill `doc` §7.2) |
| `learn/*.md` e `learn/README.md` | Agente | Quando surge um aprendizado importante (`rules/session-learnings.md`). O índice é atualizado junto |
| `ACORDO.md`, `adr/` do módulo | Agente propõe, usuário aprova | No planejamento (skill `spec`) |
| `handbook/*` | Agente, sob pedido | Skill `handbook`, depois da aprovação do usuário |
| `design/*` | Time / design | Quando o design muda. O agente não edita |

## Contrato

- Nada que já esteja no código ou na spec é repetido aqui. Docs explicam o **porquê**, o **estado** e o **destino**.
- O `CLAUDE.md` e o `AGENTS.md` da raiz documentam comandos, portas, ambiente e o Next.js: **não duplique** aqui; referencie.
- Sem segredos, `DATABASE_URL`, chaves de ativação, tokens, certificados ou dados pessoais de clientes.
- Módulo novo → criar `docs/{módulo}/` a partir de `_modelo/`, com pelo menos `README.md` e `learn/`.
- Texto em PT-BR, escrito para quem está começando: explique o termo técnico na primeira vez que ele aparece.
