# ADR-001 — O fiscal é construído antes das fases 1 e 2 ficarem prontas; ligar o ERP continua esperando a ordem

- **Status:** Aceita em 2026-12-12 (texto aprovado pelo usuário; a decisão de fundo já tinha sido aceita em 2026-12-11, decisão E5 do [`08-emissao-nfe.md`](../../../../docs/fiscal-v2/08-emissao-nfe.md) §1, que aceitou a recomendação 1 do [`02-planejamento-nfe-mvp.md`](../../../../docs/fiscal-v2/02-planejamento-nfe-mvp.md) §5)
- **Módulos afetados:** `fiscal`, `plataforma` (base Prisma, configuração, CI e deploy); indiretamente `backup` (divide a base Prisma) e `legado-erp` (nada muda agora)

> **Nota (2026-12-14):** a decisão 2.1 ("só rotas `/v2/fiscal/*` de admin") foi **ampliada** pela [ADR-002](./ADR-002-ROTAS-V2-DO-ERP-ANTES-DA-ORDEM.md): o fiscal pode ter também rotas `/v2/erp/fiscal/*` (interface do ERP), sem virada e sem o ERP chamar. A decisão 2.2 continua valendo inteira.
> **Nota (2026-12-14):** a decisão 2.2 (a ponte `legado-erp` e "emitir para as lojas pela NotaBig" esperam a ordem das fases) foi **alterada** pela [ADR-003](./ADR-003-PONTE-LEGADO-ERP-DO-FISCAL-NFE-PELA-NOTABIG.md): a ponte pode ser **construída** agora, em homologação; a **virada** no nginx espera a FIS-10, a FIS-11, a FIS-12, o Portão A e os contratos verdes (a fase 2 está dispensada).

## 1. Contexto

A regra [`strangler-migration`](../../../rules/strangler-migration.md) §1 põe o `fiscal` na **fase 3**, que **só começa com a fase 2 pronta**; a §2.6 deixa "dinheiro e nota fiscal por último" e a §2.7 pede "uma fase de cada vez". Pular ou inverter fase exige ADR aprovada.

Situação em 2026-12-12 ([`SUMMARY.md`](../../_arquitetura/SUMMARY.md)):

| Item | Situação |
|------|----------|
| Portão A | Fechado |
| Fase 1 · `backup` | Construção completa (antes do Portão A, pela [ADR-001 do backup](../../backup/adr/ADR-001-CONSTRUIR-ANTES-DO-PORTAO-A.md)); faltam virada, observação, remoção do legado e schema próprio |
| Fase 2 · `comunicacao` | Não iniciada |
| Fase 3 · `fiscal` | Não iniciada |

Por que esperar a ordem deixou de servir para o fiscal:

1. **Troca de provedor com prazo.** A NF-e vai sair da Focus para a **NotaBig** (decisão V2, ADR própria ainda a escrever). O acesso de teste da NotaBig vale **só até 2026-12-19** ([`10`](../../../../docs/fiscal-v2/10-pendencias-e-divergencias-notabig.md) §6). Esperar as fases 1 e 2 ficarem prontas faria perder a janela de homologação.
2. **A primeira entrega não toca o que a ordem protege.** O plano da primeira entrega ([`09`](../../../../docs/fiscal-v2/09-plano-primeira-entrega-notabig.md)) só cria rotas **novas** (`/v2/fiscal/*`), chamadas **só pelo admin**, **só em homologação**, com uma tabela **nova e vazia** no schema próprio `fiscal`. Nenhuma rota que o ERP chama muda, nenhuma loja emite por ela e nenhuma tabela do `public` é lida ou gravada.
3. **O núcleo não depende de módulo ainda não migrado.** Certificado, conferência, emissão e consulta não precisam de licença, cota nem e-mail nesta entrega; licença e cota entram com a ponte do ERP, por adaptador de leitura (`02` §2.5).
4. **Há precedente.** O backup foi construído antes do Portão A pela ADR-001 dele, com a mesma separação: construir pode antes; virar, não.

## 2. Decisão

1. O módulo `fiscal` pode ser **construído** no `apps/api` **agora**, em paralelo às fases 1 e 2, nos limites da série de specs [`specs/fiscal/`](../../../specs/fiscal/README.md) (FIS-01 a FIS-04):
   - só rotas `/v2/fiscal/*` com `@RotaDoAdmin()`;
   - só homologação: `FISCAL_AMBIENTES_LIBERADOS=2` (o padrão), e a NotaBig de teste também trava a produção;
   - só o schema próprio `fiscal` (tabela `fiscal.nota`), criado por migração do `apps/api`; nada no `public`;
   - sem `legado-erp`, sem mudar `/erp/fiscal/*`, sem cota, franquia, licença nem `emissao_log`.
2. Continuam **esperando a ordem das fases** (ou uma nova ADR que trate deles):
   - a **ponte `legado-erp`** e qualquer virada de rota `/erp/fiscal/*` no nginx: exigem o **Portão A**, os testes de contrato verdes e a fase 2 pronta (definição de pronto, regra `strangler-migration` §4);
   - **emitir para as lojas** pela NotaBig (o ERP chamando o sistema novo);
   - **remover o fiscal do legado**.
3. Liberar a **produção** (`ambiente: 1`, mesmo só para o admin) **não** é coberto por esta ADR: exige decisão do usuário, a ADR de troca de provedor (V2) e o caminho de rede até a NotaBig de produção (U3, N4 do `10`).
4. A **fase 2 (`comunicacao`) continua sendo a próxima da migração.** Esta ADR não muda a ordem das fases; ela só permite adiantar a **construção** do fiscal.
5. `SUMMARY.md` da arquitetura mostra a fase 3 como "construção antecipada aprovada" desde a aceitação desta ADR, e como "em construção" quando a primeira spec do fiscal for ativada.

## 3. Alternativas consideradas

| Alternativa | Por que foi descartada |
|-------------|------------------------|
| Esperar a fase 2 ficar pronta para começar | Perde a janela de teste da NotaBig (até 2026-12-19) e atrasa a troca de provedor, sem reduzir risco: construir não toca produção nem as rotas do ERP |
| Mover o fiscal para depois da licença (fase 5), como a V1 do `02` sugeria em segundo lugar | Contradiz a urgência da NF-e; o núcleo não depende da licença nova (usa adaptador de leitura quando precisar). Recomendação descartada pelo usuário na E5 |
| Construir **e** ligar o ERP direto na NotaBig, antes do Portão A | Nota fiscal é risco alto (regra §2.6, risco R6): sem `X-ERP-Versao`, sem testes de contrato das rotas `/erp/fiscal/*` e sem semana de observação, um erro emite nota errada ou perde nota |
| Construir no legado (`apps/server`) | Legado congelado: só bug e segurança ([`legacy-server`](../../../rules/legacy-server.md)) |

## 4. Consequências

- **Aceitas:**
  - Dois módulos em construção ao mesmo tempo (o backup ainda sem virada). Mitigação: a virada do backup e qualquer virada futura do fiscal **nunca** na mesma janela (regra §6).
  - O deploy do `api-nova` passa a levar o `FiscalModule` e, a partir da FIS-04, a **primeira migração do `apps/api`**, que cria o schema `fiscal` e uma tabela vazia **no banco de produção** compartilhado. É permitido pela regra §2.5 (o sistema novo cria tabelas só nos schemas dele) e exige o backup do banco antes do deploy (skill `migration` §4.5). Sem as variáveis da NotaBig no `.env` de produção, as rotas respondem 503 `NOTABIG_NAO_CONFIGURADA`: nada emite em produção.
  - A base Prisma do `apps/api` nasce no fiscal (decisão E6), antes da backup SPEC-09. A coordenação está na [FIS-01](../../../specs/fiscal/completed/SPEC-01-BASE-FISCAL.md) §6.10.1.
  - Se a fase 0, 1 ou 2 mudar alguma decisão da plataforma (formato de erro, guard, logs, Prisma), o fiscal precisa de revisão antes de ligar o ERP, como o backup.
- **Efeitos em outros módulos, regras e docs** (aplicados em 2026-12-12, com a aceitação):
  - Regra [`strangler-migration`](../../../rules/strangler-migration.md) §1: acrescentar, abaixo da exceção da fase 1, "**Exceção aprovada (fase 3):** o código do `fiscal` pode ser construído antes das fases 1 e 2 prontas, só com rotas `/v2` de admin em homologação; ligar o ERP e virar rotas continua seguindo a ordem (ADR-001 do fiscal).", com o link `../docs/fiscal/adr/ADR-001-CONSTRUIR-ANTES-DAS-FASES-1-E-2.md`
  - [`SUMMARY.md`](../../_arquitetura/SUMMARY.md): linha da fase 3 atualizada como no item 5 da decisão.
  - [`docs/decisoes/README.md`](../../../../docs/decisoes/README.md): linha do fiscal no índice (status "Aceita").
  - Specs do fiscal: o pré-requisito P-1 da FIS-01 §2.1 aponta para esta ADR e está cumprido. A dependência Prisma (P-2) também foi aprovada no mesmo dia.
  - Nenhum outro módulo muda de código. O `backup` só divide a base Prisma.

## 5. Como reverter

Parar o trabalho no fiscal e voltar à ordem estrita. Nada em produção depende desta decisão: as rotas são só de admin, sem tráfego de loja, e sem as variáveis da NotaBig respondem 503.

- **Antes do deploy da FIS-04:** reverter é só não continuar; o código fica no repositório sem uso.
- **Depois do deploy da FIS-04:** o schema `fiscal` e a tabela `fiscal.nota` ficam no banco. Removê-los exige uma **nova migração** (nunca editar a commitada) e a aprovação do usuário, porque a tabela pode ter os registros das notas de homologação. Perde-se só esse histórico de teste.
