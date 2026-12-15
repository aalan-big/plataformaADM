# ADR-003 — Todo o `/erp/fiscal/*` passa para a plataforma nova: só NF-e, pela NotaBig, sem a Focus

- **Status:** **Aceita em 2026-12-14** (texto aprovado pelo usuário, inclusive a exceção de escrita na ficha da decisão 4; a decisão 5 é a transição imediata, sem janela)
- **Módulos afetados:** `fiscal`; `legado-erp` (adaptador novo `legado-erp/fiscal/`); `plataforma` (uma variável de ambiente)
- **Muda parcialmente:** [ADR-001 do fiscal](./ADR-001-CONSTRUIR-ANTES-DAS-FASES-1-E-2.md), decisão 2.2 (a "ponte `legado-erp`" e o "emitir para as lojas pela NotaBig" esperavam a ordem das fases), e a [ADR-002](./ADR-002-ROTAS-V2-DO-ERP-ANTES-DA-ORDEM.md), decisão 2.2

> **Revisão 1 (2026-12-15) — portões da virada (decisão do usuário, FIS-11):** saem a **FIS-10** (cotas arquivadas: `franquia` e `nfe/consumo` seguem em `503 FRANQUIA_NAO_DISPONIVEL` e o excedente não é cobrado até ela voltar), a **FIS-12** (numeração e certificados das lojas já preparados pelo usuário; a remoção do legado fiscal e o cancelamento da Focus continuam nela) e o **Portão A** (a ponte não exige `X-ERP-Versao`). Ficam: a **FIS-11** (produção), a verificação do `infra/nginx/README.md` §"Fiscal", o **ERP mandando a `uf`** na inutilização e os **contratos verdes**. Produção: a API nova roda na mesma VPS da NotaBig e, depois da virada, só emite em produção (`FISCAL_AMBIENTES_LIBERADOS=1`). Esta ADR também faz o papel da "ADR de troca de provedor" (V2) que a FIS-11 previa.

## 1. Contexto

O ERP instalado nas lojas chama `/erp/fiscal/*` e hoje a plataforma emite pela **Focus NFe**. **Decisão do usuário (2026-12-14):** a partir de agora só se emite **NF-e**, pela **NotaBig**, o ERP **não muda**, **toda** a rota `/erp/fiscal/` passa a ser atendida pela plataforma nova, e a **Focus deixa de ser paga**. Também decidido: a exigência "fase 2 pronta" da ADR-001 §2.2 está **dispensada** para esta rota; **sem janela de transição** (a rota vira de uma vez, sem repasse ao legado); o 501 para NFC-e e NFS-e foi aceito; as lojas já foram avisadas; a produção só entra na FIS-11; a cota e a franquia entram na FIS-10 **antes** da virada; a virada é **de todas as lojas de uma vez**.

Fatos que moldam a decisão (conferidos no código):

| Fato | Onde está |
|------|-----------|
| O ERP não atualiza junto com este repositório: nenhuma resposta, status ou campo que ele lê pode mudar | `CLAUDE.md`; `.agent/rules/api-contract.md` §8 |
| O pedido que o ERP monta é o **da Focus** (`{ ref, payload }`); a NotaBig aceita "o mesmo pedido da Focus, mais `ambiente`" (mais `modelo`, `numero`, `serie`): a tradução é pequena | `notabig-openapi-referencia.yml` (`PedidoNota`); `packages/schemas/src/fiscal/fiscal.schema.ts:111` |
| A resposta que o ERP lê é o `ResultadoNota` da Focus (16 campos; `status` normalizado, `status_focus` cru, `url_pdf`/`url_xml` públicas) | `apps/server/src/features/fiscal/fiscal-comum.ts` (`mapResultado`) |
| O ERP chama também `config`, `franquia`, `nfe/consumo`, `certificado`, `ativacao`, `csc`, e as rotas `nfce/*` e `nfse/*` | `apps/server/src/features/fiscal/fiscal.controller.ts`, `fiscal-nfse.controller.ts` |
| A NotaBig (OpenAPI de referência) tem só: `/saude`, `/eu`, `/certificados`, `/nfe`, `/nfe/conferir`, `/nfe/{ref}` (+ eventos e arquivos), `/nfe/inutilizacao`. **Não há** cadastro de empresa, CSC, NFC-e nem NFS-e | `docs/fiscal-v2/notabig-openapi-referencia.yml` |
| A **ficha fiscal** (`public.empresas_fiscal_config`: CNPJ, ambiente, certificado, CSC) é do legado, e o painel e o legado a leem. As rotas `certificado` e `ativacao` hoje a **gravam** | `fiscal-onboarding.service.ts`; `prisma/schema.prisma` (`EmpresaFiscalConfig`) |
| A franquia, a cota e o `emissao_log` moram em tabelas do `public`; só barram em **produção** | `fiscal-emissao.service.ts`, `fiscal-cota.service.ts`, `fiscal-franquia.service.ts` |
| O nginx decide pelo **caminho**: virar `/erp/fiscal/` vale para **todas** as lojas ao mesmo tempo | `infra/nginx/` |
| O legado não sabe falar com a NotaBig (legado congelado) | `.agent/rules/legacy-server.md` |

## 2. Decisão (proposta)

1. A plataforma nova atende **todas** as rotas `/erp/fiscal/*`, no formato antigo, pelo adaptador `legado-erp/fiscal/`:
   - **NF-e** (`nfe/emitir`, `consultar`, `cancelar`, `inutilizar`, `carta-correcao`): traduz o pedido da Focus, **reaproveita os casos de uso da NotaBig já prontos** (FIS-03 a FIS-07) e devolve o `ResultadoNota`. Spec **FIS-13**.
   - **`config`, `certificado`, `ativacao`, `csc`:** reimplementadas pelo adaptador, com a NotaBig no lugar da Focus (FIS-13). O CSC e a NFC-e não existem mais: `csc` responde que o recurso não é suportado.
   - **`franquia` e `nfe/consumo`:** vêm com a cota e a franquia na **FIS-10** (o contrato antigo delas é gravado lá).
   - **`nfce/*` e `nfse/*`:** respondem, no formato antigo, **501** com `codigo: "DOCUMENTO_NAO_SUPORTADO"` e uma mensagem clara (o mesmo 501 com `codigo` que o ERP já recebe do legado quando um recurso "não está habilitado nesta plataforma").
2. **Sem provedor por loja e sem repasse ao legado para as rotas ativas.** A plataforma nova é a única que emite. O legado fica no ar (o painel e o `cron` dele continuam) até a FIS-12, mas **não recebe mais** as rotas `/erp/fiscal/`.
3. **Ordem e portões** (revistos na Revisão 1, acima). A FIS-13 **constrói** a ponte agora, em **homologação**. **A virada no nginx só acontece depois de:** FIS-10 (cota, franquia, `franquia` e `consumo`), FIS-11 (produção: `ambiente: 1`, a ADR de troca de provedor e a rotação do token), FIS-12 (semente da numeração a partir da última nota da Focus **e** certificado de cada loja no cofre da NotaBig), Portão A (ERP mandando `X-ERP-Versao`) e os testes de contrato verdes. Quem vira e quando é o usuário. A exigência "fase 2 pronta" está **dispensada** (decisão do usuário).
4. **Exceção de escrita no `public` (precisa do seu aceite explícito).** Para `certificado` e `ativacao` continuarem funcionando e o painel continuar vendo a ficha, o fiscal passa a **gravar** em `public.empresas_fiscal_config`, num **único arquivo** (`fiscal/infra/legado/ficha-fiscal-sql.ts`), só estas colunas: `certificadoStatus`, `certificadoVencimento`, `cscConfigurado` (sempre `false`) e, na `ativacao`, a **criação** da linha (`cnpj`, `razaoSocial`, `inscricaoEstadual`, `ambiente`, `clienteId`). Nenhuma outra coluna, nenhuma outra tabela do `public`. Mesmo desenho da exceção do backup (ADR-002 do backup): vale até a ficha migrar para o schema `fiscal` (FIS-12).
5. **Sem janela de transição (decisão do usuário, 2026-12-14).** Depois da virada o legado **não recebe mais** nenhuma rota de `/erp/fiscal/`, e a plataforma nova **não repassa nada a ele**. Consequência aceita: uma `ref` que não existe em `fiscal.nota` (inclusive uma nota emitida pela Focus **antes** da virada) responde o 404 `NOTA_NAO_ENCONTRADA_NA_EMISSORA`. **Risco conhecido:** o ERP lê esse código como "a nota não chegou à emissora" e pode **emitir de novo** uma venda que a Focus já autorizou (nota em duplicidade, que se resolve com contador e Sefaz). Mitigação operacional, fora do código: avisar as lojas para **não reconsultar nem cancelar pelo ERP** as notas da Focus anteriores à virada (tratar no painel da Focus enquanto a conta existir) e **só cancelar a Focus depois** disso.
6. **Ensaio sem virar nada.** O `apps/api` já atende as rotas antigas por si; o ensaio com a NotaBig de homologação chama o `api-nova` direto (porta 3002 ou um endereço de ensaio), sem tocar no nginx.

## 3. Alternativas consideradas

| Alternativa | Por que foi descartada |
|-------------|------------------------|
| Provedor por loja, com repasse ao legado para as lojas ainda na Focus (versão anterior desta ADR) | O usuário decidiu migrar todas de uma vez e deixar de pagar a Focus. O repasse permanente prenderia o contrato da Focus |
| Virar só os 5 caminhos de NF-e e deixar o resto de `/erp/fiscal/` no legado | `config`, `certificado` e `ativacao` dependem da Focus: não deixaria de pagá-la |
| Janela de transição com repasse das `ref` desconhecidas ao legado (proposta desta ADR até 2026-12-14) | O usuário decidiu pela transição imediata; a janela manteria o legado e o token da Focus no ar |
| Reimplementar a Focus no `apps/api` para NFC-e e NFS-e | Contraria a decisão de usar só NF-e; duplica uma integração que será removida |
| Ensinar o legado a falar com a NotaBig | Fere o legado congelado |
| Mover a ficha para o schema `fiscal` já na FIS-13 | Muda o painel e o legado ao mesmo tempo (migração de dados). Fica para a FIS-12 |

## 4. Consequências

- **Aceitas:**
  - **NFC-e e NFS-e deixam de funcionar** para qualquer loja que as use (501 com mensagem clara). Antes da virada, rodar o censo (`scripts/censo-fiscal.ts`, que fala com o banco: **só o usuário** roda) para saber quantas lojas serão afetadas.
  - Depois do cancelamento da Focus, **não há volta** para o legado nas rotas fiscais. Por isso a ordem: virar, observar uma semana, só então cancelar a Focus.
  - Uma exceção de escrita no `public` (decisão 4), num arquivo, com prazo (FIS-12).
  - Duas tabelas novas no schema `fiscal` (idempotência do ERP e assinatura da nota) e uma variável de ambiente: `FISCAL_URL_ASSINADA_SEGREDO`.
  - As notas da Focus anteriores à virada **não são mais consultáveis nem canceláveis pelo ERP** (decisão 5).
  - As notas emitidas pela NotaBig não entram no `emissao_log` do legado; o painel de saúde fiscal dele fica cego até a FIS-10 as trazer para o sistema novo.
  - O ERP perde a tolerância do `ModuloGuard` a "token antigo sem módulos" (D-2 da FIS-09): a licença é lida da base a cada chamada.
- **Efeitos em docs e regras (a aplicar na aceitação):** `docs/decisoes/README.md` (linha da ADR-003); `strangler-migration` §1 (exceção da fase 3 passa a incluir a ponte construída, sem virada); ADR-001 e ADR-002: nota no topo apontando para esta; `docs/_arquitetura/SUMMARY.md`; `docs/erp-portas-de-entrada.md`; specs `fiscal/README.md` (FIS-10, FIS-11 e FIS-12 ganham o papel de **portões da virada**).

## 5. Como reverter

- **Antes de cancelar a Focus:** devolver `/erp/fiscal/` ao legado no nginx (`infra/nginx/README.md`). Antes, conferir se há nota da NotaBig `PROCESSANDO` ou que ainda precise de cancelamento: o legado não as enxerga.
- **Depois de cancelar a Focus:** não há volta para a Focus. O caminho é corrigir pela plataforma nova.
- **Código:** remover `legado-erp/fiscal/` e as peças registradas no `fiscal.module.ts`; as tabelas novas podem ficar vazias.
