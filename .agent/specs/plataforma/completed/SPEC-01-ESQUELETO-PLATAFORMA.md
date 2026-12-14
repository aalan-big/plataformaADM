# Plataforma 01 — Esqueleto do `apps/api`, configuração e logs

| Campo        | Valor |
|--------------|-------|
| Status       | Concluída (2026-12-01) |
| Lugar        | Sistema novo (`apps/api`) |
| Fase         | 0 · Fundação — bloco 1 |
| Dependências | — |
| Bloqueia     | PLAT-02 a PLAT-07 e toda a série do backup |
| Referência   | [acordo](../../../docs/plataforma/ACORDO.md) D-02, D-03, D-04, D-05, D-20; [ADR-003](../../../docs/_arquitetura/adr/ADR-003-STACK.md); achados S3 e S7 |

> **Revisão 1 (2026-12-01) — dependências e lockfile (implementação):**
> - `@types/express` 5.0.6 (dev) acrescentado, **aprovado pelo usuário**: sem ele o `strict` não aceita `Request`/`Response`.
> - `supertest` e `@types/supertest` **removidos**: os testes sobem o app numa porta aleatória e usam o `fetch` do Node 22. O `supertest` puxava o `qs` 6.17.1, que mudaria a versão usada pelo Express do legado.
> - `@swc/core` fixado em **1.15.33** (a versão que o legado já usa), em vez de 1.16.21, pelo mesmo motivo.
> - O npm 10.9.9 do ambiente quebra ao resolver o Vitest; a instalação foi feita com o npm 11.21.2 (aprendizado em `docs/_shared/learn/2026-12-01-npm-10-quebra-com-vitest.md`). O lockfile ganhou os binários do `@swc/core` para Linux, que faltavam.
> - No lockfile, só duas versões de pacotes existentes mudaram, ambas de *source map* (`@jridgewell/sourcemap-codec` 1.5.5 → 1.6.0, `source-map-js` 1.2.1 → 1.3.0), pedidas pelo Vitest e pelo Vite. Nenhuma resposta do legado depende delas.
> - Fora da lista: `CONFIGURACAO` foi exportado de `configuracao.ts` (em vez de `config.module.ts`), para os testes e o `LogsModule` importarem sem puxar o módulo Nest.

## 1. Objetivo

Criar o app `apps/api` vazio mas completo para crescer: compila com `strict: true`, sobe na porta 3002, lê a configuração **num lugar só** (validada no boot) e escreve logs em JSON com uma linha por requisição. Também deixa o Vitest pronto para os testes de unidade e de integração.

## 2. Escopo

**Dentro do escopo**

- `package.json` com versões fixas, `tsconfig`, scripts de build, start, testes e tipos.
- `main.ts` e `app.module.ts`.
- `plataforma/config/`: schema Zod das variáveis e o objeto tipado `Configuracao`.
- `plataforma/logs/`: logger pino e o middleware que registra cada requisição.
- `vitest.config.ts` com os projetos `unidade` e `integracao` (o banco descartável da integração vem na PLAT-02).
- Scripts na raiz (`dev:api`, `test:api`) e a porta no `CLAUDE.md`.

**Fora do escopo**

- Banco e erros (PLAT-02), HTTP (PLAT-03), segurança e `/v2/saude` (PLAT-04), agendador (PLAT-05), CI (PLAT-06).

## 3. Arquivos afetados

| Arquivo | Ação | O quê |
|---------|------|-------|
| `apps/api/package.json` | criar | Dependências e scripts (§6.1) |
| `apps/api/tsconfig.json` | criar | `strict`, `module: nodenext`, decorators |
| `apps/api/tsconfig.build.json` | criar | Compila só `src/`, sem testes |
| `apps/api/vitest.config.ts` | criar | Projetos `unidade` e `integracao`, `unplugin-swc` |
| `apps/api/.env.example` | criar | Todas as variáveis de D-04, com comentário |
| `apps/api/src/main.ts` | criar | Boot |
| `apps/api/src/app.module.ts` | criar | Junta `ConfigModule` e `LogsModule` |
| `apps/api/src/plataforma/config/configuracao.ts` | criar | Schema Zod e `lerConfiguracao()` |
| `apps/api/src/plataforma/config/config.module.ts` | criar | Módulo Nest global que entrega `Configuracao` |
| `apps/api/src/plataforma/logs/logger.ts` | criar | Instância pino e adaptador para o `LoggerService` do Nest |
| `apps/api/src/plataforma/logs/registro-de-requisicao.middleware.ts` | criar | Uma linha por requisição |
| `apps/api/src/plataforma/logs/logs.module.ts` | criar | Registra o middleware |
| `apps/api/src/plataforma/config/testes/configuracao.test.ts` | criar | Casos §10.1 |
| `apps/api/src/plataforma/logs/testes/registro-de-requisicao.test.ts` | criar | Casos §10.2 |
| `package.json` (raiz) | alterar | Scripts `dev:api` e `test:api` |
| `CLAUDE.md` | alterar | Tabela de pastas (`apps/api` existe, porta 3002) e comandos |
| `.gitignore` | conferir | `dist/` e `.env` já estão ignorados; nada a mudar |

## 4. Contrato da API

Nenhuma rota nesta spec.

## 5. Dados e eventos

Nenhum.

## 6. Especificação técnica

### 6.1. Dependências (versões fixas, publicadas há mais de duas semanas em 2026-12-01)

| Pacote | Versão | Para quê |
|--------|--------|----------|
| `@nestjs/common`, `@nestjs/core`, `@nestjs/platform-express` | 11.1.19 | Framework (mesma versão do legado) |
| `reflect-metadata` | 0.2.2 | Metadados dos decorators |
| `rxjs` | 7.8.2 | Exigido pelo Nest |
| `zod` | 4.4.3 | Schemas |
| `pino` | 10.4.0 | Logs JSON |
| `typescript` (dev) | 5.9.3 | Compilador |
| `@types/node` (dev) | 22.20.7 | Tipos do Node 22 |
| `vitest` (dev) | 5.1.0 | Testes |
| `unplugin-swc` (dev) | 2.0.0 | Metadados de decorators no Vitest |
| `@swc/core` (dev) | 1.16.21 | Compilador usado pelo `unplugin-swc` |
| `@nestjs/testing` (dev) | 11.1.19 | Sobe módulos Nest nos testes |
| `supertest` (dev) | 7.3.1 | Chama rotas nos testes |
| `@types/supertest` (dev) | 7.2.1 | Tipos |

Scripts do `package.json`:

```json
{
  "build": "tsc -p tsconfig.build.json",
  "start": "node --enable-source-maps --env-file-if-exists=.env dist/main.js",
  "dev": "npm run build && npm run start",
  "typecheck": "tsc -p tsconfig.json --noEmit",
  "test": "vitest run",
  "test:unidade": "vitest run --project unidade",
  "test:integracao": "vitest run --project integracao"
}
```

> O `--env-file-if-exists` do Node **não** sobrescreve variável que já existe no ambiente: o ambiente vence o arquivo (D-04), o contrário do legado.

### 6.2. `tsconfig.json`

```jsonc
{
  "compilerOptions": {
    "target": "ES2022",              // Node 22 entende tudo do ES2022
    "module": "nodenext",            // CommonJS hoje, e ainda consegue importar pacote só-ESM (pg-boss)
    "moduleResolution": "nodenext",
    "strict": true,                  // obrigatório desde o primeiro arquivo (ADR-003)
    "noUncheckedIndexedAccess": true,// lista[0] pode ser undefined: o compilador obriga a tratar
    "experimentalDecorators": true,  // os @Controller, @Injectable... do Nest
    "emitDecoratorMetadata": true,   // o Nest descobre o que injetar pelos tipos do construtor
    "esModuleInterop": true,
    "skipLibCheck": true,
    "outDir": "dist",
    "rootDir": "src",
    "sourceMap": true
  },
  "include": ["src"]
}
```

`tsconfig.build.json` estende este e exclui `src/**/testes/**`.

### 6.3. Configuração (`plataforma/config/configuracao.ts`)

```ts
// Único arquivo do sistema novo que lê process.env (regra backend-architecture §6).
import { z } from 'zod'

// Lista vazia vira [] em vez de [''], para "CORS_ORIGINS=" não liberar origem vazia.
const listaSeparadaPorVirgula = z.string().default('')
  .transform(texto => texto.split(',').map(item => item.trim()).filter(Boolean))

// "true"/"false" de variável de ambiente viram booleano de verdade.
const booleano = z.enum(['true', 'false']).default('false').transform(valor => valor === 'true')

export const esquemaDaConfiguracao = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(3002),        // D-03
  DATABASE_URL: z.string().min(1, 'DATABASE_URL é obrigatória'),
  JWT_SECRET: z.string().min(16, 'JWT_SECRET é obrigatória e precisa de 16 caracteres ou mais'),
  // Chave pública RSA em base64 (mesmo formato do legado). Só verifica tokens; a privada nunca entra aqui.
  LICENCA_PUBLIC_KEY: z.string().min(1, 'LICENCA_PUBLIC_KEY é obrigatória'),
  CORS_ORIGINS: listaSeparadaPorVirgula,
  LOG_NIVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug']).default('info'),
  ERP_VERSAO_MINIMA: z.string().regex(/^\d+\.\d+\.\d+$/, 'use o formato 2.14.0').optional(),
  BACKUP_S3_BUCKET: z.string().optional(),
  BACKUP_S3_ACCESS_KEY_ID: z.string().optional(),
  BACKUP_S3_SECRET_ACCESS_KEY: z.string().optional(),
  BACKUP_S3_ENDPOINT: z.string().optional(),
  BACKUP_S3_REGION: z.string().default('auto'),
  BACKUP_S3_PATH_STYLE: z.enum(['true', 'false']).optional(),
  BACKUP_TAREFAS_ATIVAS: booleano,                                // backup D-18: desligadas por padrão
  BACKUP_LIMITE_DIARIO: z.coerce.number().int().positive().default(4),
})

// O tipo que o resto do código usa. Ninguém mais lê process.env.
export type Configuracao = z.infer<typeof esquemaDaConfiguracao> & {
  // A chave já decodificada de base64 para texto PEM, pronta para o jsonwebtoken.
  licencaChavePublicaPem: string
}

export function lerConfiguracao(ambiente: NodeJS.ProcessEnv = process.env): Configuracao {
  const resultado = esquemaDaConfiguracao.safeParse(ambiente)
  if (!resultado.success) {
    // Diz QUAIS variáveis faltam, mas nunca o VALOR delas (segredo não vai para log: achado S3).
    const nomes = resultado.error.issues.map(i => `${i.path.join('.')}: ${i.message}`)
    throw new Error(`Configuração inválida — a API não sobe:\n- ${nomes.join('\n- ')}`)
  }
  const dados = resultado.data
  return { ...dados, licencaChavePublicaPem: Buffer.from(dados.LICENCA_PUBLIC_KEY, 'base64').toString('utf8') }
}
```

- `BACKUP_LIMITE_DIARIO` aceita só inteiro positivo; o legado trata valor inválido como "usa o padrão". Aqui valor inválido **derruba o boot** (falhar cedo é mais seguro que ignorar em silêncio). O padrão continua 4.
- `config.module.ts` é `@Global()` e registra `{ provide: CONFIGURACAO, useFactory: () => lerConfiguracao() }`, com `CONFIGURACAO` exportado como *token* (um símbolo que identifica o que injetar).

### 6.4. Logs (`plataforma/logs/`)

- `logger.ts` cria **uma** instância pino com `level: configuracao.LOG_NIVEL`, `base: { servico: 'api-nova' }` e `redact` para `req.headers.authorization` e `req.headers.cookie`. Exporta também `LoggerDoNest`, que implementa `LoggerService` do Nest repassando para o pino (assim os logs internos do Nest também saem em JSON).
- `registro-de-requisicao.middleware.ts`:

```ts
// Um middleware roda antes da rota, para toda requisição. Este mede o tempo e,
// quando a resposta termina, escreve UMA linha de log com o resumo.
@Injectable()
export class RegistroDeRequisicaoMiddleware implements NestMiddleware {
  constructor(@Inject(LOGGER) private readonly logger: Logger) {}

  use(req: Request, res: Response, proximo: () => void) {
    const inicio = process.hrtime.bigint()                       // relógio de alta precisão
    // Reaproveita o id que o nginx mandar; senão cria um. Ele volta no cabeçalho da resposta
    // para o suporte achar a linha do log a partir de uma reclamação.
    const requisicaoId = req.header('x-request-id') ?? randomUUID()
    res.setHeader('x-request-id', requisicaoId)
    req.requisicaoId = requisicaoId

    res.on('finish', () => {                                     // 'finish' = resposta enviada
      const duracaoMs = Number(process.hrtime.bigint() - inicio) / 1e6
      this.logger.info({
        tipo: 'chamada',
        requisicaoId,
        metodo: req.method,
        rota: req.route?.path ?? req.path,                      // o padrão (/v2/backups/:licencaId), não a URL com ids
        status: res.statusCode,
        duracaoMs: Math.round(duracaoMs),
        licencaId: req.erp?.licencaId ?? null,                  // preenchido pelo guard do ERP (PLAT-04)
        erpVersao: req.header('x-erp-versao') ?? null,
      })
    })
    proximo()
  }
}
```

- O tipo do `Request` do Express ganha `requisicaoId` e `erp` num arquivo `plataforma/http/tipos-da-requisicao.d.ts` (declaração de módulo), criado aqui e usado pela PLAT-04.
- **Nunca** registrar corpo de requisição ou de resposta (D-05).

### 6.5. `main.ts`

```ts
import 'reflect-metadata'                         // precisa vir antes de qualquer decorator
import { NestFactory } from '@nestjs/core'
import { AppModule } from './app.module'
import { lerConfiguracao } from './plataforma/config/configuracao'
import { criarLogger, LoggerDoNest } from './plataforma/logs/logger'

async function iniciar() {
  const configuracao = lerConfiguracao()          // falha aqui, antes de abrir a porta, se faltar algo
  const logger = criarLogger(configuracao)
  const app = await NestFactory.create(AppModule, { logger: new LoggerDoNest(logger) })
  app.enableShutdownHooks()                       // fecha banco e agendador quando o PM2 pede para parar
  await app.listen(configuracao.PORT)
  logger.info({ porta: configuracao.PORT }, 'api-nova no ar')
}

iniciar().catch(erro => {
  // Sem o logger (a configuração pode ser o problema): escreve direto e sai com erro.
  console.error(erro instanceof Error ? erro.message : erro)
  process.exit(1)
})
```

Helmet, CORS, `trust proxy`, pipes e filtros entram nas PLAT-03 e PLAT-04.

### 6.6. Vitest (`vitest.config.ts`)

```ts
import { defineConfig } from 'vitest/config'
import swc from 'unplugin-swc'

export default defineConfig({
  // O swc gera os metadados de tipo dos decorators (o esbuild padrão do Vitest não gera),
  // sem eles a injeção de dependência do Nest não funciona nos testes.
  plugins: [swc.vite({ module: { type: 'es6' } })],
  test: {
    projects: [
      { extends: true, test: { name: 'unidade', include: ['src/**/testes/**/*.test.ts'], exclude: ['src/**/testes/**/*.integracao.test.ts'] } },
      { extends: true, test: { name: 'integracao', include: ['src/**/testes/**/*.integracao.test.ts', 'testes/**/*.test.ts'] } },
    ],
  },
})
```

Convenção de nomes: `<assunto>.test.ts` roda sem banco; `<assunto>.integracao.test.ts` precisa de PostgreSQL (PLAT-02).

## 7. Decisões desta spec

1. Arquivos de teste de integração terminam em `.integracao.test.ts`: o nome diz se precisa de banco, sem abrir o arquivo.
2. `BACKUP_LIMITE_DIARIO` inválido derruba o boot (§6.3). É diferente do legado, mas só afeta a configuração, não a resposta ao ERP.
3. O id da requisição volta no cabeçalho `x-request-id` da resposta.

## 8. Ajustes em outras specs

Nenhum.

## 9. Critérios de aceite

- [x] `npm run build --workspace=apps/api` gera `apps/api/dist/main.js` sem erro, com `strict: true`
- [x] `npm run typecheck --workspace=apps/api` passa
- [x] Sem `DATABASE_URL`, `JWT_SECRET` ou `LICENCA_PUBLIC_KEY`, `node dist/main.js` sai com código 1 e lista o **nome** da variável, sem imprimir nenhum valor
- [x] Com a configuração completa, a API sobe na porta 3002 (ou `PORT`) e escreve `api-nova no ar` em JSON
- [x] Cada requisição gera exatamente uma linha `tipo: "chamada"` com `rota` no formato de padrão e sem `authorization`
- [x] Todas as versões do `package.json` são fixas (sem `^`, `~` ou `*`)
- [x] `npm run test:unidade --workspace=apps/api` passa com os casos da §10
- [x] `CLAUDE.md` mostra `apps/api` na porta 3002 e os comandos `dev:api` e `test:api`

## 10. Casos de teste

### 10.1. `plataforma/config/testes/configuracao.test.ts`

1. Ambiente completo → devolve o objeto com `PORT` 3002 e `BACKUP_TAREFAS_ATIVAS` `false` por padrão.
2. Sem `DATABASE_URL` → lança erro cuja mensagem cita `DATABASE_URL`.
3. Sem `JWT_SECRET` e sem `LICENCA_PUBLIC_KEY` → a mensagem cita as duas.
4. A mensagem de erro **não** contém o valor de nenhuma variável (passar `JWT_SECRET` curto demais com valor conhecido e conferir que o valor não aparece).
5. `CORS_ORIGINS="https://a.example.com, https://b.example.com"` → lista com dois itens sem espaços; `CORS_ORIGINS=""` → lista vazia.
6. `ERP_VERSAO_MINIMA="2.14"` → erro de formato; `"2.14.0"` → aceito.
7. `BACKUP_LIMITE_DIARIO="abc"` → erro; ausente → 4.
8. `LICENCA_PUBLIC_KEY` em base64 → `licencaChavePublicaPem` começa com `-----BEGIN PUBLIC KEY-----`.

### 10.2. `plataforma/logs/testes/registro-de-requisicao.test.ts`

1. Requisição a uma rota de teste → uma linha com `metodo`, `rota` (padrão com `:id`), `status`, `duracaoMs` numérico.
2. Com `X-Request-Id: abc` → a linha e o cabeçalho da resposta usam `abc`; sem ele → um UUID novo nos dois.
3. Com `Authorization: Bearer xyz` e `Cookie: token=xyz` → `xyz` não aparece em nenhuma linha.
4. Com `X-ERP-Versao: 2.14.0` → `erpVersao: "2.14.0"`; sem → `null`.
