---
name: tdd
description: Desenvolvimento guiado por testes (red-green-refactor) na plataformaADM — Vitest no sistema novo (domínio sem banco, aplicação com portas em memória, infra com PostgreSQL real), node:test com o banco falso de test/apoio no legado. Transforma a tabela "Casos de teste" da spec em testes que falham antes do código. Use para qualquer código novo ou mudança de comportamento.
---

# Skill `tdd` — Red → Green → Refactor

> Caminhos com `@/` são relativos a `.agent/`.

## Princípio

Nenhuma linha de código de produção sem um teste falhando que a exija. As specs já trazem uma tabela **"Casos de teste"**: ela é o backlog de testes. Cada linha vira pelo menos um teste.

**Red → Green → Refactor** em português claro: (1) escreva um teste e veja ele **falhar**; (2) escreva o mínimo de código para ele **passar**; (3) **arrume** o código sem quebrar o teste.

---

## 1. Ciclo

1. **Listar** os casos da spec ativa (tabela "Casos de teste" + "Critérios de aceite" testáveis). Escolha o próximo caso: o mais simples que ainda não passa. Sem spec (trilha leve): o caso é o comportamento que o usuário pediu (no legado, o bug a corrigir).
2. **Red** — escreva **um** teste para esse caso. Rode e **confirme que falha pelo motivo certo** (asserção, não erro de import ou de sintaxe). Teste que passa de primeira é suspeito: revise.
   - **Erro de import não conta como Red.** Se o teste não chega a rodar porque o símbolo ainda não existe, crie antes o **esqueleto mínimo**: classe e método vazios, sem comportamento. Aí rode de novo e veja a falha por asserção.
   - Um teste por ciclo; no máximo, agrupe casos que exercitam **a mesma** linha de código (ex.: vários valores inválidos do mesmo campo, com `it.each`).
3. **Green** — escreva o **mínimo** de código para o teste passar.
4. **Refactor** — com tudo verde, melhore nomes, remova duplicação e ajuste às regras de arquitetura. Rode o arquivo de teste de novo.
5. Repita até esgotar a lista. Nos ciclos, rode só o teste do caso (ou o arquivo dele). No final, a verificação completa (§6), uma vez.

---

## 2. Sistema novo (`apps/api`, Vitest)

Comece **de dentro para fora**: domínio → aplicação → infra → http.

| Camada | Como testar | Banco? |
|--------|-------------|--------|
| `dominio/` | Chame a entidade ou função pura direto. Passe a data por parâmetro. | Não |
| `aplicacao/` | Instancie o caso de uso com **portas em memória** (`LicencaRepositorioEmMemoria`) e um publicador de eventos falso. Confira retorno, estado salvo e eventos publicados. | Não |
| `infra/` | Teste de integração: repositório Prisma contra um **PostgreSQL descartável** (contêiner ou banco criado para o teste), schema do módulo migrado. Cliente externo (Focus, Stripe, R2) com `fetch` simulado. | Sim, descartável |
| `http/` | Suba o módulo Nest em memória (`Test.createTestingModule`) e chame a rota: status, envelope `{ data }`/`{ erro }`, segurança (`401`/`403`), `422`. | Opcional |
| `legado-erp/` | **Teste de contrato:** a requisição gravada do sistema atual, enviada ao adaptador, devolve a resposta gravada (skill `strangler` §2). | Conforme o módulo |

- **Onde:** `apps/api/src/modulos/{módulo}/testes/`, com nome `<assunto>.test.ts` (ex.: `conectar-erp.test.ts`).
- **Como rodar** (os nomes exatos dos scripts ficam no `package.json` de `apps/api`, criado na fase 0):
  ```bash
  npx vitest run apps/api/src/modulos/licenca/testes/conectar-erp.test.ts   # um arquivo
  npx vitest run -t "licença revogada"                                       # casos pelo nome
  npm test --workspace=apps/api                                              # tudo (só na §6)
  ```
- **Portas em memória** ficam em `testes/` do módulo e implementam a mesma interface da porta. Não use biblioteca de mock para o que é porta: escreva a versão em memória (ela vira documentação do contrato da porta).
- **Obrigatórios:** todo caso de uso novo nasce com teste da aplicação; toda rota com teste de segurança; toda rota que substitui uma antiga com teste de contrato.

```ts
// modulos/licenca/testes/conectar-erp.test.ts  (exemplo comentado)
import { describe, it, expect } from 'vitest'
import { ConectarErp } from '../aplicacao/conectar-erp'
import { LicencaRepositorioEmMemoria } from './licenca-repositorio-em-memoria'
import { AssinadorFalso } from './assinador-falso'
import { umaLicenca } from './fabricas'   // cria uma licença válida com dados fictícios

describe('ConectarErp', () => {
  it('recusa a conexão quando a licença está revogada', async () => {
    // Arrange (preparar): um "banco" em memória com uma licença revogada
    const licencas = new LicencaRepositorioEmMemoria([umaLicenca({ status: 'REVOGADA', chave: 'CHAVE-TESTE' })])
    const casoDeUso = new ConectarErp(licencas, new AssinadorFalso())

    // Act + Assert (agir e conferir): conectar deve falhar com o código de negócio certo
    await expect(casoDeUso.executar({ chave: 'CHAVE-TESTE', hwid: 'hwid-1' }))
      .rejects.toMatchObject({ codigo: 'LICENCA_REVOGADA' })
  })
})
```

---

## 3. Legado (`apps/server`, `node:test`)

- **Onde:** `apps/server/test/<assunto>/<nome>.test.ts`.
- **Banco falso:** o `test/apoio/setup.ts` instala `prismaFalso` em `globalThis.prisma` **antes** de qualquer import e **apaga o `DATABASE_URL`**: nenhum teste do legado encosta num PostgreSQL. Use `tabelas` e `reiniciarBanco()` de `test/apoio/prisma-falso.ts`; chame `reiniciarBanco()` no `beforeEach`.
- **Método do Prisma que não existe no banco falso** estoura `TypeError` de propósito: acrescente só a operação que o código precisa em `prisma-falso.ts` (arquivo de apoio, segue sem parar).
- **Serviços externos:** use `test/apoio/fetch-falso.ts` para simular Focus, Resend e afins. Nunca chave real.
- **Como rodar:**
  ```bash
  npm test --workspace=apps/server                                       # tudo (só na §6)
  ```
  ```bash
  cd apps/server && node --import tsx --import ./test/apoio/setup.ts --test test/licenca/licenca-troca-servidor.test.ts   # um arquivo
  ```
  O `--import ./test/apoio/setup.ts` é obrigatório: sem ele, o teste tentaria um banco de verdade.

```ts
// Exemplo comentado de teste no legado (o serviço também manda um e-mail pelo Resend:
// simule o fetch com test/apoio/fetch-falso.ts antes, ou o teste falha ao enviar)
import { describe, it, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { reiniciarBanco, tabelas } from '../apoio/prisma-falso'
import { ErpUsuarioService } from '../../src/features/erp/erp-usuario.service'

describe('confirmação de troca de e-mail', () => {
  // Cada teste começa com o "banco" em memória vazio.
  beforeEach(() => reiniciarBanco())

  it('troca o e-mail quando o token do link é válido', async () => {
    // Arrange: um cliente fictício com um pedido de troca pendente, que vence amanhã
    const amanha = new Date(Date.now() + 24 * 60 * 60 * 1000)
    tabelas.cliente.push({
      id: 'cli-1', email: 'antigo@example.com',
      emailPendente: 'novo@example.com', tokenEmail: 'tok-1', tokenEmailExpiraEm: amanha,
    })
    const servico = new ErpUsuarioService(/* dependências que o construtor pedir */)

    // Act: confirma como a página /confirmar-email confirmaria
    await servico.confirmarEmail('tok-1')

    // Assert: o e-mail mudou no "banco"
    assert.equal(tabelas.cliente[0].email, 'novo@example.com')
  })
})
```

---

## 4. Painel (`apps/web`)

O painel ainda não tem suíte de testes. Lógica não trivial (formatar dinheiro, montar filtros, decidir mensagem por `erro.codigo`) vai para **função pura** em `lib/` ou no `_components` da tela, e a escolha da ferramenta de teste é decisão de spec (pergunte antes de instalar). Sem ferramenta, a verificação do painel é `tsc --noEmit` + skill `verify`.

---

## 5. O que é um bom teste aqui

- Testa **comportamento** (entrada → saída/efeito/evento), não detalhe interno.
- Um motivo para falhar. Nome diz o caso: `it('<faz o quê> quando <condição>')`.
- Independente: não depende de ordem nem de outro teste.
- Sem `sleep` nem relógio real: passe a data por parâmetro ou use o relógio falso do Vitest (`vi.useFakeTimers`).
- Dinheiro: confira **o valor exato em centavos** (`4990`), não "aproximadamente".
- Dados fictícios (e-mail `@example.com`, CNPJ de teste); nunca dado de cliente real.

### 5.1. Armadilhas conhecidas

Esta lista cresce a partir de `@/docs/*/learn/` quando um aprendizado vira padrão (`@/rules/session-learnings.md` §4).

- **Legado sem checagem de tipos:** o teste pode passar e o `tsc` falhar. Rode `npx tsc --noEmit -p apps/server/tsconfig.json` na §6.
- **Teste do legado que tenta conectar no PostgreSQL:** o `--import ./test/apoio/setup.ts` ficou de fora.
- **Ouvinte assíncrono testado dentro da transação:** no sistema novo, e-mail e push só saem depois do commit; teste o ouvinte separado, recebendo o evento.
- **Evento recebido duas vezes:** todo ouvinte precisa de teste de idempotência.
- **Teste de integração sobrando dados:** cada teste cria o que precisa e limpa o schema do módulo (ou usa transação revertida).

---

## 6. Checklist de saída (verificação completa)

Rode **uma vez**, depois da **última** mudança de código. A revisão (`code-review`) reaproveita esta saída; só rode de novo se o código mudou depois.

**Sistema novo** (`apps/api`):
- [ ] Testes do workspace — tudo passando
- [ ] `tsc --noEmit` — sem erro de tipo (`strict: true`)
- [ ] Checagem de fronteiras (dependency-cruiser) — zero violações
- [ ] Mexeu no `schema.prisma`: `prisma migrate status`/`diff` sem pendência (skill `migration`)

**Legado** (`apps/server`):
- [ ] `npm test --workspace=apps/server` — tudo passando
- [ ] `npx tsc --noEmit -p apps/server/tsconfig.json` — sem erro **novo** (compare com o `main`)

**Painel** (`apps/web`):
- [ ] `npx next typegen` (dentro de `apps/web/`) e `npx tsc --noEmit -p apps/web/tsconfig.json` — sem erro novo
- [ ] `npm run lint --workspace=apps/web` — se o lint já estiver funcionando (achado B4)

**Geral:**
- [ ] Todos os casos da tabela "Casos de teste" da spec têm teste correspondente
- [ ] Nenhum teste foi pulado (`skip`, `todo`) ou removido para "ficar verde"
- [ ] Mudou rota que o ERP chama? Testes de contrato verdes
