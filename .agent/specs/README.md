# `specs/` — O que implementar

Especificações técnicas numeradas, agrupadas por módulo. Cada spec é autocontida no seu tema e traz objetivo, escopo, arquivos afetados, especificação técnica, **critérios de aceite** e **casos de teste**.

## Estrutura e ciclo de vida

```
specs/
├── active/                    # Spec EM ANDAMENTO (no máximo uma por vez)
├── _modelo/                   # Modelo de pasta de módulo (copie ao criar um módulo novo)
└── {módulo}/                  # plataforma, backup, licenca...
    ├── README.md              # Índice: mapa, dependências, roteamento por tarefa e por arquivo
    ├── ROTEIRO-IMPLEMENTACAO.md   # (fases e séries que cruzam módulos) ordem, pontos de atenção, virada e verificação final
    ├── SPEC-NN-....md         # Backlog: specs ainda não iniciadas
    └── completed/             # Specs concluídas
```

```
specs/{módulo}/SPEC-NN.md  ──ativar──►  specs/active/SPEC-NN.md  ──concluir──►  specs/{módulo}/completed/SPEC-NN.md
       (backlog)                           Status: Em andamento                     Status: Concluída (data)
```

A movimentação é feita pela skill `doc`, que também:
- atualiza o campo `Status` no cabeçalho da spec;
- **corrige os links** no `README.md` do módulo (e em outras specs) para o novo caminho;
- só conclui a spec com todos os critérios de aceite verificados e os testes passando.

## Specs e a migração

A refatoração anda por fases (`@/docs/_arquitetura/README.md` §3.3). Cada fase vira uma **série** de specs na pasta do módulo dela, com um `ROTEIRO-IMPLEMENTACAO.md` (skill `spec` §2.7) e a sequência da skill `strangler` (contrato → domínio → infra e `/v2` → adaptador → virada → remoção do legado). A fase 0 é a série de `plataforma/`.

## Módulos

Cada módulo ganha uma pasta e uma linha nesta tabela **na primeira spec dele** (skill `spec` §2.6). Nomes de módulo seguem o mapa do `@/AGENT.md` §1.

| Módulo | Índice | Observação |
|--------|--------|------------|
| `plataforma` | [`plataforma/README.md`](./plataforma/README.md) | Fase 0, 11 specs em 2 blocos (esqueleto; Portão A e produção). Escritas em 2026-12-01, aguardando revisão do usuário |
| `backup` | [`backup/README.md`](./backup/README.md) | Fase 1, 9 specs (contrato → domínio → infra e `/v2` → tarefas → `legado-erp` → chave no legado → virada → remoção → schema próprio). Escritas em 2026-12-01, aguardando revisão do usuário |
| `fiscal` | [`fiscal/README.md`](./fiscal/README.md) | Fase 3 (construção antecipada, depende de ADR), 4 specs da primeira entrega na NotaBig (base e `/eu` → certificado → conferência → emissão e consulta). Escritas e aprovadas em 2026-12-12; **as 4 concluídas em 2026-12-12** (falta a verificação real em homologação, com o usuário) |

## Contrato

- Nome do arquivo: `SPEC-NN-TEMA-MODULO.md` (ex.: `SPEC-01-TESTES-CONTRATO-BACKUP.md`).
- Cabeçalho com tabela `Status / Lugar / Fase / Dependências / Bloqueia / Referência`.
- Mudanças em specs aprovadas entram como **nota de revisão** no topo (`> **Revisão N (data):** ...`), nunca como edição silenciosa.
- O agente **não altera o escopo** de uma spec sem aprovação do usuário.
- Exemplos de código dentro das specs são em PT-BR e **comentados** (o usuário é iniciante).
