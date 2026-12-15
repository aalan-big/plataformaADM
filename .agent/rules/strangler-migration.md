# Regra — Migração gradual (Strangler Fig)

**Status:** obrigatória · **Escopo:** toda tarefa que cria, migra ou desliga um módulo; `infra/nginx/`; `modulos/legado-erp/`; testes de contrato · **Origem:** Plano de Refatoração §5, §9 e §10, [ADR-001](../docs/_arquitetura/adr/ADR-001-STRANGLER-FIG.md).

Se esta regra e uma spec divergirem, a spec ativa vence. Nesse caso, pare e pergunte se a regra deve ser atualizada. O passo a passo está na skill `strangler`.

---

## 1. Ordem das fases

| Fase | Módulo(s) | Só começa quando |
|------|-----------|------------------|
| 0 · Fundação | `plataforma` | — |
| 1 · Backup | `backup` | **Portão A** atravessado |
| 2 · Comunicação | `comunicacao` | Fase 1 pronta |
| 3 · Fiscal | `fiscal` | Fase 2 pronta |
| 4 · Identidade + Catálogo | `identidade`, `catalogo` | Fase 3 pronta |
| 5 · Licença | `licenca` | Fase 4 pronta |
| 6 · Cobrança + Parceiros | `cobranca`, `parceiros` | Fase 5 pronta |
| 7 · Desligar o legado | — | **Portão B** atravessado |

- **Portão A:** ERP enviando `X-ERP-Versao` (e a API registrando), testes de contrato das rotas `/erp/*` gravados, aviso de versão mínima pronto, banco do legado com migrações (`prisma migrate deploy` no lugar do `db push`).
  - **Nota ([ADR-004](../docs/_arquitetura/adr/ADR-004-CONTRATOS-DO-PORTAO-A-POR-MODULO.md), aceita em 2026-12-01):** o item "testes de contrato" é cumprido **por módulo**: a ferramenta de gravação pronta (PLAT-07) e as gravações das rotas do módulo que vai virar, antes da virada dele. Não é preciso gravar todas as rotas `/erp/*` de uma vez.
- **Portão B:** nenhuma loja chamando as rotas antigas (logs por rota e versão).
- "Fase pronta" = todos os módulos dela cumprem a **definição de pronto** (§4).
- Pular ou inverter fase exige ADR aprovada pelo usuário. A fase atual está em `@/docs/_arquitetura/SUMMARY.md`: **confira antes de começar**.
- **Exceção aprovada (fase 1):** o código do `backup` pode ser construído antes do Portão A; a **virada** continua exigindo o portão ([ADR-001 do backup](../docs/backup/adr/ADR-001-CONSTRUIR-ANTES-DO-PORTAO-A.md)).
- **Exceção aprovada (fase 3):** o código do `fiscal` pode ser construído antes das fases 1 e 2 prontas, só com rotas `/v2` de admin e rotas `/v2/erp/fiscal/*` (interface do ERP, sem tráfego) em homologação e o schema próprio `fiscal`; ligar o ERP, virar rotas `/erp/fiscal/*` e remover o fiscal do legado continuam seguindo a ordem ([ADR-001 do fiscal](../docs/fiscal/adr/ADR-001-CONSTRUIR-ANTES-DAS-FASES-1-E-2.md), aceita em 2026-12-12; ampliada pela [ADR-002](../docs/fiscal/adr/ADR-002-ROTAS-V2-DO-ERP-ANTES-DA-ORDEM.md), aceita em 2026-12-14).
- **Exceção aprovada (fase 3, ponte do fiscal):** o adaptador `legado-erp/fiscal/` (todo `/erp/fiscal/*`, só NF-e pela NotaBig) pode ser **construído** em homologação, com a fase 2 dispensada; a **virada** no nginx só depois da FIS-10 (cota e franquia), FIS-11 (produção) e FIS-12 (semente da numeração e certificados), do Portão A e dos contratos verdes. Inclui uma exceção de escrita registrada na ficha `public.empresas_fiscal_config`, num arquivo, até a FIS-12 ([ADR-003 do fiscal](../docs/fiscal/adr/ADR-003-PONTE-LEGADO-ERP-DO-FISCAL-NFE-PELA-NOTABIG.md), aceita em 2026-12-14).

---

## 2. Regras da convivência

1. **Legado congelado:** só bug e segurança (`legacy-server.md`). Funcionalidade nova nasce no sistema novo.
2. **Nenhuma rota vira sem testes de contrato verdes** contra o sistema novo (risco R1).
3. **A virada é por rota, no nginx** (`infra/nginx/rotas.conf`). Quem decide e aplica em produção é o usuário; o agente prepara a mudança e o roteiro de volta.
4. **Rollback é sempre possível:** até a remoção do legado (§3, passo 6), o código antigo da rota continua no repositório e funcionando.
5. **Banco compartilhado:** o sistema novo só cria tabelas nos **schemas próprios** dos módulos; nunca altera o schema `public` por conta própria (risco R7).
6. **Dinheiro e nota fiscal por último** (fases 3 e 6), com idempotência por ID do gateway ou referência da Focus (riscos R5 e R6).
7. **Uma fase de cada vez.** Não comece o módulo da fase seguinte com a atual em observação, salvo pedido do usuário.

---

## 3. O ciclo de cada módulo

1. **Construir** o módulo em `apps/api` com o contrato `/v2` e, no `legado-erp`, o adaptador das rotas antigas daquele assunto.
2. **Testes de contrato** das rotas antigas verdes contra o adaptador.
3. **Virar** as rotas do módulo no nginx (decisão e execução do usuário).
4. **Observar ao menos uma semana:** erros 5xx, tempo de resposta (p95) e chamadas por versão do ERP, comparados com a semana anterior no legado.
5. **Se algo der errado:** devolver as rotas ao legado no nginx, registrar a causa e escrever o teste que a cobre antes de tentar de novo.
6. **Remover do legado** o código daquele assunto, só depois da observação estável.

---

## 4. Definição de pronto de um módulo

- [ ] Tabelas no schema próprio do módulo, com migração versionada
- [ ] Rotas `/v2` documentadas no OpenAPI
- [ ] Testes de contrato das rotas antigas verdes contra o adaptador
- [ ] Casos de uso com teste; domínio testado sem banco
- [ ] Nenhuma violação de fronteira no CI (dependency-cruiser)
- [ ] Rotas viradas no nginx e uma semana sem aumento de erros
- [ ] Logs com licença, versão do ERP e identificador da requisição
- [ ] Código daquele assunto apagado do legado
- [ ] `@/docs/{módulo}/` (SUMMARY e CHANGELOG) e `@/docs/_arquitetura/SUMMARY.md` atualizados

---

## 5. Quando pausar

A migração **pausa** — nenhuma rota nova vira — se acontecer qualquer um destes:

- dois rollbacks no nginx na mesma fase;
- um incidente envolvendo dinheiro ou nota fiscal, até a causa estar entendida e coberta por teste;
- o CI vermelho no `main` por mais de um dia.

Ao perceber um desses sinais, o agente **para**, avisa o usuário e registra em `@/docs/_arquitetura/SUMMARY.md`.

---

## 6. O que nunca fazer

- Virar rota com teste de contrato vermelho, pulado ou ainda não gravado.
- "Melhorar" a resposta de uma rota antiga dentro do adaptador.
- Fazer o módulo novo ler tabela de outro módulo direto, "só até ele migrar" (use o adaptador de leitura em `infra/legado/`).
- Apagar código do legado antes da semana de observação.
- Juntar a virada de dois módulos de risco alto (fiscal, licença, cobrança) na mesma janela.
