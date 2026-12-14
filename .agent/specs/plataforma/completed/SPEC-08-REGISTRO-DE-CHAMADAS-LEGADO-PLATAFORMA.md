# Plataforma 08 — Legado registra cada chamada (rota, versão do ERP, tempo)

| Campo        | Valor |
|--------------|-------|
| Status       | Concluída (2026-12-01) |
| Lugar        | Legado (`apps/server`) + `infra/relatorios/` |
| Fase         | 0 · Fundação — bloco 2 (Portão A) |
| Dependências | — (independe do bloco 1) |
| Bloqueia     | PLAT-09; backup SPEC-07 (a virada compara com a semana anterior no legado) |
| Referência   | [acordo](../../../docs/plataforma/ACORDO.md) D-24; plano §3.1 item 1 e §9 (indicadores); riscos R4 e R8; regra `legacy-server` §1 (pré-requisito da fase 0) |

> **Revisão 1 (2026-12-01) — implementação:**
> - O teste do middleware usa um app **Express** puro com uma rota no mesmo formato, e não um app Nest: os testes do legado são compilados pelo `tsx` sem suporte a decorators (a pasta `test/` fica fora do `tsconfig` do legado).
> - Rota inexistente registra `/<primeiro-pedaço>/*`, como a spec pede; com rota encontrada, `req.baseUrl` + o padrão.
> - O relatório roda com `node --test infra/relatorios/chamadas-por-rota.test.mjs` (o Node 22 não aceita uma pasta no `--test`).
> - O README do relatório recomenda a rotação de logs do PM2 antes do deploy (o log cresce uma linha por chamada).

## 1. Objetivo

Saber, pelos logs do legado, **quem chama cada rota** (por versão do ERP) e **quanto tempo cada rota leva**. É a base para três coisas: o Portão A ("a API registra quem chama cada rota"), a decisão de quando desligar rotas antigas (risco R4) e a comparação de erros e p95 antes e depois de cada virada (risco R8).

## 2. Escopo

**Dentro:** um middleware no legado que escreve uma linha JSON por resposta; um script que lê o log e resume.

**Fora:** mudar qualquer resposta do legado; gravar chamadas em tabela; o ERP passar a mandar o cabeçalho (acordo P-03, fora do repositório).

## 3. Arquivos afetados

| Arquivo | Ação | O quê |
|---------|------|-------|
| `apps/server/src/core/middleware/registro-de-chamadas.ts` | criar | O middleware (§6.1) |
| `apps/server/src/main.ts` | alterar | `app.use(registroDeChamadas)` logo depois do `helmet()` |
| `apps/server/test/plataforma/registro-de-chamadas.test.ts` | criar | §10.1 (`node:test`, sem banco) |
| `infra/relatorios/chamadas-por-rota.mjs` | criar | Relatório (§6.2), Node puro, sem dependência |
| `infra/relatorios/README.md` | criar | Como gerar o relatório na VPS |

## 4. Contrato da API

Nenhuma resposta muda. O cabeçalho `X-ERP-Versao` passa a ser **lido** (nunca exigido).

## 5. Dados e eventos

Nenhum dado no banco. Uma linha no **stdout** do processo `api` por resposta, que o PM2 grava no arquivo de log dele.

## 6. Especificação técnica

### 6.1. Middleware

```ts
// Escreve UMA linha JSON quando a resposta termina. Segue o estilo do legado
// (console), porque o legado não tem pino — e não vai ganhar (legado congelado).
import { randomUUID } from 'node:crypto'
import type { Request, Response, NextFunction } from 'express'

export function registroDeChamadas(req: Request, res: Response, proximo: NextFunction) {
  const inicio = process.hrtime.bigint()
  res.on('finish', () => {
    const linha = {
      tipo: 'chamada',
      quando: new Date().toISOString(),
      metodo: req.method,
      // req.route existe quando o Nest encontrou a rota: dá o PADRÃO (/backups/:licencaId/eventos),
      // sem ids de cliente. Sem rota (404), registra só o primeiro pedaço do caminho.
      rota: (req.baseUrl ?? '') + (req.route?.path ?? '/' + (req.path.split('/')[1] ?? '') + '/*'),
      status: res.statusCode,
      duracaoMs: Math.round(Number(process.hrtime.bigint() - inicio) / 1e6),
      erpVersao: req.header('x-erp-versao') ?? null,
      requisicaoId: req.header('x-request-id') ?? randomUUID(),
    }
    console.log(JSON.stringify(linha))   // nunca corpo, token, cookie nem query string
  })
  proximo()
}
```

- Ligado no `main.ts` com `app.use(registroDeChamadas)` (antes das rotas, depois do Helmet).
- Webhooks (Stripe, Asaas) e todas as outras rotas também são registrados: o relatório filtra depois.

### 6.2. Relatório (`infra/relatorios/chamadas-por-rota.mjs`)

```bash
node infra/relatorios/chamadas-por-rota.mjs ~/.pm2/logs/api-out.log --desde 2026-12-01 --prefixo /erp
```

Lê o arquivo linha a linha, aproveita só as linhas JSON com `tipo: "chamada"` e imprime duas tabelas:

1. **Por rota:** total, quantos `5xx`, p50 e p95 de `duracaoMs`.
2. **Por rota e versão do ERP:** total por `erpVersao` (`null` aparece como "sem versão").

Opções: `--desde AAAA-MM-DD`, `--ate AAAA-MM-DD`, `--prefixo /caminho`. O p95 é calculado ordenando as durações (nada de biblioteca).

O `README.md` explica onde fica o log do PM2 na VPS, como gerar o relatório da semana antes de uma virada (backup SPEC-07) e como ver memória e CPU (`pm2 monit`) para o risco R8.

## 7. Decisões desta spec

1. Log em linha JSON no stdout, sem tabela nova (acordo D-24): não aumenta escrita no banco compartilhado.
2. A rota é registrada pelo **padrão**, não pela URL: nada de id de cliente ou de licença no log.

## 8. Ajustes em outras specs

Nenhum.

## 9. Critérios de aceite

- [x] Toda resposta do legado gera uma linha `{"tipo":"chamada",...}` com método, rota-padrão, status, duração e versão
- [x] Nenhuma linha contém corpo, query string, `authorization` ou `cookie`
- [x] Nenhuma resposta do legado mudou (os testes existentes do legado passam: `npm test --workspace=apps/server`)
- [x] `npx tsc --noEmit -p apps/server/tsconfig.json` passa
- [x] O relatório, rodado num arquivo de exemplo do teste, imprime total, 5xx, p50 e p95 por rota e o total por versão

## 10. Casos de teste

### 10.1. `apps/server/test/plataforma/registro-de-chamadas.test.ts`

1. Requisição a `GET /backups/abc/eventos` (rota de teste com o mesmo padrão) → `rota: "/backups/:licencaId/eventos"`, sem `abc`.
2. Com `X-ERP-Versao: 2.14.0` → `erpVersao: "2.14.0"`; sem → `null`.
3. Com `Authorization: Bearer segredo` e `?chave=XYZ` → nem `segredo` nem `XYZ` aparecem na linha.
4. Rota inexistente → linha com status 404 e rota `/<primeiro-pedaço>/*`.

### 10.2. `infra/relatorios` (teste rápido com `node --test`, arquivo de log de exemplo no próprio teste)

1. Cinco linhas da mesma rota com durações 10, 20, 30, 40, 1000 → p95 = 1000, p50 = 30.
2. Linhas que não são JSON ou sem `tipo: "chamada"` são ignoradas.
3. `--prefixo /erp` mostra só rotas que começam com `/erp`.
