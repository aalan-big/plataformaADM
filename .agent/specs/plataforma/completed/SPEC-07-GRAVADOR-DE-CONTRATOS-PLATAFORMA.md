# Plataforma 07 — Ferramenta de gravação de contratos do legado

| Campo        | Valor |
|--------------|-------|
| Status       | Concluída (2026-12-01) |
| Lugar        | Sistema novo (`apps/api/testes/contrato/`, fora de `src/`) |
| Fase         | 0 · Fundação — bloco 1 |
| Dependências | PLAT-02 (banco descartável dos testes) |
| Bloqueia     | backup SPEC-01 e SPEC-05 |
| Referência   | [acordo](../../../docs/plataforma/ACORDO.md) D-23; [ADR-004](../../../docs/_arquitetura/adr/ADR-004-CONTRATOS-DO-PORTAO-A-POR-MODULO.md) (Aceita); skill `strangler` §2; risco R1 |

> **Revisão 1 (2026-12-01) — implementação:**
> - O legado é carregado por `importarDoLegado('caminho')` (import em tempo de execução, por caminho calculado), não por `import` estático: com o import estático, o `tsc` strict do `apps/api` entra no legado (`strict: false`) e acusa erros que não são nossos (conferido com o `erp-backup.service.ts`). Os cenários das séries também usam `importarDoLegado`.
> - `chaves-de-teste.ts` põe as chaves e o `JWT_SECRET` de teste no ambiente ao ser importado, e assina os tokens dos cenários (`assinarToken`).
> - O `GuardDoErpDeTeste` aplica a conferência de máquina revogada **só se** o legado já tiver a função da LIC-05 (`hwidEstaRevogado`): serve antes e depois do merge.
> - `contrato:gravar` liga `GRAVAR_CONTRATOS` pelo próprio Node, para funcionar também no Windows.
> - Caso de teste 3 acrescentado em `subir-legado.test.ts`: grava um cenário de exemplo e confere sem diferença (critério de aceite 3).

## 1. Objetivo

Criar a ferramenta que **grava** o que o legado responde e **confere** se outra implementação responde igual. Cada série de módulo escreve os cenários do assunto dela (o backup começa na SPEC-01 dele). Sem esta ferramenta nenhuma rota pode virar.

## 2. Escopo

**Dentro:**

- O formato da gravação (JSON).
- **Coringas** para campos que mudam a cada chamada.
- `compararComGravacao(resposta, gravacao)`: diz exatamente onde difere.
- `subirLegadoEmMemoria(...)`: monta controllers do legado num app Nest de teste, com o filtro de erro do legado, a troca de serviços externos por falsos e um guard do ERP de teste.
- `gravar(cenarios, destino)`: roda os cenários contra o legado e escreve os arquivos JSON.
- O modo "conferir o legado": roda os mesmos cenários contra o legado e compara com as gravações, sem regravar.

**Fora:** os cenários de cada assunto (séries dos módulos); o adaptador `legado-erp` (séries dos módulos).

## 3. Arquivos afetados

| Arquivo | Ação | O quê |
|---------|------|-------|
| `apps/api/testes/contrato/formato.ts` | criar | Tipos da gravação e dos cenários |
| `apps/api/testes/contrato/coringas.ts` | criar | Substituição e comparação de coringas |
| `apps/api/testes/contrato/comparar.ts` | criar | `compararComGravacao` |
| `apps/api/testes/contrato/subir-legado.ts` | criar | `subirLegadoEmMemoria` |
| `apps/api/testes/contrato/gravar.ts` | criar | `gravar` e o modo conferir |
| `apps/api/testes/contrato/chaves-de-teste.ts` | criar | Par RSA e segredo HS256 gerados na hora, para assinar tokens de teste |
| `apps/api/testes/contrato/README.md` | criar | Como escrever cenários, gravar e conferir |
| `apps/api/package.json` | alterar | Script `contrato:gravar` (`vitest run --project integracao testes/contrato/gravacoes`), com `GRAVAR_CONTRATOS=1` |
| `apps/api/testes/contrato/testes/*.test.ts` | criar | §10 |

## 4. Contrato da API

Nenhuma rota.

## 5. Dados e eventos

Usa o banco descartável da PLAT-02 (schema do legado). Os cenários semeiam os próprios dados com valores fictícios (`@example.com`, CNPJ de teste).

## 6. Especificação técnica

### 6.1. Formato da gravação

```jsonc
// Um arquivo por rota e cenário, ex.: post-erp-backup-url-upload.enviar-full.json
{
  "cenario": "envio do primeiro full do ciclo",
  "requisicao": {
    "metodo": "POST",
    "caminho": "/erp/backup/url-upload",
    "cabecalhos": { "authorization": "<token-erp>" },        // o token real não é gravado
    "corpo": { "hwid": "HWID-TESTE-1", "tipo": "full", "ciclo": "<ciclo-corrente>", "tamanhoBytes": 2048, "codigoConteudo": "a1…" }
  },
  "resposta": {
    "status": 201,
    "corpo": {
      "acao": "ENVIAR",
      "uploadId": "<uuid>",                                  // muda a cada execução: coringa
      "url": "<url-assinada>",
      "chave": "clientes/<uuid>/<uuid>/ciclos/<ciclo-corrente>/full.zip",
      "expiraEm": "<data-iso>"
    }
  }
}
```

### 6.2. Coringas (`coringas.ts`)

| Coringa | Casa com |
|---------|----------|
| `<uuid>` | UUID v4 |
| `<data-iso>` | Data ISO 8601 (`2026-12-01T10:00:00.000Z`) |
| `<url-assinada>` | Texto que começa com `http` |
| `<ciclo-corrente>` | Data `AAAA-MM-DD` igual ao ciclo calculado no momento do teste |
| `<numero>` | Qualquer número |
| `<texto>` | Qualquer texto |
| `<token-erp>`, `<token-admin>` | Só em requisição: o teste troca por um token válido assinado na hora |

- O coringa pode aparecer **dentro** de um texto (`clientes/<uuid>/<uuid>/...`): a comparação vira uma expressão regular onde cada coringa é o padrão dele e o resto é literal.
- Ao gravar, os valores que casam com `<uuid>`, `<data-iso>` e `<url-assinada>` são trocados pelos coringas **automaticamente**. Os outros coringas são postos pelo cenário.

### 6.3. Comparação (`comparar.ts`)

```ts
// Compara a resposta recebida com a gravada. Devolve a lista de diferenças (vazia = igual),
// cada uma com o caminho do campo, para o teste dizer EXATAMENTE onde quebrou.
export function compararComGravacao(recebida: RespostaHttp, gravada: RespostaHttp): Diferenca[]
```

Regras:

1. Status precisa ser igual.
2. Corpo: mesmas chaves, nos dois sentidos (campo a mais também é diferença, porque o ERP pode quebrar com ele). A **ordem** das chaves não importa.
3. Listas: mesmo tamanho e mesma ordem.
4. Folhas: igual literal, ou casa com o coringa.
5. `null` só casa com `null` (um campo que era `null` e passou a vir ausente é diferença).

### 6.4. Legado em memória (`subir-legado.ts`)

```ts
// Monta um app Nest de teste só com os controllers que o cenário pede, do código do legado.
export async function subirLegadoEmMemoria(opcoes: {
  controllers: Type<unknown>[]                 // ex.: [ErpBackupController, BackupController]
  providers: Provider[]                        // os services do legado e os falsos (ex.: StorageService falso)
  guardsTrocados?: { guard: Type<CanActivate>; por: CanActivate }[]
}): Promise<INestApplication>
```

- Importa o código de `apps/server/src/...` **só aqui**, em `testes/contrato/` (fora de `src/`, portanto fora das regras de fronteira da PLAT-06, que olham `src/`).
- Aplica o `HttpExceptionFilter` do legado e o `AuthGuard` global do legado (`apps/server/src/core/guards/auth.guard.ts`), para os 401 saírem iguais.
- O `ErpLicencaGuard` do legado depende do `DispositivoService` (e-mail, Stripe). Ele é trocado por um guard de teste que faz a **mesma** verificação RS256 e a mesma conferência de revogação (LIC-05), com a chave pública de `chaves-de-teste.ts`. O guard de teste fica neste arquivo, comentado linha a linha com a referência ao original.
- `JWT_SECRET`, `LICENCA_PUBLIC_KEY` e `LICENCA_PRIVATE_KEY` são definidos com as chaves de teste **antes** de importar qualquer arquivo do legado, porque o legado lê as chaves quando o arquivo é carregado. O `DATABASE_URL` aponta para o banco descartável.
- O legado usa o `@startbig/database` (Prisma Client gerado pelo `postinstall`); o CI já roda `prisma generate` (PLAT-06).

### 6.5. Gravar e conferir (`gravar.ts`)

```ts
// Um cenário: prepara o banco, monta a requisição e diz onde salvar.
export interface CenarioDeContrato {
  arquivo: string                                    // nome do JSON
  descricao: string
  preparar: (banco: BancoDeTeste) => Promise<void>   // semeia os dados fictícios do cenário
  requisicao: RequisicaoGravada                      // com coringas de token onde precisa
}
```

- Com `GRAVAR_CONTRATOS=1`, roda cada cenário contra o legado e **escreve** o JSON.
- Sem a variável, roda contra o legado e **compara** com o JSON existente (é o "validar a gravação contra o legado" da skill `strangler` §2.3). Enquanto o legado existir, esse teste roda no CI.
- Cada cenário roda com o banco limpo das tabelas que ele usa (`DELETE` com `WHERE` pelos ids que ele mesmo criou; nunca `TRUNCATE`).

## 7. Decisões desta spec

1. A ferramenta mora em `apps/api/testes/contrato/` e importa o legado; isso é permitido porque fica fora de `src/` (o código de produção do sistema novo nunca importa o legado).
2. Campo a mais na resposta conta como diferença (§6.3, regra 2).
3. A gravação é feita contra o legado **local**, com dados fictícios, nunca contra produção (skill `strangler` §2.1).

## 8. Ajustes em outras specs

Nenhum.

## 9. Critérios de aceite

- [x] `compararComGravacao` aponta o caminho do campo em cada diferença
- [x] Coringas no meio de texto funcionam
- [x] Um cenário de exemplo, com um controller criado no próprio teste, grava o JSON e depois confere sem diferença
- [x] Nenhum arquivo de `apps/api/src/` importa `apps/server` (conferido pela PLAT-06)
- [x] `README.md` da ferramenta explica, com exemplo comentado, como escrever, gravar e conferir um cenário

## 10. Casos de teste — `testes/contrato/testes/`

### 10.1. `coringas.test.ts`

1. `<uuid>` casa com um UUID e não com `"abc"`.
2. `"clientes/<uuid>/<uuid>/ciclos/<ciclo-corrente>/full.zip"` casa com o texto real equivalente.
3. Gravação troca automaticamente UUID, data ISO e URL por coringas.

### 10.2. `comparar.test.ts`

1. Corpos iguais com chaves em outra ordem → sem diferença.
2. Status diferente → uma diferença `status`.
3. Campo a mais na recebida → diferença com o caminho do campo.
4. Campo faltando → diferença.
5. `null` gravado e campo ausente → diferença.
6. Lista com um item a menos → diferença.

### 10.3. `subir-legado.integracao.test.ts`

1. Um controller de teste com `HttpException({ codigo: 'X', message: 'm' }, 409)` → o corpo sai no formato do filtro do legado (`{ statusCode, path, message, codigo }`).
2. Rota sem token atrás do guard de teste do ERP → 401 "Token de licença não fornecido.", igual ao legado.
