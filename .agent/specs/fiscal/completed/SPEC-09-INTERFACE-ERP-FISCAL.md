# Fiscal 09 — Interface do ERP no `/v2` (`/v2/erp/fiscal/*`) e padrão comum com o backup

| Campo        | Valor |
|--------------|-------|
| Status       | Concluída (2026-12-14), com a verificação real em homologação **não verificada** (do usuário) |
| Lugar        | Sistema novo (`apps/api/src/modulos/fiscal/`, `apps/api/src/plataforma/seguranca/`, `apps/api/src/modulos/backup/http/`); docs em `docs/` |
| Fase         | 3 · Fiscal, construção antecipada ([ADR-001](../../../docs/fiscal/adr/ADR-001-CONSTRUIR-ANTES-DAS-FASES-1-E-2.md)), **ampliada pela [ADR-002 do fiscal](../../../docs/fiscal/adr/ADR-002-ROTAS-V2-DO-ERP-ANTES-DA-ORDEM.md) (aceita em 2026-12-14)** |
| Dependências | FIS-01 a FIS-07 (concluídas), PLAT-04 (guard do ERP), backup BKP-03 (a interface que serve de modelo). Para o teste real: janela da NotaBig até 2026-12-19 e `.env` do usuário |
| Bloqueia     | Ponte `legado-erp` do fiscal (agora **FIS-13**, ver Revisão 6 do índice), FIS-10 (franquia/cota: precisa da licença resolvida aqui) |
| Referência   | [`api-contract`](../../../rules/api-contract.md) §1 a §6 e §10; [`docs/erp-cabecalho-versao.md`](../../../../docs/erp-cabecalho-versao.md); [`docs/fiscal-v2/10`](../../../../docs/fiscal-v2/10-pendencias-e-divergencias-notabig.md) U1; [`docs/fiscal-v2/02`](../../../../docs/fiscal-v2/02-planejamento-nfe-mvp.md) §2.5 (porta de direitos com adaptador em `infra/legado/`); controller de referência `apps/api/src/modulos/backup/http/erp-backups.controller.ts` |

> **Revisão 1 (2026-12-14) — o teste de conformidade muda de pasta (decisão do usuário):** a spec mandava criar `plataforma/seguranca/testes/rotas-do-erp-padrao.test.ts` subindo os módulos `backup` e `fiscal`. Isso é **impossível**: a regra `plataforma-nao-conhece-modulos` do dependency-cruiser proíbe qualquer arquivo de `src/plataforma/` (testes inclusive) de importar `src/modulos/` (confirmado com um arquivo de prova: `npm run fronteiras` falha com 1 violação). O teste passa a ficar em **`apps/api/testes/rotas-do-erp-padrao.test.ts`**, fora do `src/` (onde já moram `testes/contrato`, `testes/fronteiras` e `testes/mutacao`) e dentro do projeto `integracao` do Vitest (`testes/**/*.test.ts`), que precisa de PostgreSQL. Os casos P4 e P5 não mudam. A listagem das rotas (`DiscoveryService`) fica dentro do próprio teste (nenhum arquivo novo de produção). O teste do decorator (P1 a P3) continua em `plataforma/seguranca/testes/`, porque não importa módulo nenhum. Nada em `vitest.config.ts` nem em `.dependency-cruiser.cjs` mudou.
>
> **Revisão 2 (2026-12-14) — o decorator devolve `hwid`, o backup chama de `hwidDoToken`:** §6.A.2 dizia que `licencaDoToken(req)` "vira `licenca`". Mas os casos de uso do backup recebem o campo `hwidDoToken`, e o decorator devolve `hwid` (§6.A.1). O controller do backup ganhou uma conversão de uma linha (`entradaDa(licenca)`), só de nome. Nenhuma resposta, guard ou esquema mudou.

> **Revisão 3 (2026-12-14) — decisões e desvios da implementação:**
> - **Módulos-base (decisão do usuário):** o legado soma três origens de módulos (base `incluidoPorPadrao` + plano + extras vigentes); a §5 só cita plano + extras. Decidido **seguir a spec**: o `LicencasDoFiscalSql` não conta os módulos-base. Diferença conhecida: se o NFE virar módulo-base, o legado libera e o `/v2` recusa.
> - **Guard dentro do caso de uso:** a conferência de "máquina revogada" (§6.B.4, passo 1) ficou dentro do `ResolverEmitente` (recebe o `hwid`), sem um caso de uso separado. Mesmo comportamento: 401 antes do pipe e antes de ler a licença. O `ResolverEmitente` devolve também a `licenca` inteira, para a `config` não ler a base de novo.
> - **`numero` ignorado:** na emissão, um `numero` no corpo do ERP é descartado (D-7: a plataforma aloca). Na **conferência** o `numero` continua exigido (DV-54).
> - **Cancelamento e carta sem `cnpj` no corpo:** dois DTOs novos em `esquemas.ts` (`PedidoDeCancelamentoDoErpDto`, `PedidoDeCartaDoErpDto`); a inutilização mantém o `cnpj` no corpo, só conferido contra a ficha.
> - **`LICENCA_NAO_ATIVA` na config:** pelo HTTP é inalcançável (o guard recusa licença não ativa com 403 até na config, §6.B.1); a pendência existe no caso de uso. Certificado `AUSENTE` não gera pendência (a §4.2 só lista `CERTIFICADO_VENCIDO`).
> - **Isolamento entre lojas:** quem garante o 404 da nota de outra loja é a pergunta à NotaBig pelo CNPJ **da licença** (o cancelamento consulta a NotaBig mesmo sem registro local, D-2 da FIS-05).
> - **Fora da lista (arquivos de apoio):** `testes/apoio/app-do-fiscal.ts` e `rotas-v2.test.ts` (troca padrão da porta `LICENCAS_DO_FISCAL` por uma em memória, porque o `FiscalModule` passou a pedir o banco); `testes/apoio/licencas-sql.ts` e `testes/em-memoria/licencas-do-fiscal-em-memoria.ts` (semeadura e porta em memória); `LICENCAS_DO_FISCAL` exportado do `fiscal.module.ts`.
> - **Pendências levadas à FIS-13/FIS-10:** a `orientacao` de nota PROCESSANDO e algumas mensagens ainda citam a URL do painel (`GET /v2/fiscal/nfe/...`); cancelar uma `ref` inexistente grava uma linha de evento antes do 404.

## 1. Objetivo

O ERP da loja já tem uma "porta de entrada" padronizada no sistema novo: `/v2/erp/*`, com token RS256 da licença, `X-ERP-Versao` obrigatório, sucesso em `{ data }` e erro em `{ erro: { codigo, mensagem, detalhes } }`. O **backup** usa isso. O **fiscal não tem nenhuma rota assim** (só admin). Esta spec faz duas coisas:

- **Parte A — padrão único.** Tira a cópia solta do jeito de ler "quem é a licença" (hoje a função `licencaDoToken` do backup), cria um decorator da plataforma para isso, escreve a página de referência do padrão (`docs/erp-v2-padrao.md`) e um teste que **quebra o CI** se uma rota `/v2/erp/*` não seguir o padrão. O backup passa a usar o decorator (sem mudar nenhuma resposta).
- **Parte B — fiscal pelo ERP.** Cria `/v2/erp/fiscal/*` para a **NF-e** (NotaBig, homologação): config, conferir, emitir, consultar, cancelar, carta de correção, inutilizar e arquivos. O **CNPJ vem da licença**, a licença é conferida a **cada chamada**, e o ERP nunca escolhe o emitente.

Em uma frase: **o ERP pede, a plataforma decide o CNPJ e o ambiente**, com as mesmas regras de formato do backup.

## 2. Escopo

**Dentro do escopo**
- Parte A: decorator `@LicencaDoErp()`, página `docs/erp-v2-padrao.md`, teste de conformidade das rotas `/v2/erp/*`, troca no controller do backup.
- Parte B: 12 rotas `/v2/erp/fiscal/*` (§4), porta `LicencasDoFiscal` + adaptador SQL de leitura, domínio `direito-fiscal`, guard do módulo, controllers finos que **reaproveitam os casos de uso das FIS-03 a FIS-07**.

**Fora do escopo** (registrado)
- **Cota, franquia, excedente, `emissao_log`, idempotência por `X-Idempotency-Key`, duplicidade por hash:** FIS-10 (o `X-Idempotency-Key` já é coberto pela `ref`, que é a trava de duplicidade da NotaBig).
- **NFC-e e NFS-e:** FIS-08 (NFC-e); NFS-e não existe na NotaBig.
- **Enviar certificado, CSC e ativação pelo ERP:** continuam só no admin (`/v2/fiscal/certificados`). O `.pfx` e a senha são segredo; abrir esse caminho para a loja é decisão à parte (pergunta Q-3).
- **Numeração (`GET/PUT /v2/fiscal/numeracao`):** só admin (semente manual). O ERP **não manda `numero`** (U2: a plataforma aloca).
- **Ponte `legado-erp` (`/erp/fiscal/*`), virada no nginx, o ERP chamar `/v2/erp/fiscal`:** ADR-001, decisão 2.2.
- **Cliente Python do ERP:** o `openapi.json` já descreve as rotas; gerar o cliente fica para quando o ERP for consumir (`api-contract` §7).
- **Produção (`ambiente: 1`):** ADR-001, decisão 3.

## 3. Arquivos afetados

| Arquivo | Ação | O quê |
|---------|------|-------|
| `apps/api/src/plataforma/seguranca/licenca-do-erp.decorator.ts` | criar | Decorator de parâmetro `@LicencaDoErp()`: devolve `{ licencaId, hwid }` do `req.erp` |
| `apps/api/src/plataforma/seguranca/testes/licenca-do-erp.decorator.test.ts` | criar | Casos P1 a P3 |
| `apps/api/testes/rotas-do-erp-padrao.test.ts` | criar | Conformidade: toda rota `/v2/erp/*` é `@RotaDoErp()` e toda `@RotaDoErp()` está em `/v2/erp/*` (casos P4 e P5). **Fora do `src/`** (Revisão 1) |
| `apps/api/src/modulos/backup/http/erp-backups.controller.ts` | alterar | Remove a função `licencaDoToken`; usa `@LicencaDoErp()`. **Nenhuma resposta muda** |
| `docs/erp-v2-padrao.md` | criar | A página de referência do padrão (§6.A.3) |
| `apps/api/src/modulos/fiscal/dominio/direito-fiscal.ts` | criar | Regra pura: a licença pode usar o fiscal? |
| `apps/api/src/modulos/fiscal/dominio/erros.ts` | alterar | Códigos novos (§4.3) |
| `apps/api/src/modulos/fiscal/aplicacao/portas/licencas-do-fiscal.ts` | criar | Porta que lê a licença e a ficha fiscal |
| `apps/api/src/modulos/fiscal/aplicacao/resolver-emitente.ts` | criar | Caso de uso: licença → `{ cnpj, ambiente, modulos }`, ou erro |
| `apps/api/src/modulos/fiscal/aplicacao/consultar-config-fiscal.ts` | criar | Caso de uso do `GET /v2/erp/fiscal/config` |
| `apps/api/src/modulos/fiscal/infra/legado/licencas-do-fiscal-sql.ts` | criar | **O único arquivo do fiscal que lê as tabelas da licença** (só leitura) |
| `apps/api/src/modulos/fiscal/http/erp-fiscal.guard.ts` | criar | Guard: máquina revogada (401) + direito fiscal; guarda o emitente na requisição |
| `apps/api/src/modulos/fiscal/http/emitente-do-erp.ts` | criar | Decorator `@EmitenteDoErp()` e o tipo `req.emitenteDoErp` |
| `apps/api/src/modulos/fiscal/http/erp-fiscal.controller.ts` | criar | `GET /v2/erp/fiscal/config` |
| `apps/api/src/modulos/fiscal/http/erp-nfe.controller.ts` | criar | Conferir, emitir, consultar |
| `apps/api/src/modulos/fiscal/http/erp-nfe-eventos.controller.ts` | criar | Cancelamento, carta, inutilização |
| `apps/api/src/modulos/fiscal/http/erp-nfe-arquivos.controller.ts` | criar | XML, DANFE e arquivos dos eventos |
| `apps/api/src/modulos/fiscal/http/esquemas.ts` | alterar | Esquemas de **saída** da `config`; o esquema de entrada reaproveita os atuais |
| `apps/api/src/modulos/fiscal/aplicacao/portas/consulta-do-token.ts` | alterar | Comentário do `Contexto.quem`: "id do admin **ou** da licença" (tipo não muda) |
| `apps/api/src/modulos/fiscal/fiscal.module.ts` | alterar | Registra porta, guard, casos de uso novos e os 4 controllers |
| `apps/api/src/modulos/fiscal/testes/**` | criar | Casos §10 (domínio, caso de uso, SQL, rotas) |
| `apps/api/openapi.json` | regenerar | `npm run openapi --workspace=apps/api`, no mesmo commit |
| `.agent/docs/fiscal/CHANGELOG.md`, `SUMMARY.md`; `.agent/docs/_arquitetura/SUMMARY.md`; `docs/erp-portas-de-entrada.md` | alterar | Documentação (skill `doc` §7) |

**Não muda:** `schema.prisma`, migrações, legado (`apps/server`), `legado-erp`, nginx, nenhum caso de uso das FIS-03 a FIS-07, nenhuma rota `/v2/fiscal/*` de admin.

## 4. Contrato da API

Todas: `@RotaDoErp()` (401 sem token, 400 `ERP_VERSAO_AUSENTE` sem `X-ERP-Versao`, 426 `ERP_DESATUALIZADO` abaixo da mínima), sucesso em `{ data }`, erro em `{ erro }`. O **CNPJ nunca aparece na URL ou na query**. As respostas de nota são **as mesmas** das rotas de admin (mesmos esquemas `respostaDaNota` etc.).

### 4.1. Rotas

| Rota | Sucesso | Casos de uso reaproveitados | Observações |
|------|---------|-----------------------------|-------------|
| `GET /v2/erp/fiscal/config` | 200 | `ConsultarConfigFiscal` (novo) | **Sem exigir o módulo** (como o legado): é o ERP que ainda não emite que mais precisa saber por quê |
| `POST /v2/erp/fiscal/nfe/conferir` | 200 | `ConferirNota` | Não grava |
| `POST /v2/erp/fiscal/nfe` | 201 criou / 200 já existia | `EmitirNota` | Sem `numero` (plataforma aloca); `ref` obrigatória |
| `GET /v2/erp/fiscal/nfe/{ref}` | 200 | `ConsultarNota` | CNPJ da licença |
| `POST /v2/erp/fiscal/nfe/{ref}/cancelamento` | 200 | `CancelarNota` | |
| `POST /v2/erp/fiscal/nfe/{ref}/carta-correcao` | 200 | `CorrigirNota` | |
| `POST /v2/erp/fiscal/nfe/inutilizacao` | 201 / 200 | `InutilizarNumeros` | |
| `GET /v2/erp/fiscal/nfe/{ref}/xml` | 200 (bytes) | `BaixarArquivo` | Sem envelope (como a FIS-06) |
| `GET /v2/erp/fiscal/nfe/{ref}/danfe` | 200 (bytes) | `BaixarArquivo` | |
| `GET /v2/erp/fiscal/nfe/{ref}/cancelamento/xml` | 200 (bytes) | `BaixarArquivo` | |
| `GET /v2/erp/fiscal/nfe/{ref}/carta-correcao/{sequencia}/xml` e `/pdf` | 200 (bytes) | `BaixarArquivo` | |

### 4.2. `GET /v2/erp/fiscal/config` (200)

```json
{ "data": {
    "cnpj": "12.345.678/0001-95",
    "ambiente": 2,
    "ambienteLiberado": true,
    "moduloNfe": true,
    "certificado": { "situacao": "ATIVO", "venceEm": "2027-03-01T00:00:00.000Z" },
    "pronto": true,
    "pendencias": []
} }
```

- `cnpj` formatado, vindo da **ficha da licença**. `ambiente` é o da ficha; `ambienteLiberado` diz se a **plataforma** deixa emitir nele hoje (`FISCAL_AMBIENTES_LIBERADOS`). O ERP mostra "Homologação" ou "Produção" por aqui, sem chutar (o `/consumo` do legado faz o mesmo).
- `certificado` vem da **ficha** (`certificadoStatus`, `certificadoVencimento`): leitura local, **sem chamar a NotaBig** (rota barata, o ERP pode chamar ao abrir a tela).
- `pendencias`: lista de códigos que impedem emitir (`MODULO_NFE_AUSENTE`, `EMPRESA_NAO_CONFIGURADA`, `CERTIFICADO_VENCIDO`, `AMBIENTE_NAO_LIBERADO`, `LICENCA_NAO_ATIVA`); `pronto` é `pendencias.length === 0`.
- **Nunca** devolve certificado, senha, tokens da Focus ou da NotaBig.

### 4.3. Erros novos (além dos já existentes do fiscal)

Seguem o estilo do backup (`LICENCA_<STATUS>` com o nome do status, para o ERP decidir pelo código).

| Código | Status | Quando |
|--------|--------|--------|
| `LICENCA_HWID_REVOGADO` | 401 | Máquina trocada (mesmo código e texto do backup) |
| `FISCAL_LICENCA_NAO_ENCONTRADA` | 404 | A licença do token não existe |
| `LICENCA_<STATUS>` (`LICENCA_SUSPENSA`, `LICENCA_REVOGADA`, `LICENCA_BLOQUEADA`, `LICENCA_AGUARDANDO`, `LICENCA_VENCIDA`) | 403 | Status diferente de `ATIVA`, ou `ATIVA` com vencimento no passado (código `LICENCA_VENCIDA`) |
| `MODULO_FISCAL_NAO_CONTRATADO` | 403 | A licença não tem o módulo `NFE` (plano ou extra vigente). Texto: "Sua licença não inclui o módulo NFE. Fale com o suporte para contratá-lo." |
| `EMPRESA_FISCAL_NAO_CONFIGURADA` | 409 | Não há ficha fiscal (CNPJ) para o cliente da licença |
| `CNPJ_DIFERENTE_DA_LICENCA` | 403 | O `emitente.cnpj` (ou `cnpj` da inutilização) do corpo não é o da ficha. A mensagem **não** repete o CNPJ da ficha |
| `AMBIENTE_DIFERENTE_DA_FICHA` | 409 | O `ambiente` do corpo não é o da ficha |

`AMBIENTE_NAO_LIBERADO` (409, já existe) continua valendo quando a ficha está em produção e a plataforma só libera homologação.

## 5. Dados e eventos

- **Nenhuma tabela, migração ou evento.** O fiscal só **lê**.
- Adaptador de leitura `infra/legado/licencas-do-fiscal-sql.ts` (nomes de tabela conferidos no `schema.prisma` do legado):

| Tabela (schema `public`) | Para quê |
|--------------------------|----------|
| `licencas` | `status`, `dataVencimento`, `clienteId`, `planoId` |
| `licencas_hwids_revogados` | a máquina foi revogada? |
| `plano_modulos` + `modulos` (`identificador`, `ativo`) | módulos do plano |
| `licencas_modulos_extras` + `modulos` | módulos extras **vigentes** (`dataVencimento` nulo ou futuro) |
| `empresas_fiscal_config` | `cnpj`, `ambiente`, `certificadoStatus`, `certificadoVencimento`, por `clienteId` |

- Só `SELECT`. **Datas sem fuso** (`timestamp`) são lidas com `AT TIME ZONE 'UTC'`, como o backup (`docs/_shared/learn/2026-12-01-datas-do-prisma-no-pg-sem-fuso.md`).
- Fica claro no cabeçalho do arquivo: "na fase 5 este arquivo é trocado por `licenca.obterDireitos`".

## 6. Especificação técnica

### 6.A. Parte A — o padrão comum

**6.A.1. Decorator** (`plataforma/seguranca/licenca-do-erp.decorator.ts`)

```ts
import { createParamDecorator, type ExecutionContext } from '@nestjs/common'
import type { Request } from 'express'

// "createParamDecorator" cria um decorator que vai ANTES de um parâmetro do método:
//   status(@LicencaDoErp() licenca) { ... }
// O Nest chama a função abaixo a cada requisição e entrega o resultado como o valor do parâmetro.
// Assim, nenhum controller precisa mais "pescar" req.erp à mão (o backup tinha uma função
// copiada só para isso).
export const LicencaDoErp = createParamDecorator(
  (_dados: unknown, contexto: ExecutionContext): { licencaId: string; hwid: string | null } => {
    const req = contexto.switchToHttp().getRequest<Request>()
    // req.erp é preenchido pelo guard global da plataforma em toda rota @RotaDoErp().
    // Se não estiver aqui, a rota esqueceu o @RotaDoErp(): é erro de PROGRAMAÇÃO, não do ERP.
    // Falhar alto é melhor que seguir com licença vazia (o backup antigo usava '' no lugar).
    if (!req.erp) throw new Error('@LicencaDoErp() usado numa rota sem @RotaDoErp().')
    return { licencaId: req.erp.licencaId, hwid: req.erp.hwid }
  },
)
```

**6.A.2. Backup.** Em `erp-backups.controller.ts`, apague `licencaDoToken(req)` e troque `@Req() req: Request` por `@LicencaDoErp() licenca` nos 4 métodos; `licencaDoToken(req)` vira `licenca`. Nada mais muda (mesmos guards, mesmos esquemas, mesmo OpenAPI).

**6.A.3. `docs/erp-v2-padrao.md`** (uma página; é a **fonte** do padrão, no mesmo estilo dos `docs/erp-*.md`):
1. Cabeçalhos que o ERP manda: `Authorization: Bearer <token RS256>`, `X-ERP-Versao: 2.14.0` (obrigatório), `X-Request-Id` (opcional).
2. Ordem de conferência de toda rota `/v2/erp/*`: token → versão → guard do módulo (máquina revogada, direitos) → pipe Zod (corpo) → caso de uso.
3. Formato de sucesso e de erro; tabela de status (cópia resumida do `api-contract` §5).
4. Quem decide o quê: **licença, CNPJ, ambiente e servidor vêm do token e da base, nunca do corpo**.
5. Checklist "criei uma rota do ERP" (o do `api-contract` §10, só a parte do ERP) e a lista das rotas do backup e do fiscal.

**6.A.4. Teste de conformidade** (`apps/api/testes/rotas-do-erp-padrao.test.ts`, ver a Revisão 1). Sobe o app de teste com os módulos `backup` e `fiscal`, lê as rotas registradas (o `DiscoveryService` do Nest lista controllers e métodos) e confere por reflexão: (a) toda rota cujo caminho começa com `v2/erp/` tem o carimbo `erp`; (b) todo método com carimbo `erp` está sob `v2/erp/`. É o mesmo espírito do `conferir-rotas-no-boot`: o padrão deixa de ser combinado e vira verificação.

### 6.B. Parte B — o fiscal

**6.B.1. Domínio** (`dominio/direito-fiscal.ts`): função **pura**, sem Nest nem banco.

```ts
import { ErroDeNegocio } from '../../../plataforma/erros/erro-de-negocio'

// O que o adaptador devolve sobre a licença (já nos NOSSOS nomes).
export type LicencaFiscal = {
  id: string
  status: 'AGUARDANDO' | 'ATIVA' | 'SUSPENSA' | 'REVOGADA' | 'BLOQUEADA' | 'VENCIDA'
  venceEm: Date | null
  modulos: string[] // identificadores vigentes (plano + extras): ['NFE', ...]
  empresa: { cnpj: string; ambiente: number; certificadoStatus: string; certificadoVenceEm: Date | null } | null
}

// Confere TUDO que impede o ERP de usar o fiscal. Lança o erro com código para o ERP decidir.
// "exigirModulo" é falso só na rota de config: quem ainda não emite precisa ler o motivo.
export function exigirDireitoFiscal(licenca: LicencaFiscal, agora: Date, opcoes: { exigirModulo: boolean }): void {
  // 1. Qualquer status que não seja ATIVA bloqueia; o código leva o nome do status (como o backup).
  if (licenca.status !== 'ATIVA')
    throw new ErroDeNegocio(`LICENCA_${licenca.status}`, `Licença ${licenca.status.toLowerCase()} — fiscal indisponível.`, 'PROIBIDO')
  // 2. ATIVA mas já vencida (a rotina noturna ainda não marcou): mesma situação para quem usa.
  if (licenca.venceEm && licenca.venceEm < agora)
    throw new ErroDeNegocio('LICENCA_VENCIDA', 'Licença vencida — fiscal indisponível até a renovação.', 'PROIBIDO')
  // 3. Módulo NFE contratado. SEM a "liberação de token legado" do ModuloGuard antigo:
  //    aqui a licença é lida da base a cada chamada, então não há token antigo para poupar (achado S2).
  if (opcoes.exigirModulo && !licenca.modulos.includes('NFE'))
    throw new ErroDeNegocio('MODULO_FISCAL_NAO_CONTRATADO', 'Sua licença não inclui o módulo NFE. Fale com o suporte para contratá-lo.', 'PROIBIDO')
  // 4. Ficha fiscal (CNPJ) do cliente.
  if (opcoes.exigirModulo && !licenca.empresa)
    throw new ErroDeNegocio('EMPRESA_FISCAL_NAO_CONFIGURADA', 'A empresa fiscal desta licença ainda não foi configurada.', 'CONFLITO')
}
```

**6.B.2. Porta** (`aplicacao/portas/licencas-do-fiscal.ts`): `porId(licencaId): Promise<LicencaFiscal | null>` e `hwidRevogado(licencaId, hwid): Promise<boolean>`. A implementação é o `LicencasDoFiscalSql` (§5); nos testes entra uma versão em memória.

**6.B.3. Caso de uso `ResolverEmitente`:** carrega a licença (404 `FISCAL_LICENCA_NAO_ENCONTRADA` se faltar), chama `exigirDireitoFiscal` e devolve `{ licencaId, cnpj, ambiente }`. Recebe `exigirModulo` para a rota de config.

**6.B.4. Guard `ErpFiscalGuard`** (roda **depois** do guard global, que já preencheu `req.erp`, e **antes** do pipe, como o `MaquinaNaoRevogadaGuard` do backup):
1. máquina revogada → 401 `LICENCA_HWID_REVOGADO` (um hwid ausente não é revogação; o corpo decide depois);
2. `ResolverEmitente` (com `exigirModulo` = `false` só nas rotas marcadas `@SemModuloFiscal()`, que é só a `config`);
3. grava o emitente em `req.emitenteDoErp`, que o decorator `@EmitenteDoErp()` entrega ao controller.

**6.B.5. Controllers finos.** Cada método: pega `@EmitenteDoErp() emitente`, **confere o corpo contra ele** e chama o **mesmo caso de uso** do admin. Exemplo da emissão:

```ts
@Post()
@RotaDoErp() // token RS256 + X-ERP-Versao
@RespostaV2(respostaDaNota, 'NotaEmitidaPeloErp', 201)
@RespostaV2(respostaDaNota, 'NotaJaRegistradaPeloErp', 200)
async emitir(
  @Req() req: Request,
  @EmitenteDoErp() emitente: EmitenteDoErp,
  @Body() corpo: PedidoDeEmissaoDto,
  @Res({ passthrough: true }) res: Response,
) {
  // O ERP NÃO escolhe o emitente: o CNPJ e o ambiente do corpo só são CONFERIDOS contra a ficha.
  conferirCorpoContraEmitente(emitente, { cnpj: corpo.emitente.cnpj, ambiente: corpo.ambiente })
  const resultado = await this.emitirNota.executar({
    ...contextoDoErp(req, emitente), // quem = o id da licença (não há admin aqui)
    pedido: corpo as PedidoDeNota,
  })
  res.status(resultado.criadoAgora ? 201 : 200) // 201 só quando CRIOU o registro (igual ao admin e ao backup)
  return respostaDe(resultado)
}
```

`conferirCorpoContraEmitente` (função pura em `http/emitente-do-erp.ts`) lança `CNPJ_DIFERENTE_DA_LICENCA` (403) ou `AMBIENTE_DIFERENTE_DA_FICHA` (409). Nas rotas **sem CNPJ no corpo** (consultar, cancelar, carta, arquivos), o CNPJ passado ao caso de uso é o `emitente.cnpj`. Como o registro da nota é por (CNPJ, `ref`), **uma loja não alcança a nota de outra** (um `ref` de outro CNPJ responde 404 como se não existisse).

**6.B.6. `ConsultarConfigFiscal`:** monta o §4.2 a partir de `LicencaFiscal`, das `FISCAL_AMBIENTES_LIBERADOS` (`OpcoesDoFiscal`) e do relógio (certificado vencido). Sem chamada à NotaBig.

## 7. Decisões desta spec

| # | Decisão | Motivo |
|---|---------|--------|
| D-1 | O CNPJ vem da **ficha da licença**; o corpo só é conferido | Igual ao legado ("o CNPJ NÃO vem do corpo"). Inutilizar numeração de outro emitente é irreversível |
| D-2 | O módulo `NFE` é exigido **sempre** (sem a tolerância a token legado) | A licença é lida da base a cada chamada; não há token antigo para poupar. Fecha o achado S2 |
| D-3 | `config` não exige o módulo | Mesma razão do legado: o ERP que ainda não emite precisa ler o motivo |
| D-4 | Reaproveitar os casos de uso e os esquemas de saída do admin | Um só lugar para a regra fiscal; o ERP e o admin nunca divergem |
| D-5 | `Contexto.quem` leva o id da **licença** nas chamadas do ERP | A trilha mostra quem pediu; o tipo continua `string \| null` |
| D-6 | A regra "máquina revogada" é **copiada** no fiscal | Módulos da mesma camada (Negócio) não se importam; a fase 5 unifica em `licenca` |
| D-7 | Sem corpo `numero` e sem `X-Idempotency-Key` | U2 (a plataforma aloca) e a `ref` já é a trava; o cabeçalho entra com a FIS-10 se o ERP precisar |
| D-8 | Decorator na `plataforma/` e teste de conformidade | É o "padrão para o ERP" virando código verificável; mexer em `plataforma/` é divergência, por isso fica **aprovada aqui** (pergunta Q-2) |

## 8. Ajustes em outras specs

- **Índice `specs/fiscal/README.md`:** a linha "FIS-09 Ponte com o ERP (`/erp/fiscal/*`)" passa a **FIS-13**; esta vira FIS-09 (Revisão 6 do índice).
- **FIS-01 §6.4.2** (`Contexto`): nota de revisão de que `quem` também pode ser o id da licença (D-5).
- **`docs/erp-portas-de-entrada.md`:** acrescentar as rotas `/v2/erp/fiscal/*` e apontar para `docs/erp-v2-padrao.md`.

## 9. Critérios de aceite

- [x] `@LicencaDoErp()` existe, falha alto sem `@RotaDoErp()`, e o backup o usa; os testes do backup e as 50 gravações de contrato (`legado-erp`) continuam verdes, e o `openapi.json` do backup não muda
- [x] O teste de conformidade (`apps/api/testes/rotas-do-erp-padrao.test.ts`) falha de propósito se uma rota `/v2/erp/*` perder o `@RotaDoErp()` (prova com um controller de teste)
- [x] `docs/erp-v2-padrao.md` existe e as rotas do backup e do fiscal estão listadas
- [x] As 12 rotas `/v2/erp/fiscal/*` respondem como a §4, com `{ data }`/`{ erro }` e os códigos da §4.3
- [x] Sem `X-ERP-Versao` → 400 `ERP_VERSAO_AUSENTE`; sem token → 401; máquina revogada → 401 `LICENCA_HWID_REVOGADO` (mesmo com o corpo errado)
- [x] Licença não ativa, vencida, sem módulo `NFE` ou sem ficha: o erro certo (§4.3); a `config` responde mesmo sem o módulo, com `pendencias`
- [x] Corpo com CNPJ ou ambiente diferente da ficha: recusado **antes** de qualquer chamada à NotaBig
- [x] Uma licença não alcança a nota de outra (404)
- [x] Nenhum segredo (certificado, senha, token da NotaBig) em resposta ou log; o CNPJ da ficha **não** aparece na mensagem de `CNPJ_DIFERENTE_DA_LICENCA`
- [x] Nenhuma migração, nenhuma tabela nova, nenhuma escrita no `public`; só um arquivo do fiscal lê tabelas da licença
- [x] `npm run typecheck`, `fronteiras`, `openapi:conferir` e `npm run test:api` verdes, rodados uma vez ao fim
- [ ] **Verificação real (usuário):** `GET /v2/erp/fiscal/config` e uma emissão em homologação com um token RS256 de uma licença de teste, dentro da janela até 2026-12-19. Marcado como **não verificado** até lá

## 10. Casos de teste

**`plataforma/seguranca/testes/licenca-do-erp.decorator.test.ts`**
1. P1: com `req.erp`, devolve `{ licencaId, hwid }`.
2. P2: `hwid` ausente no token vem `null` (não texto vazio).
3. P3: sem `req.erp`, lança o erro de programação.

**`apps/api/testes/rotas-do-erp-padrao.test.ts`** (projeto `integracao`; Revisão 1)
4. P4: todas as rotas `v2/erp/*` do app (backup + fiscal) têm o carimbo `erp`.
5. P5: todo método com carimbo `erp` está sob `v2/erp/`; um controller de teste fora do padrão faz o teste falhar.

**`fiscal/testes/direito-fiscal.test.ts`** (puro, sem banco)
6. Ativa, no prazo, com `NFE` e ficha: passa.
7. Cada status diferente de `ATIVA` → `LICENCA_<STATUS>` (403).
8. `ATIVA` com vencimento no passado → `LICENCA_VENCIDA`; vencendo exatamente agora ainda não é vencida (limite).
9. Sem `NFE` → `MODULO_FISCAL_NAO_CONTRATADO`; com `exigirModulo: false` passa.
10. Sem ficha → `EMPRESA_FISCAL_NAO_CONFIGURADA` (409).

**`fiscal/testes/resolver-emitente.test.ts` e `consultar-config-fiscal.test.ts`** (portas em memória)
11. Licença inexistente → 404.
12. A `config` lista as `pendencias` certas (módulo ausente, certificado vencido, ambiente não liberado) e `pronto` só sem nenhuma.
13. A `config` não chama a NotaBig (a NotaBig falsa não recebe requisição).

**`fiscal/testes/licencas-do-fiscal-sql.integracao.test.ts`** (PostgreSQL descartável, tabelas do legado criadas pelo apoio)
14. Módulos = plano + extras vigentes; extra vencido não conta; módulo `ativo=false` não conta.
15. `hwidRevogado` verdadeiro só para o par licença+hwid.
16. A ficha vem pelo `clienteId` da licença; cliente sem ficha → `empresa: null`.
17. Datas sem fuso lidas como UTC (vencimento perto da meia-noite).

**`fiscal/testes/rotas-v2-erp.test.ts`** (app de verdade + NotaBig falsa + portas em memória; token RS256 de teste)
18. Cada uma das 12 rotas: 401 sem token, 400 `ERP_VERSAO_AUSENTE`, 426 com versão antiga.
19. Máquina revogada → 401 `LICENCA_HWID_REVOGADO`, mesmo com corpo inválido (o guard vem antes do pipe).
20. Licença suspensa, vencida e sem módulo: erro certo; `config` continua 200 sem o módulo.
21. Emissão feliz: 201 e depois 200 na repetição; o CNPJ enviado à NotaBig é o da ficha; número alocado pela plataforma.
22. Corpo com CNPJ de outra empresa → 403 `CNPJ_DIFERENTE_DA_LICENCA` **sem** chamar a NotaBig; ambiente diferente → 409.
23. Ficha em produção com `FISCAL_AMBIENTES_LIBERADOS=2` → 409 `AMBIENTE_NAO_LIBERADO`.
24. Licença A não consulta, cancela nem baixa a nota da licença B (404).
25. Arquivos: bytes sem envelope e com o tipo certo (XML/PDF); `sequencia` inválida → 422.
26. Sem `NOTABIG_*` configurado → 503 `NOTABIG_NAO_CONFIGURADA`.
27. Segredos de mentira (token da NotaBig, `.pfx`) **não** aparecem no log nem na resposta.

**Backup (regressão):** `rotas-v2.test.ts` do backup e `legado-confere`/`adaptador-confere` (50 gravações) sem alteração e verdes.
