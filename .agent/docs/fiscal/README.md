# Fiscal (`fiscal`) — Visão geral

> Descreve **o que existe hoje** (commit `981fa71`, levantado em 2026-11-30) e o **destino no Plano de Refatoração**. Mantido pelo time: o agente só propõe mudanças.

## 1. O que é

Emissão de **NF-e**, **NFC-e** e **NFS-e** em nome das lojas, pela **Focus NFe**, com **franquia mensal** de notas por licença, notas extras, fechamento de **excedente**, cadastro fiscal da empresa (certificado, CSC), rota municipal da NFS-e e **saúde fiscal** para o admin. O ERP chama `/erp/fiscal/*`; o admin acompanha em `/fiscal/*`.

## 2. Lugar no plano

| Campo | Valor |
|-------|-------|
| Camada | **Negócio** |
| Fase da migração | **3 · Fiscal** (reaproveita mappers e testes; fila com retentativa) |
| Tabelas que são dele | empresa_fiscal_config, municipio_nfse, consumo_fiscal, emissao_log, fatura_excedente_fiscal, aviso_fiscal, idempotencia_fiscal |
| Publica (eventos) | `ExcedenteFechado`, `FranquiaAtingida` |
| Escuta | — |
| Pode chamar (`index.ts`) | `licenca` (`obterDireitos`), `identidade`, `catalogo` |

## 3. Onde está o código

| Parte | Hoje (legado) | Alvo |
|-------|---------------|------|
| Regras | `features/fiscal/` (`fiscal-emissao`, `fiscal-nfse`, `fiscal-franquia`, `fiscal-cota`, `fiscal-excedente`, `fiscal-onboarding`, `fiscal-municipio`, `fiscal-saude`, `fiscal-comum.ts`) | `modulos/fiscal` |
| Focus NFe | `common/focus-nfe/` (`focus-nfe.service`, `focus-payload.mapper`, `focus-empresa.mapper`, `focus-nfse-municipal.mapper`) | `modulos/fiscal/infra/` (mappers reaproveitados com os testes) |
| Cifra dos tokens | `common/cripto/segredo-fiscal.ts` (AES-256-GCM) | `modulos/fiscal/infra/` + `FISCAL_TOKENS_KEY` obrigatória |
| Banco | 7 models no `prisma/schema.prisma` | schema `fiscal` |
| Painel | `apps/web/src/app/fiscal/` | `(painel)/fiscal/` |

## 4. Rotas atuais

| Rota | Quem chama |
|------|------------|
| `POST /erp/fiscal/nfe/{emitir,cancelar,inutilizar,carta-correcao}`, `GET /erp/fiscal/nfe/{consultar,consumo}` | ERP |
| `POST /erp/fiscal/nfce/{emitir,cancelar,inutilizar}`, `GET /erp/fiscal/nfce/{consultar,consumo}` (mesma classe base da NF-e, sem carta de correção) | ERP |
| `POST /erp/fiscal/nfse/{emitir,cancelar}`, `GET /erp/fiscal/nfse/{consultar,municipio,habilitacao,consumo}` | ERP |
| `GET /erp/fiscal/{config,franquia}`, `POST /erp/fiscal/{certificado,ativacao,csc}` | ERP |
| `GET /fiscal/licencas/:id/{consumo,franquia}`, `POST /fiscal/licencas/:id/notas-extras`, `POST /fiscal/excedentes/fechar` | Painel |
| `GET /fiscal/clientes/:id/saude`, `POST /fiscal/clientes/:id/nfse-rota` | Painel |
| `GET /fiscal/municipios`, `POST /fiscal/municipios/:ibge/atualizar`, `PATCH /fiscal/municipios/:ibge` | Painel |
| `PATCH /clientes/:id/configuracao-fiscal` | Painel (hoje no controller de cliente) |

## 5. Conceitos e vocabulário

| Termo | Significado |
|-------|-------------|
| **NF-e / NFC-e / NFS-e** | Nota de produto, cupom do consumidor e nota de serviço (municipal) |
| **Franquia** | Quantidade de notas por mês incluída no plano |
| **Excedente** | Notas acima da franquia, cobradas no fechamento |
| **Idempotência fiscal** | A mesma referência nunca gera duas notas (protege contra reenvio) |
| **Rota municipal (NFS-e)** | Como cada cidade recebe a nota de serviço |
| **Saúde fiscal** | Painel do admin: rota, cidade, última nota, rejeições |

## 6. Fluxos principais

1. ERP pede emissão → confere direitos e franquia → idempotência → Focus → `emissao_log` → consumo.
2. Fechamento mensal → excedente → (alvo) `ExcedenteFechado` → cobrança cobra. Hoje o fiscal lê o `stripeSubscriptionId` da licença para cobrar direto.

## 7. Achados do code review ligados ao módulo

- O fiscal lê a tabela de licença em **8 lugares**, inclusive `stripeSubscriptionId` (acoplamento nº 1 do plano).
- **S10** sem `FISCAL_TOKENS_KEY`, os tokens da Focus ficam em texto puro sem erro.
- Riscos do plano: **R6** (nota perdida ou duplicada) — fila com retentativa e consulta de pendentes.
- Ponto forte: 217 testes, quase todos daqui (`apps/server/test/fiscal/`, `focus-nfe/`, `cripto/`), com `test/apoio/cenario-fiscal.ts`.

## 8. Referências

`apps/server/test/fiscal/` · `apps/server/test/apoio/` · `scripts/censo-fiscal.ts` · Plano §6 e §9.
