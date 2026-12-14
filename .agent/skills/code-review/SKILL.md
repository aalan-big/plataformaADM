---
name: code-review
description: Revisão de código da plataformaADM baseada no Plano de Refatoração (fronteiras do monólito modular, eventos e transação), no contrato com o ERP, na segurança da licença, nas regras fiscais e de cobrança, em SOLID, YAGNI, DRY, KISS e nas convenções de NestJS, Prisma, Next.js e TypeScript. Produz achados classificados por severidade com arquivo e linha. Use antes de concluir uma spec, na versão curta ao fim da trilha leve e quando o usuário pedir revisão.
---

# Skill `code-review`

> Caminhos com `@/` são relativos a `.agent/`.

## 0. Escopo e postura

- **O que revisar:** o diff da tarefa (`git diff` + `git diff --staged` + arquivos novos em `git status`). Se o usuário indicar um alvo (branch, arquivo, PR), revise esse alvo.
- **Contra o quê:** a spec ativa, `@/rules/*`, o plano (`@/docs/_arquitetura/`) e esta checklist.
- **Postura:** revisor sênior, direto e específico, **e didático**: o usuário é iniciante. Cada achado aponta `arquivo:linha`, explica o **problema concreto** (o que quebra, para quem, em que cenário), **por que** isso é um problema e sugere a correção com um exemplo comentado. Nada de "considere talvez...", nem elogio genérico.
- **Não invente achado.** Se não souber se algo é um problema, verifique (leia o código chamado, rode o teste). Se ainda assim for incerto, classifique como `pergunta`.
- Revisão de código próprio exige o mesmo rigor: releia o diff como se fosse de outra pessoa.
- **Revisão curta** (trilha leve, `@/AGENT.md` §3.2): só §2.1, §2.3 e, se o diff tocar rota do ERP, §2.4, sobre o diff. Saída no formato da §3, só com as seções que têm achados. Se a revisão achar algo da trilha completa (rota nova, tabela, contrato, código de outro módulo), diga isso e pare.

## 1. Severidades

| Severidade | Significado | Bloqueia conclusão da spec? |
|------------|-------------|-----------------------------|
| 🔴 **bloqueante** | Bug, falha de segurança, licença/cobrança/nota errada, perda de dados, contrato do ERP quebrado, violação de fronteira entre módulos, critério de aceite não atendido | Sim |
| 🟠 **importante** | Problema de design ou manutenção que vai custar caro logo (camada errada, duplicação real de regra, teste faltando para caso da spec) | Sim, salvo acordo explícito com o usuário |
| 🟡 **sugestão** | Legibilidade, nome, simplificação | Não |
| ❔ **pergunta** | Dúvida que precisa do usuário ou da spec para decidir | Depende da resposta |

## 2. Ordem da revisão (do mais caro ao mais barato)

### 2.1. Correção e aderência à spec

- [ ] Faz o que a spec pede, e **só** isso? Algo fora do escopo foi implementado?
- [ ] Critérios de aceite e casos de teste da spec cobertos?
- [ ] Casos de borda: vazio, nulo, zero, limites, duplicidade, duas chamadas ao mesmo tempo (vagas de sessão, webhook repetido), falha de rede no Stripe/Asaas/Focus/R2, processo reiniciado no meio.
- [ ] Erros tratados no lugar certo, sem engolir exceção (`catch {}` vazio, `catch (e) { console.log(e) }`).
- [ ] **Dinheiro:** centavos inteiros ou `Decimal`, nunca soma de `number` com casas; arredonda em **um** lugar; valor conferido no teste.
- [ ] **Legado:** é bug ou segurança? Funcionalidade nova no `apps/server` é 🔴 (`@/rules/legacy-server.md`).

### 2.2. Fronteiras do monólito modular — sempre que o diff tocar `apps/api`

- [ ] Arquivo no **módulo dono** e na **camada** certa (`dominio`, `aplicacao`, `portas`, `infra`, `http`).
- [ ] Import de outro módulo só pelo `index.ts` e só de camada **acima** (Base → Núcleo → Negócio → Reação). Import de arquivo interno de outro módulo é 🔴.
- [ ] Nenhuma consulta Prisma a tabela/schema de outro módulo (o caso clássico: fiscal lendo `licenca`). É 🔴.
- [ ] `dominio/` sem NestJS, Prisma, Zod, `fetch` ou `new Date()` solto.
- [ ] Controller sem regra de negócio e sem Prisma; chama **um** caso de uso.
- [ ] `process.env` só em `plataforma/config`.
- [ ] Nova exceção no dependency-cruiser sem ADR é 🔴.

### 2.3. Segurança (achados do code review como guia)

- [ ] Segurança **declarada em cada rota** (admin, ERP, pública); guard de classe não esconde `@Public()` (B1).
- [ ] Rota do ERP confere a licença **ativa** (não só a assinatura do token) (S2).
- [ ] Chave de ativação, token, senha nunca na URL (S8) nem em log; chave de ativação forte, gerada num lugar só (S1).
- [ ] Segredo obrigatório não tem valor "de reserva" e nunca é impresso (S3); `FISCAL_TOKENS_KEY` obrigatória em produção (S10).
- [ ] Login e conexão com limite de tentativas próprio (S6); cookie `secure` em produção (S5).
- [ ] Nada de rota de laboratório ou exclusão definitiva sem auditoria (S4).
- [ ] Token de uso único: um por finalidade, salvo como hash (S10).
- [ ] Webhook (Stripe, Asaas) com assinatura verificada **e** idempotente.
- [ ] Resposta sem hash de senha, token, chave completa, segredo fiscal ou dado de outro cliente.
- [ ] Painel: nada sensível fora do cookie `httpOnly`; sem `dangerouslySetInnerHTML` com dado da API.
- [ ] Dependência nova com versão fixa (sem `^`/`"*"`) (S7).

### 2.4. Contrato e eventos

- [ ] Rota antiga do ERP (`/erp/*`, `/licenca/*`) com **mesmo** caminho, status e corpo; teste de contrato verde (`@/rules/api-contract.md` §8).
- [ ] `/v2`: `{ data }` no sucesso, `{ erro: { codigo, mensagem, detalhes } }` no erro, códigos estáveis, schemas Zod de entrada e saída, `packages/contratos` regenerado.
- [ ] Pagamento + renovação + comissão na **mesma transação**; e-mail e push só por evento **depois** do commit (B2).
- [ ] Ouvinte de evento idempotente; ouvinte assíncrono fora da transação.
- [ ] Mexeu no `schema.prisma`? Há migração revisada (skill `migration`) no schema do módulo dono.

### 2.5. Design e princípios

- [ ] **YAGNI:** nada "para o futuro" (parâmetro sem uso, porta sem segunda implementação além do teste, flag sem consumidor).
- [ ] **DRY (de verdade):** duplicação de **regra** é problema; duas linhas parecidas, não.
- [ ] **KISS:** função longa demais (> ~40 linhas), componente > ~300 linhas ou aninhamento profundo → separar (o `DispositivoService` de 1.165 linhas e o modal de 1.802 são os contraexemplos).
- [ ] **Responsabilidade única:** um caso de uso = uma ação descritível em uma frase.
- [ ] Nomes em PT-BR que revelam intenção, por ação (`renovar-licenca.ts`, não `licenca-utils.ts`).
- [ ] Sem número ou texto "mágico" repetido: constante com nome.

### 2.6. Convenções profissionais

**TypeScript / NestJS (sistema novo)**
- [ ] `strict` sem `any` sem justificativa; sem `!` para calar o compilador.
- [ ] Logger pino; sem `console.log`; log sem dado sensível.
- [ ] Erro de negócio com código (`ErroDeNegocio`), nunca `throw new Error('texto')` solto na regra.

**Legado**
- [ ] Segue o estilo do arquivo vizinho (inclusive formato de resposta); correção aplicada nas rotas duplicadas.
- [ ] `tsc --noEmit` sem erro novo.

**Next.js (painel)**
- [ ] Usa a API do Next **desta versão** (guia em `node_modules/next/dist/docs/`); `proxy.ts`, não `middleware.ts`.
- [ ] Server Component por padrão; `'use client'` só onde precisa.
- [ ] Página pública nova está em `ROTAS_PUBLICAS`.
- [ ] Tipos do contrato ou de `packages/schemas`, não interface local duplicada.
- [ ] Estados de carregando, vazio e erro tratados; erro decidido por status/`codigo`.

**Geral**
- [ ] **Comentários para iniciante** (`AGENT.md` §7): código novo explica o que faz e por quê, em PT-BR simples.
- [ ] Sem código morto, `console.log` de depuração, `TODO` sem dono, arquivo temporário esquecido.

### 2.7. Testes

- [ ] Cada caso da spec tem teste; o teste falharia sem o código novo.
- [ ] Domínio testado sem banco; caso de uso com portas em memória; rota com teste de segurança.
- [ ] Rota antiga substituída tem teste de contrato.
- [ ] Sem `skip`/`todo` para "passar"; sem teste dependendo de ordem, relógio real ou rede.
- [ ] Legado: `--import ./test/apoio/setup.ts` (nenhum teste toca PostgreSQL real).

## 3. Formato da saída

```markdown
## Revisão — <escopo> (<spec>)

**Veredito:** ✅ aprovado | ⚠️ aprovado com ressalvas | ❌ mudanças necessárias

### 🔴 Bloqueantes
1. `apps/api/src/modulos/fiscal/infra/cota-prisma.repositorio.ts:42` — consulta `prisma.licenca.findUnique` direto.
   **Problema:** o fiscal passa a depender da tabela da licença; quando a licença mudar de schema, a emissão quebra (é o acoplamento que o plano quer acabar).
   **Correção:** perguntar ao módulo dono pelo `index.ts`:
   ```ts
   // O fiscal só pergunta "o que esta licença pode fazer?"; quem sabe a resposta é a licença
   const direitos = await this.consultaDeLicenca.obterDireitos(licencaId)
   ```

### 🟠 Importantes
...
### 🟡 Sugestões
...
### ❔ Perguntas
...

**Verificações executadas:** `npm test --workspace=apps/api` (48 passaram), `tsc --noEmit` (ok), fronteiras (0 violações)
```

Seções vazias são omitidas. Se não houver achados, diga isso e liste o que foi verificado.

## 4. Depois da revisão

- Corrija os bloqueantes e importantes (ou peça ao usuário para decidir sobre os que exigem escolha).
- Revise de novo **só o diff das correções**, rodando os testes dos arquivos corrigidos. A suíte completa roda uma vez, ao fim das correções.
- Achado recorrente entre sessões → candidato a aprendizado (`@/rules/session-learnings.md`) ou a regra nova (proponha ao usuário).
