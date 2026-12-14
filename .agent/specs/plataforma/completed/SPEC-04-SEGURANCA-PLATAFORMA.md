# Plataforma 04 — Segurança por rota, versão do ERP, limite e saúde

| Campo        | Valor |
|--------------|-------|
| Status       | Concluída (2026-12-01) |
| Lugar        | Sistema novo (`apps/api`) |
| Fase         | 0 · Fundação — bloco 1 |
| Dependências | PLAT-03 |
| Bloqueia     | backup SPEC-03 e SPEC-05 |
| Referência   | [acordo](../../../docs/plataforma/ACORDO.md) D-13 a D-17; regra `api-contract` §6; regra `backend-architecture` §6; achados B1, S3, S6 |

> **Revisão 2 (2026-12-13) — papel do admin (DV-35, ajuste A3 do fiscal, decisão do usuário):** o "Fora" desta spec deixou `@Roles` de fora e o guard de admin só conferia o token HS256: qualquer token válido do painel passava nas rotas `@RotaDoAdmin()`. Agora o guard exige `role === 'ADMIN'` (o `role` do token é o `tipoUsuario` do login do legado; é a mesma regra padrão do `RolesGuard` do legado). Token válido sem esse papel → **403 `SEM_PERMISSAO`** (`PROIBIDO`); token ausente ou inválido segue **401** com as mensagens do legado. Continua **sem** `@Roles` por rota: só existe o papel `ADMIN`. A resposta 403 entrou no OpenAPI pelo próprio `@RotaDoAdmin()`. Rotas afetadas: lista no `CHANGELOG.md` do fiscal (2026-12-13).

> **Revisão 1 (2026-12-01) — implementação:**
> - `@nestjs/throttler` fixado em **6.5.0** (a versão do legado), em vez de 6.7.1, para não mudar o limitador do legado. `jsonwebtoken`, `@types/jsonwebtoken` e `helmet` já estavam na versão do legado.
> - O limite de 100 por minuto é **por rota e por IP** (é assim que o throttler conta, no legado também), e não por IP no total como a §4.2 dizia. Os testes da §10.4 refletem isso.
> - Os 401 saem como `UnauthorizedException` do Nest (mensagens do legado), e não como `ErroDeNegocio`: assim o formato antigo fica sem `codigo`, igual ao legado. O filtro da PLAT-03 dá o código `NAO_AUTENTICADO` (401) e `LIMITE_EXCEDIDO` (429) só no `/v2`.
> - O `SegurancaModule` importa o `DiscoveryModule`, usado pela conferência no boot.
> - Fora da lista: `seguranca/testes/apoio.ts` (chaves de teste e app de teste) e `saude/saude.module.ts`; teste 3 da §10.4 (IP vindo do `X-Forwarded-For` atrás do nginx).

## 1. Objetivo

Toda rota declara, no próprio método, **quem** pode chamá-la. O que não declara é negado, e o boot falha antes de aceitar tráfego. As rotas do ERP no `/v2` exigem `X-ERP-Versao` e respeitam a versão mínima. O sistema novo tem o mesmo limite de requisições do legado, mas enxergando o IP real atrás do nginx. Fecha com a rota `GET /v2/saude`.

## 2. Escopo

**Dentro:** `@RotaDoAdmin()`, `@RotaDoErp()`, `@RotaDoErpLegada()`, `@RotaPublica()`; guard global; verificação no boot; leitura e checagem de `X-ERP-Versao`; throttler; Helmet; CORS; `trust proxy`; `GET /v2/saude`.

**Fora:** revogação de máquina e direitos da licença (cada módulo, até a fase 5); papéis do admin (`@Roles`), que nenhuma rota da fase 1 usa.

## 3. Arquivos afetados

| Arquivo | Ação | O quê |
|---------|------|-------|
| `apps/api/package.json` | alterar | `jsonwebtoken` 9.0.3, `@types/jsonwebtoken` 9.0.10 (dev), `@nestjs/throttler` 6.7.1, `helmet` 8.2.0 |
| `apps/api/src/plataforma/seguranca/decorators.ts` | criar | Os quatro decorators |
| `apps/api/src/plataforma/seguranca/guarda-de-rotas.ts` | criar | Guard global |
| `apps/api/src/plataforma/seguranca/verificar-tokens.ts` | criar | Funções puras de verificação HS256 e RS256 |
| `apps/api/src/plataforma/seguranca/versao-do-erp.ts` | criar | Leitura e comparação de versões |
| `apps/api/src/plataforma/seguranca/conferir-rotas-no-boot.ts` | criar | Falha o boot se faltar declaração |
| `apps/api/src/plataforma/seguranca/seguranca.module.ts` | criar | Registra guard e throttler globais |
| `apps/api/src/plataforma/saude/saude.controller.ts` | criar | `GET /v2/saude` |
| `apps/api/src/main.ts` | alterar | Helmet, CORS, `trust proxy`, conferência no boot |
| `apps/api/src/app.module.ts` | alterar | Importa `SegurancaModule` e `SaudeModule` |
| `apps/api/src/plataforma/seguranca/testes/*.test.ts` | criar | §10 |
| `apps/api/openapi.json` | regenerar | `/v2/saude` |

## 4. Contrato da API

### 4.1. `GET /v2/saude` · `@RotaPublica()`

```json
{ "data": { "status": "ok", "banco": "ok" } }
```

Banco fora do ar → `503` `{ "erro": { "codigo": "BANCO_INDISPONIVEL", "mensagem": "Banco de dados indisponível.", "detalhes": null } }`. A rota faz `SELECT 1` e nada mais.

### 4.2. Códigos de erro da segurança

| Situação | `/v2` | Rotas com `@FormatoLegado()` |
|----------|-------|------------------------------|
| Sem `Authorization: Bearer` (admin) | 401 `NAO_AUTENTICADO` "Token não fornecido." | 401 `{ statusCode, path, message: "Token não fornecido." }` |
| Token do admin inválido ou expirado | 401 `NAO_AUTENTICADO` "Token inválido ou expirado." | 401, `message` igual |
| Sem token (ERP) | 401 `NAO_AUTENTICADO` "Token de licença não fornecido." | 401, `message` igual |
| Token do ERP inválido ou expirado | 401 `NAO_AUTENTICADO` "Token de licença inválido ou expirado." | 401, `message` igual |
| `/v2/erp/*` sem `X-ERP-Versao` | 400 `ERP_VERSAO_AUSENTE` "Envie o cabeçalho X-ERP-Versao." | (não se aplica: rota legada aceita sem) |
| Versão abaixo da mínima | 426 `ERP_DESATUALIZADO` "Atualize o StartBIG para continuar." | 426 `{ statusCode, path, message, codigo: "ERP_DESATUALIZADO" }` |
| Mais de 100 por minuto do mesmo IP | 429 `LIMITE_EXCEDIDO` "Muitas requisições. Aguarde um minuto." | 429 `{ statusCode: 429, path, message: "ThrottlerException: Too Many Requests" }` |
| Rota sem declaração | 403 `ROTA_SEM_SEGURANCA` | 403 |

As mensagens das rotas legadas são as do legado, palavra por palavra (`core/guards/auth.guard.ts` e `erp-licenca.guard.ts`).

## 5. Dados e eventos

Nenhum.

## 6. Especificação técnica

### 6.1. Decorators (`seguranca/decorators.ts`)

```ts
// Cada rota diz quem pode chamá-la usando UM destes. O guard global lê esse "carimbo".
export const QUEM_PODE_CHAMAR = 'quemPodeChamar'
export type QuemPodeChamar = 'admin' | 'erp' | 'erp-legado' | 'publico'

export const RotaDoAdmin = () => SetMetadata(QUEM_PODE_CHAMAR, 'admin')          // painel, token HS256
export const RotaDoErp = () => SetMetadata(QUEM_PODE_CHAMAR, 'erp')              // /v2/erp/*, token RS256 + X-ERP-Versao
export const RotaDoErpLegada = () => SetMetadata(QUEM_PODE_CHAMAR, 'erp-legado') // rotas antigas do ERP, sem exigir versão
export const RotaPublica = () => SetMetadata(QUEM_PODE_CHAMAR, 'publico')        // sem token
```

O decorator vai **no método**. Na classe é aceito só como atalho quando todos os métodos têm a mesma segurança, e o método pode sobrepor.

### 6.2. Guard global (`guarda-de-rotas.ts`)

```ts
@Injectable()
export class GuardaDeRotas implements CanActivate {
  constructor(private readonly reflector: Reflector, @Inject(CONFIGURACAO) private readonly config: Configuracao) {}

  canActivate(contexto: ExecutionContext): boolean {
    // Procura o carimbo primeiro no método, depois na classe.
    const quem = this.reflector.getAllAndOverride<QuemPodeChamar>(QUEM_PODE_CHAMAR, [contexto.getHandler(), contexto.getClass()])
    const req = contexto.switchToHttp().getRequest<Request>()

    switch (quem) {
      case 'publico':
        return true
      case 'admin':
        req.admin = verificarTokenDoAdmin(req, this.config.JWT_SECRET)              // lança 401 se inválido
        return true
      case 'erp':
      case 'erp-legado': {
        req.erp = verificarTokenDoErp(req, this.config.licencaChavePublicaPem)     // { licencaId, hwid }
        conferirVersaoDoErp(req, this.config.ERP_VERSAO_MINIMA, { obrigatoria: quem === 'erp' })
        return true
      }
      default:
        // Sem carimbo: nega. O boot já deveria ter falhado (§6.4); isto é a segunda barreira.
        throw new ErroDeNegocio('ROTA_SEM_SEGURANCA', 'Rota sem segurança declarada.', 'PROIBIDO')
    }
  }
}
```

- `verificarTokenDoErp` usa `jwt.verify(token, chavePem, { algorithms: ['RS256'] })` e devolve `{ licencaId, hwid: string | null }`. O resto do conteúdo do token não é copiado para o pedido.
- `verificarTokenDoAdmin` usa `jwt.verify(token, segredo, { algorithms: ['HS256'] })` e devolve `{ userId, email, role }` como o legado põe em `request.user`.
- Os 401 são `ErroDeNegocio(..., 'NAO_AUTENTICADO')`: o filtro da PLAT-03 cuida dos dois formatos.

### 6.3. Versão do ERP (`versao-do-erp.ts`)

```ts
// "2.14.0" → [2, 14, 0]. Qualquer outra coisa (vazio, "beta", "2.14") é tratada como ausente.
export function lerVersao(texto: string | undefined): [number, number, number] | null {
  const partes = /^(\d+)\.(\d+)\.(\d+)$/.exec(texto?.trim() ?? '')
  return partes ? [Number(partes[1]), Number(partes[2]), Number(partes[3])] : null
}

// Compara parte por parte: 2.9.0 < 2.14.0 (comparar como texto daria o contrário).
export function versaoMenor(a: [number, number, number], b: [number, number, number]): boolean {
  for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i]! < b[i]!
  return false
}
```

`conferirVersaoDoErp(req, minima, { obrigatoria })`:

1. Lê `X-ERP-Versao`. Ausente ou inválida e `obrigatoria` → `ErroDeNegocio('ERP_VERSAO_AUSENTE', 'Envie o cabeçalho X-ERP-Versao.', 'REQUISICAO_INVALIDA')`, que a tabela da PLAT-03 traduz em **400**.
2. Ausente e não obrigatória → segue.
3. Presente, `minima` definida e versão menor → `ERP_DESATUALIZADO`.

### 6.4. Conferência no boot (`conferir-rotas-no-boot.ts`)

Depois de `app.init()` e antes de `app.listen()`, percorre os controllers registrados (`DiscoveryService` + `MetadataScanner`), e para cada método com `@Get/@Post/...` confere o carimbo no método ou na classe. Faltou em algum → lança `Error` com a lista `MÉTODO /rota (Controller.metodo)` e a API não sobe.

### 6.5. Limite, Helmet, CORS e `trust proxy` (`main.ts`)

```ts
// O nginx fica na mesma máquina. "loopback" = só confiar no X-Forwarded-For quando quem
// conecta é o próprio servidor (127.0.0.1). Assim o IP de cada loja chega certo ao limite
// de requisições, e ninguém de fora consegue fingir outro IP (achado S6).
app.getHttpAdapter().getInstance().set('trust proxy', 'loopback')
app.use(helmet())
app.enableCors({
  origin: config.NODE_ENV === 'production' ? (config.CORS_ORIGINS.length ? config.CORS_ORIGINS : false) : true,
  credentials: true,
})
```

`ThrottlerModule.forRoot([{ ttl: 60_000, limit: 100 }])` + `ThrottlerGuard` global (registrado **antes** do `GuardaDeRotas`, como no legado). A `ThrottlerException` vira 429: `LIMITE_EXCEDIDO` no `/v2`; formato legado com a mensagem original do throttler.

## 7. Decisões desta spec

1. `ERP_VERSAO_AUSENTE` usa o tipo `REQUISICAO_INVALIDA` (400), definido na PLAT-02.
2. O pedido guarda só `licencaId` e `hwid` do token do ERP: o resto do token não é fonte de verdade para regra nenhuma.
3. A `/v2/saude` não exige `X-ERP-Versao` nem token e não revela versão, ambiente nem dados.

## 8. Ajustes em outras specs

Nenhum.

## 9. Critérios de aceite

- [x] Controller com um método sem carimbo → a API não sobe e o erro lista `MÉTODO /rota (Controller.metodo)`
- [x] Mensagens das rotas legadas iguais às do legado (§4.2)
- [x] `/v2/erp/*` sem `X-ERP-Versao` → 400 `ERP_VERSAO_AUSENTE`; com versão menor que a mínima → 426
- [x] Rota legada sem o cabeçalho → passa; com versão menor e mínima definida → 426 no formato legado
- [x] 101ª requisição no mesmo minuto do mesmo IP → 429; com `X-Forwarded-For` vindo de fora do loopback, o IP considerado é o da conexão
- [x] `GET /v2/saude` responde `{ data: { status: "ok", banco: "ok" } }` sem token
- [x] Token do admin assinado com outro segredo, ou RS256 → 401; token do ERP HS256 → 401 (algoritmo fixo)
- [x] `openapi.json` regenerado com `/v2/saude`

## 10. Casos de teste

### 10.1. `seguranca/testes/versao-do-erp.test.ts`

1. `lerVersao('2.14.0')` → `[2,14,0]`; `'2.14'`, `''`, `'v2.14.0'`, `undefined` → `null`.
2. `versaoMenor([2,9,0],[2,14,0])` → `true`; iguais → `false`; `[3,0,0]` vs `[2,99,99]` → `false`.

### 10.2. `seguranca/testes/guarda-de-rotas.test.ts` (app de teste com chaves geradas no próprio teste)

1. `@RotaPublica()` sem token → 200.
2. `@RotaDoAdmin()` sem token → 401 "Token não fornecido."; token HS256 certo → 200 e `req.admin` preenchido; segredo errado → 401.
3. `@RotaDoErp()`: sem token → 401; token RS256 válido + `X-ERP-Versao: 2.14.0` → 200 e `req.erp = { licencaId, hwid }`; sem cabeçalho → 400 `ERP_VERSAO_AUSENTE`; mínima `3.0.0` → 426.
4. `@RotaDoErpLegada()` + `@FormatoLegado()`: sem cabeçalho → 200; token inválido → `{ statusCode: 401, path, message: "Token de licença inválido ou expirado." }`.
5. Token do ERP assinado com HS256 usando a chave pública como segredo → 401 (ataque de troca de algoritmo).
6. Token expirado → 401.
7. Carimbo na classe e outro no método → vale o do método.

### 10.3. `seguranca/testes/conferir-rotas-no-boot.test.ts`

1. Todos os métodos carimbados → não lança.
2. Um método sem carimbo → lança com a rota no texto.

### 10.4. `seguranca/testes/limite.test.ts`

1. 100 chamadas passam, a 101ª recebe 429 `LIMITE_EXCEDIDO`.
2. Rota legada → 429 no formato legado.

### 10.5. `saude/testes/saude.integracao.test.ts`

1. Banco de pé → 200 `{ status: "ok", banco: "ok" }`.
2. `BancoDeDados.consultar` falhando (substituído no teste) → 503 `BANCO_INDISPONIVEL`.
