# ADR-002 — O fiscal ganha rotas `/v2/erp/fiscal/*` (interface do ERP) antes de o ERP poder usá-las

- **Status:** Aceita em 2026-12-14 (texto aprovado pelo usuário)
- **Módulos afetados:** `fiscal`; `plataforma` (um decorator de apoio, spec FIS-09 parte A); `backup` (refatoração sem mudar comportamento)
- **Muda parcialmente:** [ADR-001 do fiscal](./ADR-001-CONSTRUIR-ANTES-DAS-FASES-1-E-2.md), decisão 2.1 ("só rotas `/v2/fiscal/*` com `@RotaDoAdmin()`")

> **Nota (2026-12-14):** a decisão 2.2 (a ponte `legado-erp` e "emitir para as lojas pela NotaBig" esperam a ordem das fases) foi **alterada** pela [ADR-003](./ADR-003-PONTE-LEGADO-ERP-DO-FISCAL-NFE-PELA-NOTABIG.md): a ponte pode ser **construída** agora, em homologação; a **virada** no nginx espera a FIS-10, a FIS-11, a FIS-12, o Portão A e os contratos verdes (a fase 2 está dispensada).

## 1. Contexto

A ADR-001 liberou **construir** o fiscal antes das fases 1 e 2, mas só com rotas de **admin** (`@RotaDoAdmin()`), e deixou "o ERP chamando o sistema novo" esperando a ordem das fases (decisão 2.2). O motivo era proteger o que o ERP já usa: nenhuma rota de loja mudava, nenhuma loja emitia pelo sistema novo.

O pedido de 2026-12-14 é montar **a interface do ERP** (rotas `/v2/erp/*`, padronizadas) para o **backup e o fiscal**. O backup já tem a dele (`/v2/erp/backups/*`, construída antes do Portão A pela ADR-001 do backup). O fiscal não tem nenhuma: só admin.

Fatos que importam:

| Fato | Onde está |
|------|-----------|
| `/v2/erp/*` é **rota nova**: o ERP instalado nas lojas não a conhece e não a chama. Construí-la não muda nada em produção | `api-contract` §1 e §2 |
| O backup fez exatamente isto: rotas `/v2/erp/backups/*` prontas, **nenhuma virada**, ERP ainda no legado | `docs/backup/SUMMARY.md` |
| O nginx só manda `/v2/` ao sistema novo; o ERP só chamaria `/v2/erp/fiscal/*` numa versão futura dele | `infra/nginx/`, `CLAUDE.md` |
| O ERP continua emitindo pela Focus em `/erp/fiscal/*` (legado). Nada disso muda | `docs/fiscal/SUMMARY.md` |
| Sem esta decisão, o fiscal só teria como ser exercitado por admin, e a tradução do contrato antigo (ponte `legado-erp`) nasceria sem um contrato novo estável para traduzir | spec FIS-09 §1 |

## 2. Decisão

1. O `fiscal` pode ter rotas `/v2/erp/fiscal/*` com `@RotaDoErp()` (token RS256 da licença + `X-ERP-Versao`), **construídas e testadas**, nos limites da spec [FIS-09](../../../specs/fiscal/completed/SPEC-09-INTERFACE-ERP-FISCAL.md):
   - só **NF-e** (modelo 55), pela **NotaBig**, só em **homologação** (`FISCAL_AMBIENTES_LIBERADOS=2`, o padrão): as mesmas travas da ADR-001;
   - o **CNPJ vem da licença**, nunca da URL; o corpo só é conferido contra ele;
   - a licença é conferida **a cada chamada** (status, vencimento, módulo `NFE`), com adaptador de leitura em **um** arquivo de `infra/legado/` (como o backup);
   - sem cota, franquia, `emissao_log` nem excedente (FIS-10).
2. Continuam **esperando a ordem das fases** (a decisão 2.2 da ADR-001 vale inteira):
   - a **ponte `legado-erp`** (`/erp/fiscal/*`) e qualquer virada no nginx;
   - o **ERP desktop chamar** `/v2/erp/fiscal/*` (isso é uma versão futura do ERP, depois do Portão A);
   - emitir em **produção** e **remover o fiscal do legado**.
3. A produção (`ambiente: 1`) continua **fora** (decisão 3 da ADR-001).

## 3. Alternativas consideradas

| Alternativa | Por que foi descartada |
|-------------|------------------------|
| Esperar o fim da fase 2 para criar `/v2/erp/fiscal/*` | Não reduz risco (a rota nova não tem tráfego) e atrasa o contrato que a ponte e o ERP vão usar. O backup já provou o caminho |
| Fazer só a ponte `legado-erp` (traduzir `/erp/fiscal/*` direto para os casos de uso) | Dependeria de gravar contratos da Focus e de virar rota; é a ordem estrita da ADR-001. Sem um `/v2/erp` estável, a ponte não teria o que reaproveitar |
| Dar ao ERP o mesmo `/v2/fiscal/*` do admin | Mistura quem chama (admin com `cnpj` na URL × loja com CNPJ vindo da licença) e abre a porta para uma loja emitir por outro CNPJ. `api-contract` §2 separa `/v2/erp/...` de `/v2/...` por isso |

## 4. Consequências

- **Aceitas:**
  - Mais um conjunto de rotas no `api-nova`, sem tráfego até o ERP ser atualizado. Sem `NOTABIG_URL_BASE` e `NOTABIG_TOKEN`, respondem 503 `NOTABIG_NAO_CONFIGURADA`, como as de admin.
  - O fiscal passa a **ler tabelas da licença** (`licencas`, `licencas_hwids_revogados`, `plano_modulos`, `modulos`, `licencas_modulos_extras`) e a ficha `empresas_fiscal_config`, só **leitura**, num único arquivo (`infra/legado/licencas-do-fiscal-sql.ts`), trocado por `licenca.obterDireitos` na fase 5. É o mesmo arranjo do backup (ADR-002 do backup, sem a exceção de escrita).
  - A regra "máquina revogada" fica copiada no fiscal (dois módulos da mesma camada não se importam). A fase 5 a unifica em `licenca`.
- **Efeitos em outros módulos, regras e docs (a aplicar na aceitação):**
  - `AGENT.md` §1 e `docs/_arquitetura/SUMMARY.md`: a linha do fiscal passa a dizer "rotas `/v2/erp/fiscal/*` construídas, sem uso pelo ERP".
  - Regra [`strangler-migration`](../../../rules/strangler-migration.md) §1: acrescentar à exceção da fase 3 "e rotas `/v2/erp/fiscal/*` sem virada (ADR-002 do fiscal)".
  - `docs/decisoes/README.md`: linha da ADR-002.
  - ADR-001: nota no topo apontando para esta ("a decisão 2.1 foi ampliada pela ADR-002").

## 5. Como reverter

Remover os controllers `erp-*.controller.ts` do fiscal e o adaptador `licencas-do-fiscal-sql.ts` e tirá-los do `fiscal.module.ts`. Nada em produção depende deles: sem ERP chamando, não há tráfego. Não há migração nem tabela nova nesta decisão.
