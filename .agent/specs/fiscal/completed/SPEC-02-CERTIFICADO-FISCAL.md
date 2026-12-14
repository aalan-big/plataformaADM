# Fiscal 02 — Certificado A1: enviar (`POST /v2/fiscal/certificados`) e conferir (`GET /v2/fiscal/certificados/{cnpj}`)

| Campo        | Valor |
|--------------|-------|
| Status       | Concluída (2026-12-12) |
| Lugar        | Sistema novo (`apps/api/src/modulos/fiscal/`) |
| Fase         | 3 · Fiscal, construção antecipada ([ADR-001 do fiscal](../../../docs/fiscal/adr/ADR-001-CONSTRUIR-ANTES-DAS-FASES-1-E-2.md), aceita em 2026-12-12) |
| Dependências | [FIS-01](./SPEC-01-BASE-FISCAL.md) (configuração, cliente HTTP, erros); para o **teste real**: token com `certificados:gerir` (N3) e um `.pfx` de teste que ainda não esteja no cofre (N10) |
| Bloqueia     | — (a [FIS-04](./SPEC-04-EMISSAO-CONSULTA-FISCAL.md) precisa de certificado no cofre para emitir, mas não depende do código desta spec) |
| Referência   | Plano [`09`](../../../../docs/fiscal-v2/09-plano-primeira-entrega-notabig.md) §1.1 (F1), §1.4 (E3, D4), §3 inteira; [`10`](../../../../docs/fiscal-v2/10-pendencias-e-divergencias-notabig.md) §4 (N1, N3, N9, N10) e §5 (U7); regra [`api-contract`](../../../rules/api-contract.md) |

> **Revisão 1 (2026-12-12) — formato da `api-contract` (usuário):** a resposta deixou de repassar os nomes da NotaBig (`valido_ate`...) e passou a usar `camelCase` (`validoAte`...), com `aviso: null` quando não há aviso. Os erros têm `detalhes` `null` ou a lista de campos do 422 (ver [FIS-01](./SPEC-01-BASE-FISCAL.md) D-11).

> **Revisão 2 (2026-12-12) — ajustes da implementação (nenhum muda o escopo):**
> - **Ordem:** implementada depois da FIS-03 (Revisão 1 do [ROTEIRO](../ROTEIRO-IMPLEMENTACAO.md)).
> - **Log do sucesso (`validoAte`) e do 404 (`possivelChaveDeTeste`):** a linha de log é escrita pelo cliente HTTP (FIS-01), que não lê o corpo. O `PedidoParaANotabig` ganhou o campo opcional `extrasDaResposta(status, corpo)`, que o adaptador preenche com o que pode ir para o log. É uma mudança de 3 linhas em `infra/notabig/cliente-http.ts` (mesmo módulo, fora da lista da §3).
> - **Defesa do CNPJ no caso de uso (§6.3 passo 2):** CNPJ fora do formato vira 422 `ENTRADA_INVALIDA` com `[{ campo: "cnpj", mensagem }]`, o mesmo formato do pipe (`cnpjInvalido()` e `MENSAGEM_DO_CNPJ` em `dominio/erros.ts`, reaproveitada pelo schema).
> - **Controller:** usa o `contextoDaRequisicao(req)` da FIS-01 (traz também o `requisicaoId`) em vez de montar o contexto à mão; o `GET` documenta a resposta com o nome `CertificadoAtivoConsultado` no OpenAPI (o `CertificadoAtivo` é o do `POST`, 201).
> - **Testes de rota (§10.6):** rodam com o adaptador de verdade contra a NotaBig falsa (e não com a porta em memória): "zero chamadas" é conferido pela lista de pedidos da NotaBig falsa. A porta em memória é usada nos testes dos casos de uso.
> - **Critério 8 (não admin 403):** DV-35 resolvida em 2026-12-13 (FIS-01 Revisão 4): o guard confere o papel `ADMIN` e o 403 `SEM_PERMISSAO` está verificado (a nota anterior, de "não verificado", deixou de valer).
> - **Fora da lista:** nenhum arquivo novo além dos da §3.

## 1. Objetivo

Enviar o certificado A1 de um CNPJ para o **cofre da NotaBig** e conferir o certificado **ativo** de um CNPJ, seguindo a arquitetura do módulo: **rota → caso de uso → porta `CofreDeCertificados` → adaptador da NotaBig**. A resposta sai no formato da `api-contract`, com um `aviso` nosso quando o certificado está perto de vencer.

## 2. Escopo

**Dentro do escopo**

- `POST /v2/fiscal/certificados` (enviar) e `GET /v2/fiscal/certificados/{cnpj}` (conferir), só admin.
- Validação de **formato** antes de chamar a NotaBig: CNPJ, base64, tamanho e senha (D4: **não** abrimos o `.pfx`).
- Classe `Segredo`, que esconde o certificado e a senha de logs e de `console.log`.
- `aviso` de vencimento do certificado (E3: a NotaBig decide se vale; nós só montamos o texto).

**Fora do escopo**

| Item | Onde |
|------|------|
| `DELETE /certificados/{cnpj}` (revogar) | `09` §6: irreversível (o mesmo `.pfx` não entra de novo); plano futuro, com confirmação explícita |
| Guardar o certificado, a senha ou uma tabela de certificados | Não existe: o cofre é da NotaBig (`09` §3.4). A trilha é o log |
| Ler a validade do `.pfx` localmente | Descartado (D4) |
| Tela do painel | Fora da série |

## 3. Arquivos afetados

| Arquivo | Ação | O quê |
|---------|------|-------|
| `modulos/fiscal/dominio/cnpj.ts` | criar | Regra do CNPJ (§6.1) |
| `modulos/fiscal/dominio/aviso-de-vencimento.ts` | alterar | Acrescenta `avisoDoCertificado` (§6.4) |
| `modulos/fiscal/dominio/erros.ts` | alterar | `certificadoRecusado`, `certificadoNaoEncontrado` (§4.3) |
| `modulos/fiscal/aplicacao/portas/cofre-de-certificados.ts` | criar | `Segredo`, `CertificadoAtivo`, `CofreDeCertificados` (§6.2) |
| `modulos/fiscal/aplicacao/certificado/cadastrar-certificado.ts` | criar | Enviar (§6.3) |
| `modulos/fiscal/aplicacao/certificado/conferir-certificado.ts` | criar | Conferir (§6.3) |
| `modulos/fiscal/infra/notabig/cofre-notabig.ts` | criar | Implementa a porta (§6.5) |
| `modulos/fiscal/infra/notabig/mapper-resposta.ts` | alterar | Leitura e tradução do certificado (§6.5) |
| `modulos/fiscal/http/certificados.controller.ts` | criar | As duas rotas (§6.6) |
| `modulos/fiscal/http/esquemas.ts` | alterar | Entrada e saída das duas rotas (§6.6) |
| `modulos/fiscal/fiscal.module.ts` | alterar | Registrar porta, casos de uso e controller |
| `modulos/fiscal/testes/cnpj.test.ts`, `cadastrar-certificado.test.ts`, `conferir-certificado.test.ts`, `cofre-notabig.test.ts`, `em-memoria/cofre-em-memoria.ts` | criar | §10 |
| `modulos/fiscal/testes/aviso-de-vencimento.test.ts`, `mapper-resposta.test.ts`, `rotas-v2.test.ts` | alterar | §10 |
| `apps/api/openapi.json` | alterar | Regerado no mesmo commit |

Todos dentro do módulo, menos o `openapi.json` (gerado).

## 4. Contrato da API

### 4.1. `POST /v2/fiscal/certificados` (enviar)

| Item | Valor |
|------|-------|
| Quem chama | Painel administrativo (ou teste) · `@RotaDoAdmin()` |
| NotaBig | `POST /certificados` (permissão `certificados:gerir`) |
| Sucesso | **201** (`api-contract` §3: criar) |

Entrada (os mesmos nomes do `CadastroCertificado` da NotaBig, que já são PT-BR de uma palavra só):

```json
{ "cnpj": "11222333000181", "certificado": "<conteúdo do .pfx em base64>", "senha": "<senha do A1>" }
```

| Campo | Regra local (antes de chamar a NotaBig) | Mensagem em `detalhes[].mensagem` |
|-------|------------------------------------------|-----------------------------------|
| `cnpj` | Texto (entre aspas) com exatamente 14 dígitos | "O CNPJ deve ter 14 dígitos e ser enviado entre aspas." |
| `certificado` | Base64 válido (alfabeto `A-Z a-z 0-9 + /`, `=` só no fim, tamanho múltiplo de 4, não vazio) | "O certificado deve ser o arquivo .pfx em base64." |
| `certificado` | Decodificado, **no máximo 51.200 bytes** (50 KB, premissa N9) | "O arquivo do certificado passa de 50 KB." |
| `senha` | Texto com 1 a 256 caracteres | "Informe a senha do certificado." |

Saída (formato da `api-contract` §4; o arquivo e a senha **nunca** voltam):

```json
{
  "data": {
    "cnpj": "11222333000181",
    "titular": "EMPRESA EXEMPLO LTDA:11222333000181",
    "numeroSerie": "0a1b2c3d4e5f",
    "impressaoDigital": "<sha256 em 64 caracteres hexadecimais>",
    "validoDe": "2026-01-10T00:00:00-03:00",
    "validoAte": "2027-01-10T23:59:59-03:00",
    "venceEmDias": 29,
    "aviso": "O certificado vence em 29 dias. Providencie a renovação."
  }
}
```

| Campo nosso | Campo da NotaBig | Observação |
|-------------|------------------|------------|
| `cnpj` | `cnpj` | Texto, 14 dígitos |
| `titular` | `titular` | |
| `numeroSerie` | `numero_serie` | |
| `impressaoDigital` | `impressao_digital` | |
| `validoDe` | `valido_de` | ISO 8601, como veio |
| `validoAte` | `valido_ate` | ISO 8601, como veio |
| `venceEmDias` | `vence_em_dias` | Calculado pela NotaBig |
| `aviso` | — (nosso) | `null` quando não há o que avisar (§6.4) |

O schema de saída é **fechado**: campo novo da NotaBig só aparece quando for acrescentado aqui.

### 4.2. `GET /v2/fiscal/certificados/{cnpj}` (conferir)

| Item | Valor |
|------|-------|
| Quem chama | Admin · `@RotaDoAdmin()` |
| NotaBig | `GET /certificados/{cnpj}` (`certificados:gerir`) |
| Entrada | `cnpj` no caminho: 14 dígitos (mesma regra e mensagem do `POST`) |
| Sucesso | **200**, mesmo formato do `POST` |

### 4.3. Erros (acrescentam à [tabela comum da FIS-01 §4.2](./SPEC-01-BASE-FISCAL.md#42-tradução-comum-dos-erros-da-notabig-vale-para-todas-as-rotas-do-módulo))

| Situação | Rota | Status | `codigo` | `mensagem` | `detalhes` |
|----------|------|:------:|----------|------------|------------|
| Formato inválido (tabela 4.1), **sem chamar a NotaBig** | as duas | 422 | `ENTRADA_INVALIDA` | "Alguns campos estão inválidos." (pipe Zod da plataforma) | `[{ "campo": "certificado", "mensagem": "O arquivo do certificado passa de 50 KB." }]` |
| NotaBig `422` (senha errada, não é `.pfx`, CNPJ diferente, vencido, ainda não vale, já cadastrado, acima de 50 KB) | `POST` | 422 | `CERTIFICADO_RECUSADO` | O **texto da NotaBig** (`message`), sem tradução (N1: não há código estável) | Lista dos `errors` da NotaBig, se vierem (`[{ "campo": "senha", "mensagem": "<texto>" }]`); senão `null` |
| NotaBig `404` | `POST` | 503 | `NOTABIG_CONFIGURACAO_INVALIDA` | tabela comum | `null` |
| NotaBig `404` | `GET` | 404 | `CERTIFICADO_NAO_ENCONTRADO` | "Não há certificado ativo para este CNPJ." | `null` |
| NotaBig `403` | as duas | 503 | `NOTABIG_SEM_PERMISSAO` | "O token da plataforma não tem a permissão certificados:gerir na NotaBig. Avise o suporte técnico." | `null` |
| Tempo esgotado, rede ou `5xx` | `POST` | 503 | `NOTABIG_SEM_RESPOSTA` | "Sem resposta da NotaBig. **Antes de reenviar, consulte o certificado**: ele pode ter sido cadastrado." | `null` |
| Tempo esgotado, rede ou `5xx` | `GET` | 503 | `NOTABIG_SEM_RESPOSTA` | texto padrão da tabela comum | `null` |
| 401, 429, resposta inesperada | as duas | tabela comum | | | `null` |

> **Armadilha (`09` §3.3):** a NotaBig recusa o mesmo `.pfx` pela segunda vez ("já cadastrado antes", mesmo revogado). Se o `POST` esgotar o tempo e a NotaBig tiver gravado, o reenvio volta como `422` **sem distinguir** de "senha errada". Por isso a mensagem do tempo esgotado manda **consultar antes**. A solução definitiva é a NotaBig mandar um código por causa (N1).
>
> **Nota de suporte (404 do `GET`):** o 404 também pode ser a chave de teste errada (`09` §3.3). Se `GET /v2/fiscal/eu` também responder `NOTABIG_CONFIGURACAO_INVALIDA`, o problema é a chave. A linha de log do 404 leva o aviso `possivelChaveDeTeste: true` para o suporte; a resposta fica limpa (`detalhes: null`).

### 4.4. Tabela de status das duas rotas

| Status | `POST` | `GET` |
|:------:|--------|-------|
| 200 | — | Certificado ativo |
| 201 | Certificado aceito | — |
| 401 / 403 | Guard da plataforma (sem token / não admin) | idem |
| 404 | — | `CERTIFICADO_NAO_ENCONTRADO` |
| 422 | `ENTRADA_INVALIDA`, `CERTIFICADO_RECUSADO` | `ENTRADA_INVALIDA` |
| 429 | `NOTABIG_LIMITE_DE_PEDIDOS` | idem |
| 503 | `NOTABIG_*` da tabela comum | idem |

## 5. Dados e eventos

Nenhuma tabela (o cofre é da NotaBig) e nenhum evento. A trilha de auditoria é a linha de log da chamada (§6.7).

## 6. Especificação técnica

### 6.1. `dominio/cnpj.ts`

```ts
// Regra do CNPJ nesta fase: 14 DÍGITOS, sempre como TEXTO.
// Por que texto: como número JSON, "01234567000189" perde o zero da frente e vira outro CNPJ.
// Não conferimos os dígitos verificadores (D4: quem valida de verdade é a NotaBig).
export const PADRAO_DO_CNPJ = /^\d{14}$/

export function ehCnpjValido(valor: unknown): valor is string {
  return typeof valor === 'string' && PADRAO_DO_CNPJ.test(valor)
}
```

> **CNPJ alfanumérico (DV-23):** a Receita Federal passou a emitir CNPJ com letras nas 12 primeiras posições a partir de julho de 2026 (conferir a norma vigente antes de implementar). A regra acima recusa esse formato. **Premissa:** manter "14 dígitos" nesta fase (como o `09`) e perguntar à NotaBig se ela aceita o formato novo. Trocar a regra depois é mexer só neste arquivo.

### 6.2. Porta (`aplicacao/portas/cofre-de-certificados.ts`)

Correção em relação ao trecho do `09` §3.2 (DV-08): no Node, `console.log(objeto)` **não** chama `toString()` nem `toJSON()`; ele usa o `util.inspect`, que mostraria o campo `valor`. A versão abaixo guarda o valor num **campo privado de verdade** (`#valor`, que o `inspect` não mostra) e ainda define o `inspect` personalizado.

```ts
// aplicacao/portas/cofre-de-certificados.ts
// Contrato para guardar e consultar certificados A1. Quem sabe falar com a NotaBig é a infra.
import type { Contexto } from './consulta-do-token'

// Símbolo que o Node procura para saber "como mostrar este objeto no console.log".
const MOSTRAR_NO_CONSOLE = Symbol.for('nodejs.util.inspect.custom')

// Um "segredo" nunca aparece: nem em JSON.stringify, nem em console.log, nem em `${texto}`.
export class Segredo {
  // "#" = campo privado de verdade: nem o console.log consegue enxergar.
  readonly #valor: string
  constructor(valor: string) { this.#valor = valor }
  revelar(): string { return this.#valor } // só o adaptador da NotaBig chama, ao montar o JSON do pedido
  toJSON() { return '[oculto]' }           // JSON.stringify(segredo) → "[oculto]"
  toString() { return '[oculto]' }         // `${segredo}` → "[oculto]"
  [MOSTRAR_NO_CONSOLE]() { return '[oculto]' } // console.log(segredo) → [oculto]
}

// O certificado ativo, já nos NOSSOS nomes (a infra traduz os da NotaBig).
export type CertificadoAtivo = {
  cnpj: string
  titular: string
  numeroSerie: string
  impressaoDigital: string
  validoDe: string     // ISO 8601
  validoAte: string    // ISO 8601
  venceEmDias: number  // calculado pela NotaBig; pode ser negativo? (N9, em aberto)
}

export interface CofreDeCertificados {
  // Envia (ou troca, numa renovação). Lança ErroDoProvedor se a NotaBig recusar.
  cadastrar(p: Contexto & { cnpj: string; certificado: Segredo; senha: Segredo }): Promise<CertificadoAtivo>
  // Devolve null quando a NotaBig responde 404 (não há certificado ativo para o CNPJ).
  buscarAtivo(p: Contexto & { cnpj: string }): Promise<CertificadoAtivo | null>
}
```

### 6.3. Casos de uso (`aplicacao/certificado/`)

**`cadastrar-certificado.ts`**, nesta ordem (refina o `09` §3.2):

1. `exigirNotabigConfigurada(opcoes)` (FIS-01 §6.2).
2. O formato já foi validado pelo Zod do controller (§6.6); o caso de uso confere de novo **só** o CNPJ com `ehCnpjValido` (defesa: o caso de uso pode ser chamado por outro lugar no futuro).
3. Recebe `certificado` e `senha` já embrulhados em `Segredo` (o controller embrulha).
4. Chama `cofre.cadastrar(...)`.
5. Erro `ErroDoProvedor`:
   - `RECUSADO_ANTES_DA_SEFAZ` (422) → `certificadoRecusado(erro)`: 422 `CERTIFICADO_RECUSADO`, `mensagem` = texto da NotaBig, `detalhes` = `erro.camposRecusados` (ou `null` se vazio);
   - demais → `traduzirErroDoProvedor(erro, { quando404: 'CONFIGURACAO_INVALIDA', permissao: 'certificados:gerir', mensagemSemResposta: 'Sem resposta da NotaBig. Antes de reenviar, consulte o certificado: ele pode ter sido cadastrado.' })`.
6. Devolve `{ ...certificado, aviso }` (§6.4).

**`conferir-certificado.ts`**:

1. `exigirNotabigConfigurada(opcoes)`.
2. `cofre.buscarAtivo(...)`. `null` → 404 `CERTIFICADO_NAO_ENCONTRADO`.
3. Erro → `traduzirErroDoProvedor(erro, { quando404: certificadoNaoEncontrado(), permissao: 'certificados:gerir' })` (o adaptador já transforma 404 em `null`; a linha cobre o caso de o desfecho chegar mesmo assim).
4. Devolve `{ ...certificado, aviso }`.

### 6.4. Aviso do certificado (`dominio/aviso-de-vencimento.ts`)

Usa o `venceEmDias` **da NotaBig** (não precisa de relógio). Limite: `FISCAL_AVISO_VENCIMENTO_DIAS` (padrão 30, U7).

| `venceEmDias` | `aviso` |
|---------------|---------|
| maior que o limite | `null` |
| de 2 até o limite | "O certificado vence em N dias. Providencie a renovação." |
| 1 | "O certificado vence em 1 dia. Providencie a renovação." |
| 0 | "O certificado vence hoje. Providencie a renovação." |
| negativo (premissa N9: a NotaBig devolveria 200 com valor negativo) | "O certificado venceu há N dias. Envie um certificado novo." (N sem sinal; 1 → "há 1 dia") |

### 6.5. Adaptador (`infra/notabig/cofre-notabig.ts`) e leitura da resposta

- `cadastrar`: `POST /certificados` com `{ cnpj, certificado: certificado.revelar(), senha: senha.revelar() }`; `rotaParaOLog: '/certificados'`; `extrasDoLog: { cnpj }` (mascarado pelo cliente) e, no sucesso, `validoAte`.
- `buscarAtivo`: `GET /certificados/{cnpj}`; `rotaParaOLog: '/certificados/{cnpj}'`; status 404 → `null` e linha de log com `possivelChaveDeTeste: true`.
- Status não 2xx → `mapper-erros` (FIS-01 §6.5): o 422 do certificado é `RECUSADO_ANTES_DA_SEFAZ`, com os `errors` da NotaBig em `camposRecusados`.
- Resposta 2xx lida por `mapper-resposta.ts`, que confere os nomes da NotaBig e devolve o `CertificadoAtivo` nos nossos nomes:

```ts
// O formato mínimo do certificado que a NotaBig devolve, nos nomes DELA.
const respostaDoCertificado = z.looseObject({
  cnpj: z.string(),
  titular: z.string(),
  numero_serie: z.string(),
  impressao_digital: z.string(),
  valido_de: z.iso.datetime({ offset: true }),
  valido_ate: z.iso.datetime({ offset: true }),
  vence_em_dias: z.number().int(),
})

// Tradução campo a campo. Só estes 7 campos saem daqui: se a NotaBig um dia devolver
// "certificado" ou "senha" por engano, eles ficam para trás.
export function lerCertificado(status: number, corpo: unknown, id: string): CertificadoAtivo {
  const lido = respostaDoCertificado.safeParse(corpo)
  if (!lido.success) throw new ErroDoProvedor('INCERTO', 'resposta fora do formato', status, [], {}, id)
  const c = lido.data
  return {
    cnpj: c.cnpj, titular: c.titular, numeroSerie: c.numero_serie, impressaoDigital: c.impressao_digital,
    validoDe: c.valido_de, validoAte: c.valido_ate, venceEmDias: c.vence_em_dias,
  }
}
```

### 6.6. HTTP (`http/certificados.controller.ts` e `esquemas.ts`)

```ts
@ApiTags('fiscal (painel)')
@Controller('v2/fiscal/certificados')
export class CertificadosController {
  constructor(
    private readonly cadastrar: CadastrarCertificado,
    private readonly conferir: ConferirCertificado,
  ) {}

  @Post()
  @RotaDoAdmin()
  @RespostaV2(respostaDoCertificado, 'CertificadoAtivo', 201) // POST que cria → 201
  enviar(@Req() req: Request, @Body() corpo: EnvioDeCertificadoDto) {
    // O pipe Zod já recusou CNPJ, base64, tamanho e senha inválidos (422) — a NotaBig nem foi chamada.
    return this.cadastrar.executar({
      idDaRequisicao: idParaANotabig(req.requisicaoId), // UUID para o X-Request-Id
      quem: req.admin?.userId ?? null,                  // quem enviou, para a trilha no log
      cnpj: corpo.cnpj,
      certificado: new Segredo(corpo.certificado),      // embrulha JÁ no controller: nada depois daqui vê o texto
      senha: new Segredo(corpo.senha),
    })
  }

  @Get(':cnpj')
  @RotaDoAdmin()
  @RespostaV2(respostaDoCertificado, 'CertificadoAtivo')
  consultar(@Req() req: Request, @Param() parametros: ParametroDoCnpjDto) {
    return this.conferir.executar({ idDaRequisicao: idParaANotabig(req.requisicaoId), quem: req.admin?.userId ?? null, cnpj: parametros.cnpj })
  }
}
```

Esquema de entrada (trecho):

```ts
// Base64 "de verdade": só o alfabeto do base64, "=" só no fim e tamanho múltiplo de 4.
const BASE64 = /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/
const LIMITE_DO_PFX = 51_200 // 50 KB do ARQUIVO (premissa N9)

// Quantos bytes o base64 vira, sem decodificar (3 bytes a cada 4 letras, menos o "=" do fim).
const bytesDecodificados = (b64: string) => (b64.length / 4) * 3 - (b64.endsWith('==') ? 2 : b64.endsWith('=') ? 1 : 0)

export const envioDeCertificado = z.object({
  cnpj: z.string({ error: 'O CNPJ deve ter 14 dígitos e ser enviado entre aspas.' })
    .regex(PADRAO_DO_CNPJ, 'O CNPJ deve ter 14 dígitos e ser enviado entre aspas.'),
  certificado: z.string({ error: 'O certificado deve ser o arquivo .pfx em base64.' })
    .min(4, 'O certificado deve ser o arquivo .pfx em base64.')
    .regex(BASE64, 'O certificado deve ser o arquivo .pfx em base64.')
    .refine(b64 => bytesDecodificados(b64) <= LIMITE_DO_PFX, 'O arquivo do certificado passa de 50 KB.'),
  senha: z.string({ error: 'Informe a senha do certificado.' })
    .min(1, 'Informe a senha do certificado.').max(256, 'Informe a senha do certificado.'),
})
```

Esquema de saída (fechado, nomes nossos):

```ts
export const respostaDoCertificado = z.object({
  cnpj: z.string(),
  titular: z.string(),
  numeroSerie: z.string(),
  impressaoDigital: z.string(),
  validoDe: z.string(),          // ISO 8601
  validoAte: z.string(),         // ISO 8601
  venceEmDias: z.number().int(),
  aviso: z.string().nullable(),  // null quando não há aviso
})
```

**Limite de corpo:** o Express do Nest aceita até **100 KB** de JSON por padrão. Um `.pfx` de 51.200 bytes vira 68.268 caracteres em base64; com CNPJ e senha, o corpo fica perto de 68,5 KB e **cabe** (`09` §3.4 pedia conferir). Não há mudança no `main.ts`. Um corpo acima de 100 KB é recusado pela plataforma antes do Zod (status 413), sem chamar a NotaBig.

### 6.7. Logs

- A linha de log da chamada (FIS-01 §6.11) leva: `rota`, `status`, `desfecho`, `requisicaoId`, `idNaNotabig`, `quem` (o admin), `cnpj` **mascarado** e, no sucesso, `validoAte`. É a trilha de auditoria (`09` §3.4: quem, quando, CNPJ, resultado).
- **Nunca:** `certificado`, `senha`, o corpo do pedido, o token. O `09` §3.2 pede o CNPJ no log: vai mascarado (DV-07).

## 7. Decisões desta spec

| # | Decisão | Motivo | Alternativa descartada |
|---|---------|--------|------------------------|
| D-1 | "50 KB" = 51.200 bytes do **arquivo** decodificado | Premissa até a resposta da N9. Se a NotaBig medir o base64, ela recusa com 422 `CERTIFICADO_RECUSADO` e ajustamos | Medir o base64 (68% menor de arquivo aceito) |
| D-2 | `senha` de 1 a 256 caracteres | O `09` só diz "preenchida"; 256 evita corpo abusivo sem limitar senha real | Sem máximo |
| D-3 | `Segredo` com campo privado `#` e `inspect` personalizado | O trecho do `09` vazaria no `console.log` (DV-08) | Só `toJSON`/`toString` |
| D-4 | O controller embrulha em `Segredo` | O texto do certificado não passa por nenhuma camada como `string` solta | Embrulhar no caso de uso |
| D-5 | Mensagem do tempo esgotado diferente no `POST` ("consulte antes") e no `GET` | Armadilha do reenvio (§4.3) | Uma mensagem só |
| D-6 | A dica "pode ser a chave de teste" do 404 do `GET` vai para o log, não para a resposta | `api-contract` §5: `detalhes` é `null` fora do 422 | Dica em `detalhes` (como no `09`) |
| D-7 | CNPJ só com dígitos (premissa DV-23) | Igual ao `09`; formato alfanumérico a confirmar com a NotaBig | Aceitar letras sem saber se a NotaBig aceita |
| D-8 | Formato da `api-contract` (FIS-01 D-11): saída em `camelCase` com schema fechado; `errors` da NotaBig viram a lista de `detalhes` do `CERTIFICADO_RECUSADO` | Pedido do usuário em 2026-12-12 | Repassar os nomes da NotaBig |

## 8. Ajustes em outras specs

Nenhum.

## 9. Critérios de aceite

Reaproveitam e refinam os do `09` §3.5.

- [x] 1. Com a porta em memória, um envio válido devolve **201** com os 8 campos da §4.1 em `camelCase` e **sem** `certificado` nem `senha` (nem quando o servidor falso devolve essas chaves de propósito). _(verificado: `rotas-v2.test.ts` (1), com a NotaBig falsa devolvendo `certificado` e `senha` de propósito; `cofre-notabig.test.ts` (5))_
- [x] 2. Base64 inválido, CNPJ de 13 dígitos, CNPJ como número JSON (`11222333000181` sem aspas), arquivo de 51.201 bytes e senha vazia: **422 `ENTRADA_INVALIDA`** com `detalhes` apontando o campo, **sem chamar a NotaBig** (a porta em memória registra zero chamadas). Arquivo de exatamente 51.200 bytes passa. _(verificado: `rotas-v2.test.ts` (2, inclusive o arquivo de exatamente 51.200 bytes); zero pedidos na NotaBig falsa)_
- [x] 3. Contra o servidor HTTP falso: `422`, `401`, `403`, `404`, `429` e tempo esgotado geram o `codigo` e o status da tabela 4.3, nas duas rotas; o 422 repete o `message` da NotaBig em `mensagem` e traz os `errors` dela como lista em `detalhes`; os demais têm `detalhes: null`. _(verificado: `rotas-v2.test.ts` (3, nas duas rotas, e o tempo esgotado com as duas mensagens), `cofre-notabig.test.ts` (3) e os testes dos casos de uso)_
- [x] 4. Nenhum log capturado no teste contém o conteúdo de `certificado`, da `senha`, o token ou o CNPJ inteiro (teste que varre o log); `console.log(new Segredo('x'))`, `JSON.stringify` e `${}` mostram `[oculto]`. _(verificado: `rotas-v2.test.ts` (4) e `cofre-notabig.test.ts` (6): varredura do log; `cadastrar-certificado.test.ts` (Segredo com `inspect`, `JSON.stringify` e `${}`))_
- [x] 5. `GET` de CNPJ sem certificado: **404 `CERTIFICADO_NAO_ENCONTRADO`** com `detalhes: null`, e a linha de log com `possivelChaveDeTeste: true`. _(verificado: `rotas-v2.test.ts` (5) e `cofre-notabig.test.ts` (2))_
- [x] 6. `venceEmDias` menor ou igual ao limite: `aviso` com o texto da §6.4; acima: `aviso: null`; 0 e negativo com os textos próprios. _(verificado: `aviso-de-vencimento.test.ts` (certificado, limites 30 e 0) e os testes dos casos de uso)_
- [x] 7. Sem a NotaBig configurada: 503 `NOTABIG_NAO_CONFIGURADA` nas duas rotas. _(verificado: `rotas-v2.test.ts` (7/8) e os testes dos casos de uso (zero chamadas))_
- [x] 8. Sem token: 401; não admin: 403. _(verificado: 401 em `rotas-v2.test.ts` (7/8); 403 `SEM_PERMISSAO` em `rotas-v2.test.ts` ("papel de administrador nas rotas do fiscal"); DV-35 resolvida, FIS-01 Revisão 4)_
- [x] 9. `openapi.json` tem as duas rotas com os schemas de entrada e saída; `typecheck`, `fronteiras` e testes verdes. _(verificado: `openapi.json` regerado com as duas rotas (entrada e saída); `typecheck`, `fronteiras`, `openapi:conferir` e os 491 testes verdes)_
- [ ] 10. **Teste real em homologação** (com o usuário, depois de N3 e N10; nunca o CNPJ de teste da NotaBig para revogar): `GET` do CNPJ de teste devolve o certificado ativo; `POST` com o `.pfx` de teste novo devolve 201. Marcado para a skill `verify`. _(**não verificado**: teste real é do usuário e depende de N3, N10, do `.env` e da janela até 2026-12-19)_

## 10. Casos de teste

Sem banco e sem rede (o servidor HTTP falso roda em `127.0.0.1`).

### 10.1. `testes/cnpj.test.ts`

1. `"11222333000181"` válido; `"01234567000189"` válido (zero à frente preservado).
2. 13 e 15 dígitos, com pontuação (`11.222.333/0001-81`), número `11222333000181`, `null`, letras → inválidos.

### 10.2. `testes/aviso-de-vencimento.test.ts` (acréscimos)

1. `avisoDoCertificado` com limite 30: 31 → `null`; 30, 29, 2, 1, 0, -1, -15 → textos da §6.4.
2. Limite 0: só 0 e negativos ganham aviso.

### 10.3. `testes/cadastrar-certificado.test.ts` (porta em memória)

1. Sucesso → certificado com `aviso` quando `venceEmDias` = 29; com 60, `aviso: null`.
2. NotaBig não configurada → `NOTABIG_NAO_CONFIGURADA`, zero chamadas.
3. `ErroDoProvedor` 422 com dois `camposRecusados` → `CERTIFICADO_RECUSADO` com o texto da NotaBig e os dois itens em `detalhes`; sem campos → `detalhes: null`.
4. 401, 403 (mensagem com `certificados:gerir`), 404 (configuração inválida), 429, `INCERTO` (mensagem "consulte antes").
5. O `Segredo` chega à porta embrulhado (a porta em memória confere `instanceof Segredo`).

### 10.4. `testes/conferir-certificado.test.ts`

1. Ativo → certificado com `aviso` conforme os dias.
2. Porta devolve `null` → `CERTIFICADO_NAO_ENCONTRADO`, `detalhes: null`.
3. 401, 403, 429, `INCERTO` → tabela comum (mensagem padrão do "sem resposta").

### 10.5. `testes/cofre-notabig.test.ts` (servidor HTTP falso)

1. `cadastrar`: o corpo recebido pelo servidor falso tem `cnpj`, `certificado` e `senha` **revelados**; cabeçalhos da FIS-01.
2. `buscarAtivo`: `GET /certificados/11222333000181`; 404 → `null` e log com `possivelChaveDeTeste: true`.
3. Respostas 422 (com `errors`), 401, 403, 429, 500 e tempo esgotado → desfechos certos; o 422 traz os `camposRecusados`.
4. 200 com resposta sem `valido_ate` → `INCERTO` (resposta inesperada).
5. 200 com `certificado`, `senha` e um campo novo na resposta → nenhum dos três chega ao `CertificadoAtivo`.
6. Log: linha com `rota: '/certificados'`, `cnpj: '11**********81'`, `validoAte` no sucesso; o texto do log não contém o base64, a senha nem o token.

### 10.6. `testes/rotas-v2.test.ts` (acréscimos; Nest de teste com portas em memória)

1. `POST` válido → 201 `{ data }` com os 8 campos; `GET` → 200 `{ data }`.
2. Cada caso de formato inválido do critério 2 → 422 com `detalhes[].campo` certo.
3. Corpo de 68,5 KB (arquivo de 51.200 bytes) passa pelo limite de corpo da plataforma.
4. Sem token 401; não admin 403.
