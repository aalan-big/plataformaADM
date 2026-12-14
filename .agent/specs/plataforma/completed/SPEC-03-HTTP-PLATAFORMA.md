# Plataforma 03 — HTTP: validação, envelope, erros, formato legado e OpenAPI

| Campo        | Valor |
|--------------|-------|
| Status       | Concluída (2026-12-01) |
| Lugar        | Sistema novo (`apps/api`) |
| Fase         | 0 · Fundação — bloco 1 |
| Dependências | PLAT-02 |
| Bloqueia     | PLAT-04; backup SPEC-03 e SPEC-05 |
| Referência   | [acordo](../../../docs/plataforma/ACORDO.md) D-08, D-09, D-10, D-11, D-12; regra `api-contract` §4, §5 e §7; fatos F4, F11, F12 |

> **Revisão 2 (2026-12-09) — PLAT-12:** com o Zod 4.6, o tradutor usa `z.locales.ptBR()` (o `pt` virou português de Portugal). Os exemplos desta spec com "Muito pequeno: esperado que number fosse >=1024" passam a ser "Pequeno demais: esperava que o número fosse >= 1024".
>
> **Revisão 1 (2026-12-01) — implementação:**
> - A resposta documentada no OpenAPI usa o decorator `@RespostaV2(schema, 'Nome', status)` de `plataforma/http/openapi.ts`, que já embrulha o schema em `{ data }`, em vez de `@ZodResponse` + helper. O `@ZodResponse` validaria a saída sem o envelope e exigiria um interceptor a mais.
> - O tipo `REQUISICAO_INVALIDA` (400) entrou na tabela, junto com os outros 8.
> - Rota inexistente fora do `/v2` responde como o Nest do legado (`{ statusCode: 404, path, message: "Cannot GET /x" }`); caso de teste 11 acrescentado.
> - Pendências fechadas e levadas para as seções certas das regras `api-contract` (§5, §6, §7.3) e `backend-architecture` (§1, §5, §6, §8), como pede a §8 desta spec.

## 1. Objetivo

Fazer toda rota do `/v2` responder no mesmo formato sem o controller pensar nisso: sucesso em `{ data }`, erro em `{ erro: { codigo, mensagem, detalhes } }`, entrada inválida em `422` com a lista de campos em PT-BR. Dar ao `legado-erp` o `@FormatoLegado()`, que faz a mesma rota responder no formato antigo. E gerar o OpenAPI das rotas `/v2`.

## 2. Escopo

**Dentro:** pipe Zod global; interceptor do envelope; filtro de erro global (formato `/v2` e formato legado); tabela tipo → status; tradução das mensagens do Zod; `@FormatoLegado()`; 404 de rota; geração e checagem do `openapi.json`.

**Fora:** decorators de segurança (PLAT-04); `packages/contratos` (D-12).

## 3. Arquivos afetados

| Arquivo | Ação | O quê |
|---------|------|-------|
| `apps/api/package.json` | alterar | `nestjs-zod` 5.6.0, `@nestjs/swagger` 11.4.8; scripts `openapi` e `openapi:conferir` |
| `apps/api/src/plataforma/http/status-por-tipo.ts` | criar | Tabela `TipoDeErro → status` |
| `apps/api/src/plataforma/http/traduzir-erros-do-zod.ts` | criar | Issues do Zod → `[{ campo, mensagem }]` em PT-BR |
| `apps/api/src/plataforma/http/formato-legado.decorator.ts` | criar | `@FormatoLegado()` |
| `apps/api/src/plataforma/http/envelope.interceptor.ts` | criar | `{ data }` |
| `apps/api/src/plataforma/http/filtro-de-erros.ts` | criar | Os dois formatos de erro |
| `apps/api/src/plataforma/http/http.module.ts` | criar | Registra pipe, interceptor e filtro globais |
| `apps/api/src/plataforma/http/openapi.ts` | criar | Monta o documento a partir do app |
| `apps/api/src/gerar-openapi.ts` | criar | Script que grava `openapi.json` |
| `apps/api/openapi.json` | criar | Gerado (commitado) |
| `apps/api/src/app.module.ts` | alterar | Importa `HttpModule` |
| `apps/api/src/plataforma/http/testes/*.test.ts` | criar | §10 |
| `.agent/rules/api-contract.md` | alterar | Nota de revisão no §7.3 (D-12) e §11 sem as pendências fechadas |

## 4. Contrato da API

### 4.1. Formato `/v2`

```json
{ "data": { "...": "..." } }
```
```json
{ "erro": { "codigo": "ENTRADA_INVALIDA", "mensagem": "Alguns campos estão inválidos.", "detalhes": [ { "campo": "tamanhoBytes", "mensagem": "Muito pequeno: esperado que number fosse >=1024" } ] } }
```

| Situação | Status | `codigo` | `mensagem` |
|----------|--------|----------|------------|
| `ErroDeNegocio` | pela tabela de D-08 | o do erro | a do erro |
| Falha do schema Zod | 422 | `ENTRADA_INVALIDA` | "Alguns campos estão inválidos." |
| Rota inexistente | 404 | `ROTA_NAO_ENCONTRADA` | "Rota não encontrada." |
| `HttpException` do Nest com status ≠ 500 (ex.: corpo JSON malformado) | o dela | `REQUISICAO_INVALIDA` (400) ou `ERRO_HTTP_<status>` | a dela, ou "Requisição inválida." |
| Qualquer outro erro | 500 | `ERRO_INTERNO` | "Erro interno. Tente de novo em instantes." |

`detalhes` é `null` em todos, menos no `422`.

### 4.2. Formato legado (`@FormatoLegado()`)

Sucesso: o objeto devolvido pelo controller, **sem** envelope. Erro (igual ao filtro do legado, F4):

```json
{ "statusCode": 409, "path": "/erp/backup/url-upload", "message": "O ciclo corrente é ...", "codigo": "BACKUP_CICLO_DIVERGENTE" }
```

- `path` é `req.url` (com query string), como no legado.
- `codigo` e `detalhes` só aparecem quando existem.
- O `legado-erp` decide o **status** de cada código por conta própria quando ele difere da tabela (ex.: validação `400`), lançando `ErroNoFormatoLegado(status, corpo)` (§6.5).

## 5. Dados e eventos

Nenhum.

## 6. Especificação técnica

### 6.1. Tabela de status (`status-por-tipo.ts`)

```ts
// Uma linha por TipoDeErro. Se um tipo novo entrar em erro-de-negocio.ts, o compilador
// obriga a acrescentá-lo aqui (o "Record" exige todas as chaves).
export const statusPorTipo: Record<TipoDeErro, number> = {
  REQUISICAO_INVALIDA: 400,
  NAO_AUTENTICADO: 401,
  PROIBIDO: 403,
  NAO_ENCONTRADO: 404,
  CONFLITO: 409,
  ENTRADA_INVALIDA: 422,
  ERP_DESATUALIZADO: 426,
  LIMITE_EXCEDIDO: 429,
  INDISPONIVEL: 503,
}
```

### 6.2. Tradução do Zod (`traduzir-erros-do-zod.ts`)

```ts
import { z } from 'zod'

const portugues = z.locales.pt()   // tradutor que vem dentro do Zod
const ingles = z.locales.en()      // usado só para saber se a mensagem é a padrão

// Recebe os "issues" (problemas) que o Zod encontrou e devolve [{ campo, mensagem }].
export function traduzirErrosDoZod(issues: z.core.$ZodIssue[]) {
  return issues.map(issue => {
    const padraoEmIngles = mensagemDe(ingles.localeError(issue))
    // Se a mensagem é a padrão do Zod, traduz. Se alguém escreveu uma mensagem no schema
    // (ex.: 'Arquivo pequeno demais para ser um backup válido.'), ela fica como está.
    const mensagem = issue.message === padraoEmIngles ? mensagemDe(portugues.localeError(issue)) : issue.message
    return { campo: issue.path.join('.') || '(corpo)', mensagem }
  })
}

// localeError pode devolver texto ou { message }; esta função aceita os dois.
function mensagemDe(resultado: string | { message: string } | undefined): string {
  return typeof resultado === 'string' ? resultado : resultado?.message ?? 'Valor inválido'
}
```

**Não** chamar `z.config(...)` em lugar nenhum (D-09): mudaria também as mensagens das rotas antigas.

### 6.3. Envelope (`envelope.interceptor.ts`)

```ts
// Interceptor = código que roda em volta da rota. Este pega o que o controller devolveu
// e embrulha em { data }, a não ser que a rota esteja marcada com @FormatoLegado().
@Injectable()
export class EnvelopeInterceptor implements NestInterceptor {
  constructor(private readonly reflector: Reflector) {}

  intercept(contexto: ExecutionContext, proximo: CallHandler) {
    if (ehFormatoLegado(this.reflector, contexto)) return proximo.handle()
    return proximo.handle().pipe(map(dados => ({ data: dados ?? null })))
  }
}
```

- `ehFormatoLegado` lê o metadado de `@FormatoLegado()` no método **ou** na classe.
- Resposta `204` (sem corpo) não é embrulhada.

### 6.4. Filtro de erros (`filtro-de-erros.ts`)

```ts
@Catch()  // sem argumento = pega QUALQUER erro que escapar de uma rota
export class FiltroDeErros implements ExceptionFilter {
  constructor(private readonly reflector: Reflector, @Inject(LOGGER) private readonly logger: Logger) {}

  catch(erro: unknown, host: ArgumentsHost) {
    const req = host.switchToHttp().getRequest<Request>()
    const res = host.switchToHttp().getResponse<Response>()
    const resposta = this.traduzir(erro)          // { status, codigo, mensagem, detalhes }

    if (resposta.status === 500)                  // só o 500 vai inteiro para o log (com a pilha)
      this.logger.error({ err: erro, requisicaoId: req.requisicaoId }, 'erro não previsto')

    if (erro instanceof ErroNoFormatoLegado) return res.status(erro.status).json(erro.corpo)

    if (this.legado(host)) {
      // Mesmo formato do filtro do legado (F4): codigo e detalhes só quando existem.
      return res.status(resposta.status).json({
        statusCode: resposta.status,
        path: req.url,
        message: resposta.mensagem,
        ...(resposta.codigo ? { codigo: resposta.codigo } : {}),
        ...(resposta.detalhes != null ? { detalhes: resposta.detalhes } : {}),
      })
    }
    return res.status(resposta.status).json({
      erro: { codigo: resposta.codigo, mensagem: resposta.mensagem, detalhes: resposta.detalhes ?? null },
    })
  }
}
```

`traduzir(erro)`:

| Erro | Resultado |
|------|-----------|
| `ErroDeNegocio` | `statusPorTipo[tipo]`, `codigo`, `mensagem`, `detalhes` |
| `ZodValidationException` (nestjs-zod) | 422, `ENTRADA_INVALIDA`, "Alguns campos estão inválidos.", `traduzirErrosDoZod(issues)` |
| `NotFoundException` sem rota (o 404 automático do Nest) | 404, `ROTA_NAO_ENCONTRADA` |
| Outra `HttpException` | o status dela; `codigo` do corpo, se houver; mensagem do corpo (`message`, `erro` ou `mensagem`) |
| Qualquer outro | 500, `ERRO_INTERNO` |

No formato legado, o 404 de rota inexistente responde como o Nest do legado: `{ statusCode: 404, path, message: "Cannot GET /x" }`.

### 6.5. `@FormatoLegado()` e `ErroNoFormatoLegado`

```ts
// Marca uma rota (ou um controller inteiro) para responder como o legado respondia.
export const FORMATO_LEGADO = 'formatoLegado'
export const FormatoLegado = () => SetMetadata(FORMATO_LEGADO, true)

// Para o raro caso em que o legado-erp precisa de um status ou corpo que a tabela não dá
// (ex.: validação 400 BACKUP_DADOS_INVALIDOS com os issues em inglês do legado).
export class ErroNoFormatoLegado extends Error {
  constructor(readonly status: number, readonly corpo: Record<string, unknown>) {
    super(String(corpo.message ?? 'erro'))
  }
}
```

### 6.6. Pipe de validação

`http.module.ts` registra `{ provide: APP_PIPE, useClass: ZodValidationPipe }`. Os controllers declaram a entrada com `createZodDto(schema)`. Nas rotas `@FormatoLegado()` o corpo é recebido como `unknown` e validado pelo próprio adaptador (com os schemas do legado), para o erro sair igual ao legado.

### 6.7. OpenAPI

```ts
// gerar-openapi.ts — monta o app sem abrir porta e grava o documento.
async function gerar() {
  const app = await NestFactory.create(AppModule, { logger: false, preview: true })  // preview: não conecta em nada
  const documento = criarDocumentoOpenApi(app)     // plataforma/http/openapi.ts
  writeFileSync('openapi.json', JSON.stringify(documento, null, 2) + '\n')
  await app.close()
}
```

- `criarDocumentoOpenApi` usa `DocumentBuilder` (título "plataformaADM — API v2", versão do `package.json`), `SwaggerModule.createDocument` com `include` só dos módulos de `/v2` e **filtra** os caminhos que não começam com `/v2/`, depois `cleanupOpenApiDoc`.
- Os esquemas de resposta são declarados com `@ZodResponse({ type: XDto })`; a resposta documentada já vem embrulhada em `{ data }` por um helper `respostaV2(XDto)` da plataforma.
- `openapi:conferir` gera num arquivo temporário e compara com o `openapi.json` commitado; diferença → sai com erro (usado no CI, PLAT-06).
- Nenhuma rota de documentação (`/docs`) é publicada no servidor nesta fase.

## 7. Decisões desta spec

1. Validação das rotas antigas fica com o adaptador (com os schemas do legado), não com o pipe global (§6.6).
2. A tradução é por *issue* e mantém mensagens escritas no schema (§6.2).
3. O `openapi.json` é gerado sem conectar em banco (`preview: true`).

## 8. Ajustes em outras specs

- Regra `api-contract` §7.3 — nota: "`packages/contratos` nasce na primeira spec do painel que consumir o `/v2` ([acordo da plataforma](../../../docs/plataforma/ACORDO.md) D-12)". §11: remover "status do `ERP_DESATUALIZADO`" (fechado em D-15) e "prefixo do painel" (fechado: `/v2/<recurso>`, backup D-12).
- Regra `backend-architecture` §8: remover as pendências fechadas pelos D-06, D-07, D-08 e D-13 deste acordo.

## 9. Critérios de aceite

- [x] Rota `/v2` que devolve `{ a: 1 }` responde `{ "data": { "a": 1 } }`
- [x] `ErroDeNegocio` de cada tipo responde o status da tabela e `{ erro: { codigo, mensagem, detalhes } }`
- [x] Corpo fora do schema → `422 ENTRADA_INVALIDA` com `detalhes[].campo` e mensagem em PT-BR; mensagem escrita no schema mantida
- [x] Erro não previsto → `500 ERRO_INTERNO` sem pilha na resposta e com a pilha no log
- [x] Rota com `@FormatoLegado()` responde sem envelope e com erro `{ statusCode, path, message, codigo }`
- [x] Nenhuma chamada a `z.config` no código (`grep`)
- [x] `npm run openapi --workspace=apps/api` gera `openapi.json` só com caminhos `/v2/...`; `openapi:conferir` falha se o arquivo estiver velho
- [x] Notas de revisão aplicadas nas regras `api-contract` e `backend-architecture`

## 10. Casos de teste

### 10.1. `plataforma/http/testes/traduzir-erros-do-zod.test.ts`

1. `z.number().min(1024)` com 5 → "Muito pequeno: esperado que number fosse >=1024", campo com o caminho.
2. `z.enum(['full','fragmento'])` com `'x'` → mensagem em português.
3. `z.number().min(1024, 'Arquivo pequeno demais...')` → mantém a mensagem escrita.
4. Erro na raiz (corpo não é objeto) → `campo: "(corpo)"`.
5. Depois dos testes, `z.string().parse(1)` fora do tradutor continua com mensagem em inglês (nada global mudou).

### 10.2. `plataforma/http/testes/filtro-e-envelope.test.ts` (app Nest de teste com rotas falsas)

1. Sucesso `/v2` → `{ data }`.
2. Rota que devolve `undefined` → `{ data: null }`.
3. Um caso por `TipoDeErro` → status da tabela (9 casos).
4. Corpo inválido → 422 com `detalhes`.
5. JSON malformado no corpo → 400 `REQUISICAO_INVALIDA`.
6. `throw new Error('x')` → 500 `ERRO_INTERNO`, resposta sem "x", log com "x".
7. `GET /v2/nao-existe` → 404 `ROTA_NAO_ENCONTRADA`.
8. `@FormatoLegado()` no método: sucesso sem envelope.
9. `@FormatoLegado()` na classe: `ErroDeNegocio('BACKUP_X', 'm', 'CONFLITO')` → `{ statusCode: 409, path, message: 'm', codigo: 'BACKUP_X' }` sem `detalhes`.
10. `ErroNoFormatoLegado(400, {...})` → status e corpo exatos.

### 10.3. `plataforma/http/testes/openapi.test.ts`

1. App de teste com uma rota `/v2/x` e uma `/erp/y` → documento só com `/v2/x`.
2. O corpo de resposta documentado de `/v2/x` tem a propriedade `data`.
