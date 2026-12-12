# Fiscal — Resumo da implementação

> Reescrito (não acumulado) ao concluir uma spec avulsa ou a última spec de uma série (skill `doc` §7.1).

_Última atualização: 2026-12-12 (FIS-04; série FIS-01 a FIS-04 concluída)_

## Onde o módulo está

Em construção em `apps/api` (construção antecipada, [ADR-001 do fiscal](./adr/ADR-001-CONSTRUIR-ANTES-DAS-FASES-1-E-2.md)): a primeira entrega na **NotaBig** está pronta e testada **sem rede** (NotaBig falsa e portas em memória). O ERP continua emitindo pela Focus no legado (`/erp/fiscal/*`); nenhuma rota foi virada. A **verificação real em homologação** ainda não foi feita (ver pendências).

## O que está pronto

| Área | Entrega | Spec |
|------|---------|------|
| API /v2 | `GET /v2/fiscal/eu`: permissões e vencimento do token da NotaBig, com `aviso` | 01 |
| API /v2 | `POST /v2/fiscal/certificados` (201) e `GET /v2/fiscal/certificados/{cnpj}`: certificado A1 no cofre da NotaBig | 02 |
| API /v2 | `POST /v2/fiscal/nfe/conferir`: confere a NF-e sem emitir | 03 |
| API /v2 | `POST /v2/fiscal/nfe` (201/200) e `GET /v2/fiscal/nfe/{ref}?cnpj=`: emite e consulta a NF-e (modelo 55, só `ambiente: 2`) | 04 |
| Banco | Tabela `fiscal.nota` (só situação e identificadores) e a primeira migração do `apps/api` | 04 |
| Plataforma | Base Prisma do `apps/api` (`prisma.config.ts`, `ClienteDoPrisma`, scripts, CI, `deploy.sh`, regra `prisma-so-na-infra`), dividida com a backup SPEC-09 | 01 |

Todas as rotas são **só do admin**, respondem no formato da `api-contract` (`camelCase`, erros com `codigo`) e, sem `NOTABIG_URL_BASE` e `NOTABIG_TOKEN`, respondem 503 `NOTABIG_NAO_CONFIGURADA`.

## Arquivos principais

- `apps/api/src/modulos/fiscal/infra/notabig/cliente-http.ts` — o único lugar que fala HTTP com a NotaBig (sem retentativa, log sem segredo)
- `apps/api/src/modulos/fiscal/infra/notabig/mapper-erros.ts` e `mapper-resposta.ts` — os únicos que conhecem os nomes da NotaBig (tradução para os nossos)
- `apps/api/src/modulos/fiscal/dominio/nota.ts` — situações da nota e transições sem regressão
- `apps/api/src/modulos/fiscal/aplicacao/emitir-nota.ts` e `confirmar-nota.ts` — "registrar antes, confirmar depois" (E2)
- `apps/api/src/modulos/fiscal/aplicacao/portas/cofre-de-certificados.ts` — a classe `Segredo` (certificado e senha nunca vão para log)
- `apps/api/src/modulos/fiscal/infra/prisma/registro-de-notas-prisma.ts` — o registro em `fiscal.nota`
- `apps/api/prisma/schema.prisma` e `apps/api/prisma/migrations/` — schema e migrações do sistema novo

## Como usar / integrar

- `index.ts` exporta só o `FiscalModule`: nenhum outro módulo usa o fiscal ainda. Nenhum evento publicado nem escutado.
- Ligar em homologação: preencher no `apps/api/.env` as variáveis do bloco "Fiscal (NotaBig)" do `.env.example` (`NOTABIG_URL_BASE`, `NOTABIG_TOKEN`, `NOTABIG_CHAVE_TESTE`) e recarregar o `api-nova`. Desligar: apagar URL e token.
- `FISCAL_ANEXAR_REGISTRO=true` mostra o nosso registro nas respostas de emissão e consulta (modo teste).

## Pendências conhecidas

- **Verificação real em homologação** (roteiro §3; critérios "teste real" das 4 specs): é do usuário, com o `.env` preenchido, os pedidos N3 e N10 à NotaBig e a janela de teste até **2026-12-19**.
- Premissas a conferir no teste real ou no OpenAPI da NotaBig: DV-14, 20, 23, 26, 30, 32, 34 e 36 ([specs](../../specs/fiscal/README.md#7-divergências-e-lacunas-encontradas)).
- **DV-35:** o guard de admin do `/v2` não confere papel; o "403 para quem não é admin" das specs depende de decisão do usuário (mexe em `plataforma/seguranca`).
- Fora desta série: ponte `legado-erp`, cota e franquia, tarefa `conferir-pendentes`, cancelamento, carta de correção, inutilização, XML/DANFE, NFC-e e produção; ADR de troca de provedor (Focus → NotaBig) antes de a ponte usar a NotaBig.
- Limite conhecido: a `UnidadeDeTrabalho` (pg) e o Prisma não dividem transação; decidir quando a cota entrar.
