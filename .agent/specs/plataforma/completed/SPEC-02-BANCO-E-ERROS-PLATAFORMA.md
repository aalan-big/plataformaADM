# Plataforma 02 — Banco, unidade de trabalho e erro de negócio

| Campo        | Valor |
|--------------|-------|
| Status       | Concluída (2026-12-01) |
| Lugar        | Sistema novo (`apps/api`) |
| Fase         | 0 · Fundação — bloco 1 |
| Dependências | PLAT-01 |
| Bloqueia     | PLAT-03, PLAT-05, PLAT-07; backup SPEC-02 e SPEC-03 |
| Referência   | [acordo](../../../docs/plataforma/ACORDO.md) D-06, D-07, D-08, D-20; regra `backend-architecture` §3, §4 e §8 |

> **Revisão 2 (2026-12-01) — correção encontrada na PLAT-05:** uma conexão do `pg` que caía emitia o evento `error` sem ninguém escutando, o que derruba o processo do Node. O `BancoDeDados` agora recebe o `LOGGER` e registra os erros do pool (`pool.on('error')`); a `UnidadeDeTrabalhoPg` escuta a conexão enquanto a usa e a descarta se ela cair.

> **Revisão 1 (2026-12-01) — implementação:**
> - `pg` e `@types/pg` fixados em **8.20.0** (a versão que o legado já usa), em vez de 8.23.1: com a 8.23.1 o npm subiria a versão do driver do banco do legado. O pg-boss (PLAT-05) traz a 8.23.1 que ele exige numa cópia só dele.
> - A unidade de trabalho ficou em três arquivos para não haver import circular (proibido pela PLAT-06): `unidade-de-trabalho.ts` (só a interface e o token, sem import), `unidade-de-trabalho-pg.ts` (implementação) e `transacao-atual.ts` (o `AsyncLocalStorage`).
> - O banco descartável entrega a URL aos testes por `provide`/`inject` do Vitest (além do `DATABASE_URL`). O Prisma 7 não gera o client no `db push`, então o `--skip-generate` da §6.4 não foi preciso.
> - Fora da lista: `CLAUDE.md` (como rodar a integração com `TESTE_DATABASE_URL`).
> - Revisão de código: o `ROLLBACK` que falha (conexão derrubada) não esconde mais o erro original e descarta a conexão (`release(true)`); caso de teste 6 acrescentado.

## 1. Objetivo

Dar aos módulos três peças: um jeito de **consultar o banco** com SQL parametrizado, um jeito de **agrupar várias consultas numa transação** sem passar a conexão de mão em mão, e a classe **`ErroDeNegocio`**, que o domínio usa para dizer o que deu errado com um código estável. Também cria o banco descartável que os testes de integração usam.

## 2. Escopo

**Dentro do escopo:** pool `pg`; `BancoDeDados`; porta `UnidadeDeTrabalho` e a implementação dela; `ErroDeNegocio` e `TipoDeErro`; preparação do banco descartável para os testes de integração.

**Fora do escopo:** Prisma no `apps/api` (backup SPEC-09); tradução de `ErroDeNegocio` em status HTTP (PLAT-03).

## 3. Arquivos afetados

| Arquivo | Ação | O quê |
|---------|------|-------|
| `apps/api/package.json` | alterar | `pg` 8.23.1, `@types/pg` 8.23.1 (dev) |
| `apps/api/src/plataforma/erros/erro-de-negocio.ts` | criar | Classe e tipos (sem nenhum import) |
| `apps/api/src/plataforma/banco/banco-de-dados.ts` | criar | Pool e `consultar()` |
| `apps/api/src/plataforma/banco/unidade-de-trabalho.ts` | criar | Porta (interface) e implementação com `AsyncLocalStorage` |
| `apps/api/src/plataforma/banco/banco.module.ts` | criar | Módulo Nest global; fecha o pool no desligamento |
| `apps/api/src/app.module.ts` | alterar | Importa `BancoModule` |
| `apps/api/testes/apoio/banco-descartavel.ts` | criar | `globalSetup` do projeto `integracao` |
| `apps/api/vitest.config.ts` | alterar | `globalSetup` no projeto `integracao` |
| `apps/api/src/plataforma/erros/testes/erro-de-negocio.test.ts` | criar | §10.1 |
| `apps/api/src/plataforma/banco/testes/unidade-de-trabalho.integracao.test.ts` | criar | §10.2 |

## 4. Contrato da API

Nenhuma rota.

## 5. Dados e eventos

Nenhuma tabela nova. O banco descartável dos testes recebe o schema do legado (`prisma/schema.prisma`, schema `public`) por `prisma db push`, **somente nesse banco**.

## 6. Especificação técnica

### 6.1. `ErroDeNegocio` (`plataforma/erros/erro-de-negocio.ts`)

```ts
// Este arquivo NÃO importa nada. É o único arquivo de fora que o domínio pode importar
// (acordo D-07), e por isso não pode puxar Nest, banco nem HTTP junto com ele.

// O "tipo" diz O QUE aconteceu, em linguagem de negócio. Quem traduz para status HTTP
// é a plataforma (PLAT-03), não o domínio.
export type TipoDeErro =
  | 'NAO_AUTENTICADO'   // quem chamou não provou quem é
  | 'PROIBIDO'          // provou, mas não pode fazer isto
  | 'NAO_ENCONTRADO'    // a coisa pedida não existe (ou não é de quem pediu)
  | 'CONFLITO'          // o estado atual não permite (regra violada, duplicidade)
  | 'REQUISICAO_INVALIDA' // falta algo obrigatório fora do corpo (ex.: o cabeçalho X-ERP-Versao)
  | 'ENTRADA_INVALIDA'  // o corpo veio num formato errado
  | 'ERP_DESATUALIZADO' // a versão do ERP é velha demais
  | 'LIMITE_EXCEDIDO'   // pediu vezes demais
  | 'INDISPONIVEL'      // algo de que dependemos não está configurado ou fora do ar

export class ErroDeNegocio extends Error {
  constructor(
    readonly codigo: string,          // estável, MAIUSCULAS_COM_SUBLINHADO; o ERP decide por ele
    mensagem: string,                 // para a pessoa ler, em PT-BR
    readonly tipo: TipoDeErro,
    readonly detalhes: unknown = null, // dados extras opcionais (ex.: a lista de campos inválidos)
  ) {
    super(mensagem)
    this.name = 'ErroDeNegocio'
  }

  // Atalho de leitura: "erro.mensagem" em vez de "erro.message".
  get mensagem(): string {
    return this.message
  }
}
```

### 6.2. `BancoDeDados` (`plataforma/banco/banco-de-dados.ts`)

```ts
// Envolve o "pool" do pg: um conjunto de conexões abertas e reaproveitadas,
// para não abrir uma conexão nova a cada consulta (abrir é lento).
@Injectable()
export class BancoDeDados implements OnModuleDestroy {
  private readonly pool: Pool

  constructor(@Inject(CONFIGURACAO) configuracao: Configuracao) {
    this.pool = new Pool({ connectionString: configuracao.DATABASE_URL, max: 10 })
  }

  // Executa um SQL com parâmetros ($1, $2...). NUNCA monte SQL juntando texto do usuário:
  // os parâmetros separados é que impedem SQL injection.
  async consultar<Linha extends QueryResultRow>(sql: string, parametros: unknown[] = []): Promise<Linha[]> {
    // Se houver uma transação aberta nesta "linha de execução", usa a conexão dela (§6.3).
    const cliente = transacaoAtual.getStore() ?? this.pool
    const resultado = await cliente.query<Linha>(sql, parametros)
    return resultado.rows
  }

  // Usado só pela UnidadeDeTrabalho para abrir uma transação.
  conectar(): Promise<PoolClient> {
    return this.pool.connect()
  }

  // O Nest chama isto ao desligar (enableShutdownHooks): fecha as conexões direito.
  async onModuleDestroy() {
    await this.pool.end()
  }
}
```

- Datas: colunas `timestamp(3)` do Prisma voltam como `Date` (comportamento padrão do `pg`). Nenhum conversor global de tipo é registrado.
- O `pool` não é exposto para fora da plataforma.

### 6.3. `UnidadeDeTrabalho` (`plataforma/banco/unidade-de-trabalho.ts`)

```ts
// "Unidade de trabalho" = um pedaço de trabalho que grava tudo ou nada (uma transação).
// A interface fica aqui, na plataforma, e os casos de uso recebem por injeção.
export interface UnidadeDeTrabalho {
  executar<T>(trabalho: () => Promise<T>): Promise<T>
}
export const UNIDADE_DE_TRABALHO = Symbol('UnidadeDeTrabalho')

// AsyncLocalStorage guarda um valor que "acompanha" o código assíncrono:
// tudo que for chamado dentro de trabalho() enxerga a mesma conexão, sem receber por parâmetro.
export const transacaoAtual = new AsyncLocalStorage<PoolClient>()

@Injectable()
export class UnidadeDeTrabalhoPg implements UnidadeDeTrabalho {
  constructor(private readonly banco: BancoDeDados) {}

  async executar<T>(trabalho: () => Promise<T>): Promise<T> {
    // Já dentro de uma transação? Reaproveita (não abre uma dentro da outra).
    if (transacaoAtual.getStore()) return trabalho()

    const conexao = await this.banco.conectar()
    try {
      await conexao.query('BEGIN')
      const resultado = await transacaoAtual.run(conexao, trabalho)
      await conexao.query('COMMIT')                 // deu tudo certo: grava
      return resultado
    } catch (erro) {
      await conexao.query('ROLLBACK')               // algo falhou: desfaz tudo
      throw erro
    } finally {
      conexao.release()                             // devolve a conexão ao pool
    }
  }
}
```

- Casos de uso dependem de `UnidadeDeTrabalho` (a interface), nunca de `UnidadeDeTrabalhoPg`. Nos testes de aplicação usa-se uma versão em memória que só chama `trabalho()`.
- A **interface** pode ser importada por `aplicacao/` dos módulos (é contrato, não infraestrutura); o dependency-cruiser (PLAT-06) libera `plataforma/banco/unidade-de-trabalho.ts` para `aplicacao/` e bloqueia `banco-de-dados.ts`.

### 6.4. Banco descartável dos testes (`testes/apoio/banco-descartavel.ts`)

```ts
// globalSetup do Vitest: roda UMA vez antes de todos os testes de integração.
export async function setup() {
  const base = process.env.TESTE_DATABASE_URL     // ex.: postgresql://postgres@localhost:5432/postgres
  if (!base) throw new Error('Defina TESTE_DATABASE_URL para rodar os testes de integração.')

  const nome = `teste_api_${Date.now()}`          // nome único: duas execuções não se atrapalham
  await executarNoServidor(base, `CREATE DATABASE ${nome}`)
  const url = trocarBanco(base, nome)

  // Cria as tabelas do legado SÓ neste banco recém-criado (acordo D-20).
  // DIRECT_URL também é exportada porque o prisma.config.ts dá preferência a ela.
  execFileSync('npx', ['prisma', 'db', 'push', '--schema', 'prisma/schema.prisma'], {
    cwd: raizDoRepositorio,
    env: { ...process.env, DATABASE_URL: url, DIRECT_URL: url },
  })

  process.env.DATABASE_URL = url                  // os testes passam a usar este banco
  return async () => executarNoServidor(base, `DROP DATABASE ${nome} WITH (FORCE)`)  // limpa no fim
}
```

- `TESTE_DATABASE_URL` nunca pode apontar para produção ou homologação: o `setup` recusa URL cujo host não seja `localhost`, `127.0.0.1` ou `postgres` (o nome do serviço no CI).
- O `DROP DATABASE` só apaga o banco que o próprio `setup` criou (nome com o prefixo `teste_api_` e o carimbo de tempo).
- Se a sua versão do Prisma não aceitar `db push` sem confirmação nesse cenário, usar `--skip-generate`; **nunca** `--accept-data-loss` nem `--force-reset`.

## 7. Decisões desta spec

1. A transação é implícita (via `AsyncLocalStorage`) para os repositórios, mas **explícita** no caso de uso, que chama `unidadeDeTrabalho.executar(...)`: quem lê o caso de uso vê onde a transação começa.
2. Transação dentro de transação reaproveita a de fora (sem *savepoint*).
3. O banco descartável é **um por execução** da suíte, não um por teste. Cada teste de integração limpa as próprias linhas (ou usa ids únicos).

## 8. Ajustes em outras specs

Nenhum.

## 9. Critérios de aceite

- [x] `erro-de-negocio.ts` não tem nenhum `import`
- [x] Consultas dentro de `executar()` usam a mesma conexão e somem com `ROLLBACK` quando o trabalho lança erro
- [x] Consultas fora de `executar()` usam o pool
- [x] `npm run test:integracao --workspace=apps/api` cria o banco `teste_api_*`, aplica o schema do legado e apaga o banco no fim
- [x] O `setup` recusa `TESTE_DATABASE_URL` com host diferente de `localhost`, `127.0.0.1` ou `postgres`
- [x] Testes da §10 passando

## 10. Casos de teste

### 10.1. `plataforma/erros/testes/erro-de-negocio.test.ts`

1. `new ErroDeNegocio('X', 'msg', 'CONFLITO')` tem `codigo`, `mensagem`, `tipo` e `detalhes` `null`.
2. É `instanceof Error` e `instanceof ErroDeNegocio`.

### 10.2. `plataforma/banco/testes/unidade-de-trabalho.integracao.test.ts`

1. Duas inserções numa tabela temporária dentro de `executar()` → as duas gravadas.
2. Uma inserção e depois `throw` dentro de `executar()` → nada gravado e o erro chega a quem chamou.
3. `executar()` dentro de `executar()` → uma transação só (o `throw` no de dentro desfaz também o de fora).
4. Duas chamadas de `executar()` em paralelo → cada uma com a própria conexão (uma não vê o que a outra ainda não gravou).
5. `consultar()` fora de transação devolve linhas com colunas `timestamp` como `Date`.
