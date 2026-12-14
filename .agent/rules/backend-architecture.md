# Regra — Arquitetura do sistema novo (`apps/api`, monólito modular)

**Status:** obrigatória · **Escopo:** `apps/api/` · **Origem:** Plano de Refatoração (25/11/2026) §6 e §7, [ADR-002](../docs/_arquitetura/adr/ADR-002-MONOLITO-MODULAR.md) e [ADR-003](../docs/_arquitetura/adr/ADR-003-STACK.md).

Se esta regra e uma spec divergirem, a spec ativa vence. Nesse caso, pare e pergunte se a regra deve ser atualizada.

> `apps/api` nasce na **fase 0**. Antes disso, esta regra descreve o alvo: use-a para escrever specs e para revisar o esqueleto. Para mexer no legado, a regra é `legacy-server.md`.

---

## 1. Estrutura

```
apps/api/
├── prisma/
│   ├── schema.prisma          # Só os schemas NOVOS (um por módulo); nunca o "public" do legado
│   └── migrations/            # Histórico versionado (prisma migrate)
├── src/
│   ├── main.ts                # Liga o servidor: lê a config, monta o Nest, sobe o pino
│   ├── app.module.ts          # Junta a plataforma e os módulos
│   ├── plataforma/            # Infraestrutura comum. NÃO conhece regra de negócio
│   │   ├── config/            # Configuração validada com Zod no boot (único lugar que lê process.env)
│   │   ├── banco/             # PrismaClient, transação, helpers de schema
│   │   ├── eventos/           # Barramento de eventos, outbox e pg-boss
│   │   ├── agendador/         # Tarefas agendadas (pg-boss), usadas pelos módulos
│   │   ├── http/              # Pipe Zod global, filtro de erro, envelope { data }, OpenAPI
│   │   ├── seguranca/         # Guards: admin, ERP (licença), público, limite de tentativas
│   │   └── logs/              # pino em JSON, com requisição, licença e versão do ERP
│   └── modulos/
│       └── {módulo}/          # identidade, catalogo, licenca, fiscal, backup, cobranca,
│           │                  # parceiros, comunicacao, auditoria, legado-erp
│           ├── index.ts       # API pública do módulo: a ÚNICA porta de entrada para os outros
│           ├── {módulo}.module.ts   # Módulo Nest: liga portas às implementações
│           ├── dominio/       # Entidades, valores e regras puras + erros de negócio com código
│           ├── aplicacao/     # Casos de uso, um arquivo por ação (conectar-erp.ts)
│           │   └── portas/    # Interfaces que a infra implementa (LicencaRepositorio)
│           ├── infra/         # Prisma, clientes externos, ouvintes de eventos, adaptador do legado
│           ├── http/          # Controllers do /v2 (painel e ERP) + schemas Zod de entrada e saída
│           └── testes/        # Testes do módulo (ver skill tdd §2)
├── .dependency-cruiser.cjs    # Regras de fronteira (quebram o build no CI)
└── vitest.config.ts
```

Porta **3002** (desenvolvimento e VPS) e processo PM2 **`api-nova`** ([acordo da plataforma](../docs/plataforma/ACORDO.md) D-03).

**Módulo novo** = uma pasta em `modulos/` com `index.ts`, `{módulo}.module.ts` e as quatro camadas, mais um schema próprio no `schema.prisma`. Pasta só nasce quando tem o primeiro arquivo.

**Nomes:** arquivos em `kebab-case` e em PT-BR, **por ação** (`conectar-erp.ts`, `renovar-licenca.ts`, `emitir-nfe.ts`). Classes em `PascalCase` com o mesmo nome (`ConectarErp`). Nada de `utils.ts` ou `helpers.ts` genéricos dentro de um módulo.

---

## 2. Camadas entre módulos

| Camada | Módulos | Pode chamar (pelo `index.ts`) |
|--------|---------|-------------------------------|
| **Base** | `identidade`, `catalogo` | Ninguém (só `plataforma/`) |
| **Núcleo** | `licenca` | Base |
| **Negócio** | `fiscal`, `backup`, `cobranca`, `parceiros` | Base e Núcleo |
| **Reação** | `comunicacao`, `auditoria` | Base, Núcleo e Negócio (para ler dados); reagem a eventos |
| **Fora** | `legado-erp` | O `index.ts` de qualquer módulo. **Ninguém** importa o `legado-erp` |

Regras:

1. **Um módulo só importa o `index.ts` de módulos de camada acima.** Nunca um arquivo interno (`modulos/licenca/dominio/...`) de outro módulo.
2. **Módulos da mesma camada não se chamam.** `cobranca` e `parceiros` conversam por evento (`PagamentoConfirmado` → `ComissaoApurada`).
3. **Para avisar quem está abaixo, publique um evento.** A `licenca` nunca chama a `cobranca`: ela reage a `PagamentoConfirmado`.
4. **Nenhuma consulta atravessa schemas.** O `fiscal` pergunta `licenca.obterDireitos(licencaId)`; ele não faz `prisma.licenca.findUnique`.
5. `plataforma/` não importa nada de `modulos/`.
6. O dependency-cruiser codifica as regras 1, 2, 4 (por pasta de Prisma) e 5. **Nunca** acrescente exceção nele sem ADR aprovada.

### 2.1. O `index.ts`

O `index.ts` exporta **só** o que outros módulos podem usar: funções de consulta (ex.: `obterDireitos`), tipos dessas respostas e os **tipos dos eventos** que o módulo publica. Não exporta entidade de domínio, repositório nem controller.

```ts
// modulos/licenca/index.ts
// Este arquivo é a "porta da frente" do módulo de licença.
// Outros módulos só podem importar o que estiver listado aqui.

// Tipo da resposta de obterDireitos: status, módulos liberados e cotas da licença.
export type { DireitosDaLicenca } from './aplicacao/obter-direitos'
// Serviço que outros módulos injetam para perguntar "o que esta licença pode fazer?".
export { ConsultaDeLicenca } from './aplicacao/consulta-de-licenca'
// Eventos que a licença publica; quem quiser reagir importa o tipo daqui.
export type { LicencaRenovada, LicencaStatusAlterado } from './dominio/eventos'
// O módulo Nest, para o app.module.ts registrar.
export { LicencaModule } from './licenca.module'
```

---

## 3. Camadas dentro de um módulo

```
http ──▶ aplicacao ──▶ dominio
           ▲
infra ─────┘ (implementa as portas de aplicacao/portas)
```

| Camada | Faz | **Não faz** |
|--------|-----|-------------|
| `dominio/` | Entidades e valores com as regras puras (status, carência, cálculo de franquia). Lança **erro de negócio com código** (`new ErroDeNegocio('LICENCA_REVOGADA', ...)`). Define os tipos dos eventos. | Importar NestJS, Prisma, Zod, `fetch`, `Date.now()` direto (recebe a data por parâmetro) |
| `aplicacao/` | Casos de uso: um arquivo e uma classe por ação, com um método `executar`. Orquestra domínio e portas, define o limite da transação e publica eventos. | Conhecer HTTP (`Request`, status), SQL, Prisma, SDK do Stripe |
| `aplicacao/portas/` | Interfaces (`LicencaRepositorio`, `AssinadorDeToken`, `GatewayDePagamento`). | Implementação |
| `infra/` | Implementa as portas: repositórios Prisma do **próprio** schema, clientes externos (Focus, Stripe, R2), ouvintes de eventos, adaptador de leitura das tabelas do legado (`infra/legado/`). | Regra de negócio; ler schema de outro módulo |
| `http/` | Controllers do `/v2`: rota, método, schema Zod de entrada e saída, segurança declarada, chamada **de um** caso de uso. | Regra de negócio, Prisma, montar o envelope à mão (a plataforma faz) |
| `testes/` | Testes do domínio (sem banco), da aplicação (portas em memória) e da infra (PostgreSQL real). | Depender de serviço externo real (Stripe, Focus, R2) |

```ts
// modulos/licenca/http/erp-conexao.controller.ts  (exemplo comentado)
@Controller('v2/erp/conexao')                    // rota base deste controller
export class ErpConexaoController {
  // O Nest "injeta" o caso de uso: o controller não cria nada sozinho.
  constructor(private readonly conectarErp: ConectarErp) {}

  @Post()
  @RotaDoErpSemToken()                           // segurança declarada AQUI, na rota (lição do achado B1)
  @LimiteDeTentativas({ porMinuto: 5 })          // protege contra adivinhar chaves (achado S1)
  @ZodResponse(ConexaoRespostaSchema)            // o formato da resposta vira documentação OpenAPI
  async conectar(@Body() corpo: ConexaoEntradaDto) {
    // O pipe Zod global já validou o corpo; aqui só entregamos ao caso de uso.
    return this.conectarErp.executar(corpo)      // a plataforma embrulha em { data } sozinha
  }
}
```

---

## 4. Dados: um schema por módulo

1. Cada tabela tem **um módulo dono** (tabela em `@/AGENT.md` §1). O model Prisma fica no schema do dono (`@@schema("licenca")`).
2. Só o `infra/` do dono lê ou grava as tabelas dele.
3. **Tabelas do legado (`public`):** enquanto o dono não migrou, um módulo novo que precisa daqueles dados lê por um **adaptador de leitura** em `infra/legado/`, que implementa uma porta da aplicação. Quando o dono migra, troca-se só esse arquivo.
4. **Gravar** em tabela `public` pelo sistema novo só acontece no módulo dono, durante a migração de dados daquele módulo, prevista numa spec aprovada (skill `strangler` §3).
5. O `schema.prisma` do `apps/api` **nunca** declara models do schema `public` para gravação. Mudar uma tabela do legado é assunto do legado (skill `migration` §4).
6. Dinheiro em centavos inteiros ou `Decimal`; nunca `Float` no Prisma.

---

## 5. Eventos e transações

- O evento é um **fato no passado**, com nome em PT-BR (`PagamentoConfirmado`, `LicencaRenovada`) e um tipo exportado pelo `index.ts` do módulo que publica.
- **Ouvinte síncrono** (`licenca`, `parceiros` em `PagamentoConfirmado`): roda **dentro da transação** de quem publicou. Se falhar, nada é gravado.
- **Ouvinte assíncrono** (`comunicacao`, `auditoria`): recebe pela **outbox** (pg-boss) **depois do commit**. Nenhum e-mail ou push sai de dentro de uma transação.
- O ouvinte fica em `infra/` do módulo que **reage** e chama um caso de uso do próprio módulo.
- Todo ouvinte é **idempotente**: receber o mesmo evento duas vezes não duplica efeito (use o id do evento ou do gateway).
- Uma requisição = um caso de uso = uma transação. O caso de uso abre a transação pela porta `UnidadeDeTrabalho` (`plataforma/banco/unidade-de-trabalho.ts`): `await this.unidadeDeTrabalho.executar(async () => { ... })`. Os repositórios usam a transação aberta sem recebê-la por parâmetro.
- Tarefa agendada é do módulo que tem o assunto (pg-boss garante execução única). Nunca uma tarefa para vários assuntos (o `features/cron` do legado é o contraexemplo).

---

## 6. Configuração, segurança e logs

- **Configuração:** só `plataforma/config/` lê `process.env`, valida com Zod no boot e exporta um objeto tipado. Segredo obrigatório em produção ausente → a API **não sobe** (chaves RSA da licença, `FISCAL_TOKENS_KEY`, segredo do JWT). Nunca gerar segredo "de reserva" nem imprimi-lo (achado S3).
- **Segurança por rota:** toda rota declara quem pode chamá-la **no próprio método**, com `@RotaDoAdmin()`, `@RotaDoErp()`, `@RotaDoErpLegada()` ou `@RotaPublica()` (`plataforma/seguranca`). O guard global nega por padrão e o boot falha se faltar a declaração.
- **Erros de negócio:** `ErroDeNegocio` mora em `plataforma/erros/erro-de-negocio.ts`, arquivo sem nenhum import e o **único** de fora que o `dominio/` pode importar. A tabela tipo → status HTTP fica em `plataforma/http/status-por-tipo.ts`. Rota de laboratório (`/debug`) não existe em produção.
- **ERP:** o guard da licença consulta `obterDireitos` (com cache curto) e recusa licença que não esteja ativa (achado S2). Credencial nunca vai na URL (achado S8). Chave de ativação de 128 bits gerada num lugar só (achado S1).
- **Tokens de uso único** (e-mail, senha): um por finalidade, salvo como **hash** (achado S10).
- **Logs:** pino em JSON, com identificador da requisição, licença e `X-ERP-Versao`. **Nunca** registre senha, token, chave de ativação, chave privada, CPF/CNPJ inteiro, XML fiscal ou corpo de webhook com dado de cartão.

---

## 7. Checklist rápido antes de criar um arquivo

1. Qual módulo é **dono** do assunto? (tabela do `@/AGENT.md` §1)
2. É **regra pura** (dominio), **ação** (aplicacao), **interface** (portas), **banco ou serviço externo** (infra), **rota** (http) ou **infraestrutura comum** (plataforma)?
3. O import que estou escrevendo respeita a §2 e a §3? Importo só `index.ts` de módulo acima?
4. Estou lendo uma tabela que não é do meu módulo? Então é `obterDireitos`-like pelo `index.ts`, ou adaptador do legado em `infra/legado/`.
5. Mexi no `schema.prisma`? Então tem migração (skill `migration`).
6. Toca rota que o ERP chama? Então há teste de contrato (skill `strangler`).
7. Existe teste para o comportamento novo, começando pelo domínio sem banco (skill `tdd`)?

---

## 8. Decisões pendentes (fechar na fase 0)

Lista viva. Ao fechar uma, mova para a seção certa e apague daqui.

- _(nenhuma: porta, transação, erros e decorators fechados no [acordo da plataforma](../docs/plataforma/ACORDO.md) e aplicados acima)_
