# Plataforma 09 — Aviso de versão mínima no legado

| Campo        | Valor |
|--------------|-------|
| Status       | Concluída (2026-12-01) |
| Lugar        | Legado (`apps/server`) |
| Fase         | 0 · Fundação — bloco 2 (Portão A) |
| Dependências | PLAT-08 (mesmo ponto de entrada no `main.ts`) |
| Bloqueia     | Portão A |
| Referência   | [acordo](../../../docs/plataforma/ACORDO.md) D-15 e D-25; plano §3.1 item 3; regra `api-contract` §6; risco R4 |

> **Revisão 1 (2026-12-01) — implementação:**
> - O aviso de formato inválido de `ERP_VERSAO_MINIMA` sai na primeira chamada que lê a variável (uma vez só), e não no boot: o middleware relê a variável a cada chamada, então avisar no boot não cobriria uma troca do `.env`.
> - O 426 vem **antes** da checagem do token: um ERP desatualizado com token inválido recebe "atualize", não 401.
> - Teste com app Express puro (mesmo motivo da PLAT-08); caso extra "sem ERP_VERSAO_MINIMA, nada muda".

## 1. Objetivo

Dar à API um jeito de dizer ao ERP "atualize para continuar". Sem isso, as rotas antigas nunca poderão ser desligadas (portão B). O aviso fica **desligado** até alguém definir `ERP_VERSAO_MINIMA`, e nunca afeta o ERP antigo que não manda versão.

## 2. Escopo

**Dentro:** middleware nas rotas `/erp/*` e `/licenca/*` do legado; comparação de versões igual à do sistema novo (PLAT-04).

**Fora:** decidir qual é a versão mínima (decisão do usuário, por variável de ambiente); recusar quem não manda o cabeçalho.

## 3. Arquivos afetados

| Arquivo | Ação | O quê |
|---------|------|-------|
| `apps/server/src/core/middleware/versao-minima.ts` | criar | Middleware e funções de versão |
| `apps/server/src/main.ts` | alterar | `app.use(['/erp', '/licenca'], versaoMinima)` depois do registro de chamadas |
| `apps/server/.env.example` | alterar | `ERP_VERSAO_MINIMA=` comentada (vazia = sem mínimo) |
| `apps/server/test/plataforma/versao-minima.test.ts` | criar | §10 |
| `docs/erp-portas-de-entrada.md` | alterar | Seção nova: `X-ERP-Versao` e o `426 ERP_DESATUALIZADO` |

## 4. Contrato da API

Só quando **as três** condições valem: `ERP_VERSAO_MINIMA` definida, cabeçalho `X-ERP-Versao` presente e válido, e versão menor que a mínima:

```http
HTTP/1.1 426 Upgrade Required
```
```json
{ "statusCode": 426, "path": "/erp/backup/status", "message": "Atualize o StartBIG para continuar.", "codigo": "ERP_DESATUALIZADO" }
```

Em qualquer outro caso, a rota responde exatamente como hoje.

## 5. Dados e eventos

Nenhum.

## 6. Especificação técnica

```ts
// Lê "2.14.0" e devolve [2, 14, 0]; qualquer outro formato vira null (= "não sei a versão").
export function lerVersao(texto: string | undefined): [number, number, number] | null {
  const partes = /^(\d+)\.(\d+)\.(\d+)$/.exec(texto?.trim() ?? '')
  return partes ? [Number(partes[1]), Number(partes[2]), Number(partes[3])] : null
}

// Mesma regra do sistema novo (PLAT-04): compara número a número, não como texto.
export function versaoMenor(a: [number, number, number], b: [number, number, number]): boolean {
  for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] < b[i]
  return false
}

export function versaoMinima(req: Request, res: Response, proximo: NextFunction) {
  const minima = lerVersao(process.env.ERP_VERSAO_MINIMA)   // lida a cada chamada: mudar o .env + restart basta
  const doErp = lerVersao(req.header('x-erp-versao'))
  // Sem mínimo configurado, ou ERP que não informa a versão (o antigo): segue normal.
  if (!minima || !doErp || !versaoMenor(doErp, minima)) return proximo()
  // Mesmo formato do filtro de erro do legado (http-exception.filter.ts), para o ERP ler igual.
  res.status(426).json({
    statusCode: 426,
    path: req.originalUrl,
    message: 'Atualize o StartBIG para continuar.',
    codigo: 'ERP_DESATUALIZADO',
  })
}
```

- `ERP_VERSAO_MINIMA` com formato inválido é tratada como ausente e gera **um** aviso no log no boot (`console.warn`), para não bloquear lojas por erro de digitação.
- As funções `lerVersao` e `versaoMenor` são **cópia** das do sistema novo (o legado não importa `apps/api`). Os dois testes cobrem os mesmos casos.

## 7. Decisões desta spec

1. Rotas cobertas: só `/erp/*` e `/licenca/*` (as que o ERP chama). Painel e webhooks não são afetados.
2. Versão mínima inválida = sem mínimo (falha aberta), com aviso no log.

## 8. Ajustes em outras specs

Nenhum.

## 9. Critérios de aceite

- [x] Sem `ERP_VERSAO_MINIMA`, nenhuma resposta muda (testes existentes do legado passam)
- [x] Com `ERP_VERSAO_MINIMA=2.14.0` e `X-ERP-Versao: 2.9.0` numa rota `/erp/*` → 426 no formato do §4
- [x] Sem o cabeçalho → resposta normal
- [x] `/clientes` (painel) com versão baixa → resposta normal
- [x] `docs/erp-portas-de-entrada.md` documenta o cabeçalho e o 426
- [x] `npx tsc --noEmit -p apps/server/tsconfig.json` passa

## 10. Casos de teste — `apps/server/test/plataforma/versao-minima.test.ts`

1. `lerVersao` e `versaoMenor`: os mesmos casos da PLAT-04 §10.1.
2. Mínima `2.14.0`, versão `2.9.0`, rota `/erp/x` → 426 com `codigo: "ERP_DESATUALIZADO"` e `path` igual à URL.
3. Mínima `2.14.0`, versão `2.14.0` → passa; `3.0.0` → passa.
4. Mínima `2.14.0`, sem cabeçalho → passa.
5. Mínima `2.14` (inválida) → passa e escreve o aviso uma vez.
6. Rota `/licenca/conectar` com versão baixa → 426; rota `/backups` → passa.
