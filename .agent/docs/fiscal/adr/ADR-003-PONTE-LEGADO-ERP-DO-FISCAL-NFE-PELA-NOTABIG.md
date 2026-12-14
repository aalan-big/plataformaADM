# ADR-003 — Ponte `legado-erp` do fiscal: as rotas antigas de NF-e passam a emitir pela NotaBig, loja a loja

- **Status:** **Proposta** (2026-12-14), aguardando aceite do usuário
- **Módulos afetados:** `fiscal`; `legado-erp` (adaptador novo `legado-erp/fiscal/`); `plataforma` (uma variável de ambiente)
- **Muda parcialmente:** [ADR-001 do fiscal](./ADR-001-CONSTRUIR-ANTES-DAS-FASES-1-E-2.md), decisão 2.2 (a "ponte `legado-erp`" e o "emitir para as lojas pela NotaBig" esperavam a ordem das fases), e a [ADR-002](./ADR-002-ROTAS-V2-DO-ERP-ANTES-DA-ORDEM.md), decisão 2.2 (que repetiu isso)

## 1. Contexto

O ERP instalado nas lojas chama, hoje, `/erp/fiscal/nfe/{emitir,consultar,cancelar,inutilizar,carta-correcao}` e a plataforma emite pela **Focus NFe**. O pedido do usuário (2026-12-14) é **emitir essas mesmas chamadas pela NotaBig**, recebendo e devolvendo tudo **no formato que o ERP já lê**, sem mudar o ERP.

Fatos que moldam a decisão (conferidos no código):

| Fato | Onde está |
|------|-----------|
| O ERP não atualiza junto com este repositório: nenhuma resposta, status ou campo que ele lê pode mudar | `CLAUDE.md`; `.agent/rules/api-contract.md` §8 |
| O pedido que o ERP monta é o **da Focus** (`{ ref, payload }`). A NotaBig aceita "o mesmo pedido que o ERP monta hoje para a Focus, mais `ambiente`" (mais `modelo`, `numero` e `serie`). A tradução do pedido é pequena | `notabig-openapi-referencia.yml`, schema `PedidoNota`; `packages/schemas/src/fiscal/fiscal.schema.ts:111` |
| A resposta que o ERP lê é o `ResultadoNota` da Focus (16 campos; `status` normalizado, `status_focus` cru, `url_pdf`/`url_xml` públicas) | `apps/server/src/features/fiscal/fiscal-comum.ts` (`mapResultado`) |
| **O nginx decide pelo caminho, não pela loja.** Virar `/erp/fiscal/nfe/` para o `api-nova` vira para **todas** as lojas ao mesmo tempo | `infra/nginx/` |
| O legado **não sabe falar com a NotaBig** e não pode aprender (legado congelado). Se a rota voltar ao legado, as notas já emitidas pela NotaBig ficam sem consulta nem cancelamento | `docs/fiscal-v2/02-planejamento-nfe-mvp.md` §2.4, problema 3 |
| A franquia, a cota, o `emissao_log` e a idempotência do legado moram em tabelas do schema `public` (do legado). A cota e a franquia só barram em **produção** | `fiscal-emissao.service.ts`, `fiscal-cota.service.ts`, `fiscal-franquia.service.ts` |
| A produção (`ambiente: 1`) continua fora (ADR-001, decisão 3) | ADR-001 |
| NFC-e e NFS-e continuam na Focus: a NotaBig não faz NFS-e, e a NFC-e é a FIS-08 (não escrita) | decisão do usuário (2026-12-14) |

## 2. Decisão (proposta)

1. **Construir** a ponte no `apps/api`, em `legado-erp/fiscal/`, atendendo **só as 5 rotas de NF-e** no formato antigo: `POST /erp/fiscal/nfe/emitir`, `GET .../consultar`, `POST .../cancelar`, `POST .../inutilizar`, `POST .../carta-correcao`. Ela traduz o pedido da Focus para o da NotaBig, **reaproveita os casos de uso da NotaBig já prontos** (FIS-03 a FIS-07) e traduz a resposta para o `ResultadoNota`. Sem regra fiscal nova no adaptador.
2. **Ficam no legado, sem mudança:** `/erp/fiscal/nfce/*` (NFC-e), `/erp/fiscal/nfse/*` (NFS-e), `/erp/fiscal/nfe/consumo`, `/erp/fiscal/{config,franquia,certificado,ativacao,csc}`. O nginx continua mandando essas rotas ao legado; só os 5 caminhos de NF-e podem ser virados (por caminho exato).
3. **O provedor é escolhido por loja**, numa tabela do schema `fiscal` (`fiscal.provedor_da_loja`, padrão `FOCUS`), alterada só pelo admin (`/v2/fiscal/provedores/{licencaId}`):
   - `FOCUS` (padrão): a ponte **repassa** a chamada, sem alterar nada, ao legado (HTTP interno para o `api` da porta 3001, com o mesmo cabeçalho `Authorization`) e devolve a resposta dele **como veio**. Para essas lojas nada muda.
   - `NOTABIG`: a ponte traduz e emite pela NotaBig.
4. **Quem emitiu a nota decide quem a consulta e a cancela.** `consultar`, `cancelar` e `carta-correcao` de uma `ref` que existe em `fiscal.nota` (do CNPJ da licença) vão para a NotaBig, **qualquer que seja o provedor atual da loja**; de uma `ref` que não existe lá, vão para o legado (se a loja é `FOCUS`) ou respondem "não encontrada na emissora" (se é `NOTABIG`). Isso resolve o "rollback": voltar uma loja para `FOCUS` não deixa suas notas da NotaBig órfãs.
5. **Só homologação.** Uma loja só pode ser colocada em `NOTABIG` se a ficha dela estiver no ambiente liberado (`FISCAL_AMBIENTES_LIBERADOS`, hoje só `2`). A produção segue a decisão 3 da ADR-001 (FIS-11 e a ADR de troca de provedor). Por isso a ponte **não conta cota nem franquia** nesta fase (em homologação o legado também não conta).
6. **A virada no nginx continua do usuário** e continua dependendo dos testes de contrato verdes contra o adaptador (regra `strangler-migration` §2) e do Portão A. **Pergunta ao usuário (Q-2 da FIS-13):** a exigência "fase 2 (`comunicacao`) pronta" da ADR-001 §2.2 é dispensada para esta rota?  Esta ADR **não a dispensa por conta própria**: se o usuário não responder, vale a ordem.
7. Continuam **fora** (esperando a ordem ou outra ADR): produção, NFC-e, NFS-e, cota, franquia e excedente na NotaBig (FIS-10), semente da numeração a partir da Focus (FIS-12), remoção do fiscal do legado.

## 3. Alternativas consideradas

| Alternativa | Por que foi descartada |
|-------------|------------------------|
| Virar a rota para **todas** as lojas de uma vez, sem escolha por loja | Sem piloto e sem rollback por loja: um erro afeta toda a base. O nginx não escolhe por loja. Fiscal é risco alto (regra `strangler-migration` §6: nota fiscal por último e com cuidado) |
| A ponte falar com a **Focus** também (reimplementar `FocusNfeService` no `apps/api`) | Duplica uma integração grande que será removida (ADR de troca de provedor). O repasse ao legado reaproveita o código que já funciona, sem copiá-lo |
| Ensinar o legado a falar com a NotaBig | Fere o legado congelado (funcionalidade nova) |
| Escolher o provedor por **variável de ambiente** (todas as lojas) | Mesmo problema da primeira alternativa |
| Escolher o provedor por **campo novo em `empresas_fiscal_config`** (schema `public`, legado) | Altera o schema do legado (regra `strangler-migration` §2.5). A tabela própria do fiscal evita isso |

## 4. Consequências

- **Aceitas:**
  - O `apps/api` passa a **chamar o legado por HTTP** (repasse). É um padrão novo, restrito ao fiscal e provisório: some quando o fiscal sair do legado (FIS-12). Se o legado estiver fora do ar, as lojas `FOCUS` ficam sem emitir **pelo mesmo motivo que já ficariam**.
  - Duas tabelas e uma coluna novas no schema `fiscal` (migração do `apps/api`): provedor da loja, idempotência do ERP e assinatura da nota (duplicidade). Nada no `public`.
  - Nova variável de ambiente `FISCAL_LEGADO_URL` (endereço do legado para o repasse; padrão `http://127.0.0.1:3001`) e `FISCAL_URL_ASSINADA_SEGREDO` (assina as URLs de arquivo; **obrigatória** quando alguma loja usar `NOTABIG`).
  - Lojas em `NOTABIG` perdem a tolerância do `ModuloGuard` legado a "token antigo sem módulos" (D-2 da FIS-09): a licença é lida da base a cada chamada.
  - As notas emitidas pela NotaBig não aparecem no `emissao_log` (painel de saúde fiscal do legado) até a FIS-10.
- **Efeitos em docs e regras (a aplicar na aceitação):** `docs/decisoes/README.md` (linha da ADR-003); `strangler-migration` §1 (acrescentar à exceção da fase 3 "e a ponte `legado-erp` de NF-e, sem virada"); ADR-001 e ADR-002: nota no topo apontando para esta; `docs/_arquitetura/SUMMARY.md`; `docs/erp-portas-de-entrada.md`.

## 5. Como reverter

- **Uma loja:** `PUT /v2/fiscal/provedores/{licencaId}` com `FOCUS`. As notas já emitidas pela NotaBig continuam consultáveis e canceláveis pela ponte (decisão 4).
- **Tudo:** manter (ou devolver) `/erp/fiscal/nfe/*` ao legado no nginx (`infra/nginx/README.md`). Antes de devolver, conferir se há lojas em `NOTABIG` com notas ainda `PROCESSANDO` ou que ainda precisem de cancelamento: depois da volta, o legado não as enxerga.
- **Código:** remover `legado-erp/fiscal/` e as peças registradas no `fiscal.module.ts`. As tabelas novas podem ficar (vazias).
