---
name: strangler
description: Passo a passo para migrar um módulo (ou uma rota) do legado apps/server para o sistema novo apps/api, seguindo o Plano de Refatoração — conferir fase e portões, gravar os testes de contrato das rotas antigas, construir o módulo e o adaptador legado-erp, preparar a virada no nginx e o roteiro de volta, acompanhar a semana de observação e remover o código do legado. Use em toda tarefa de migração de módulo, de teste de contrato ou do módulo legado-erp.
---

# Skill `strangler` — migrar um módulo sem tirar a produção do ar

> Caminhos com `@/` são relativos a `.agent/`. Regras: `@/rules/strangler-migration.md`. Plano: `@/docs/_arquitetura/README.md` §3.
>
> **Strangler Fig** ("figueira estranguladora") é a planta que cresce em volta de uma árvore até substituí-la. Aqui, o sistema novo cresce em volta do legado, rota por rota, até o legado poder ser removido.

## 0. Antes de começar

1. Leia `@/docs/_arquitetura/SUMMARY.md` e diga ao usuário: fase atual, se o portão necessário foi atravessado e se o módulo pedido é o da vez.
   - Módulo fora de ordem ou portão fechado → **pare e pergunte** (pular fase exige ADR).
2. Leia `@/docs/{módulo}/README.md` (tabelas, rotas, eventos, código atual) e o contrato do assunto em `docs/erp-*.md`.
3. Esta skill é sempre **trilha completa** (skill `doc`), normalmente uma **série** de specs (skill `spec` §2.4).

## 1. Inventário do assunto no legado

Monte, no `ACORDO.md` do módulo ou na spec, a tabela do que existe hoje:

```bash
# Rotas que o legado expõe para o assunto (ex.: backup)
grep -rn "@Controller(\|@Get(\|@Post(\|@Put(\|@Patch(\|@Delete(" apps/server/src/features/backup apps/server/src/features/erp/erp-backup.controller.ts
```
```bash
# Quem lê ou grava as tabelas do assunto fora do módulo (acoplamento pelo banco)
grep -rn "prisma\.backup\b\|backupRepository" apps/server/src packages/database/src
```

| Item | O que levantar |
|------|----------------|
| Rotas | Método, caminho, quem chama (ERP, painel, público, webhook), segurança, formato de resposta e de erro |
| Duplicadas | Mesma lógica em `/erp/*` e `/licenca/*` |
| Tabelas | As do módulo (dono) e as de outros módulos que ele lê |
| Quem mais usa as tabelas dele | Outros `features/`, `features/cron`, `scripts/` |
| Tarefas agendadas | Trechos do `features/cron` que são do assunto |
| E-mails e push | Onde o assunto envia (vão virar eventos para `comunicacao`) |
| Achados do code review | Códigos S/B ligados ao assunto (a migração deve resolvê-los) |

## 2. Testes de contrato das rotas antigas

O **teste de contrato** prova que o sistema novo responde **igual** ao legado para o ERP e o painel. Sem ele verde, a rota **não vira** (risco R1).

1. **Gravar:** para cada rota antiga do assunto, salve pares requisição → resposta **reais do sistema atual** (status, cabeçalhos relevantes e corpo), cobrindo sucesso e cada erro que o ERP trata. Fonte: execução do legado num ambiente local ou de homologação, nunca produção pelo agente.
   - Troque dados pessoais por fictícios **mantendo o formato** (mesmo tamanho de chave, mesmo tipo de data).
   - Campos que mudam a cada chamada (datas, ids, tokens) são marcados como "qualquer valor do mesmo tipo", não comparados literalmente.
2. **Guardar:** em `apps/api/src/modulos/legado-erp/testes/contrato/<assunto>/` (um arquivo por rota e cenário).
3. **Validar a gravação contra o legado** antes de usar no sistema novo: o mesmo teste rodado contra o legado tem de passar. Teste que nem o legado passa é gravação errada.
4. **Rodar contra o adaptador** (§4) até tudo ficar verde.

```ts
// legado-erp/testes/contrato/backup/post-erp-backup-iniciar.test.ts  (exemplo comentado)
import { describe, it, expect } from 'vitest'
import gravacao from './post-erp-backup-iniciar.sucesso.json'   // requisição e resposta gravadas do legado
import { chamarAdaptador } from '../../apoio/chamar-adaptador'   // sobe o legado-erp em memória e chama a rota

describe('contrato: POST /erp/backup/iniciar', () => {
  it('responde igual ao legado no caso de sucesso', async () => {
    // Envia exatamente a requisição que o ERP antigo enviava
    const resposta = await chamarAdaptador(gravacao.requisicao)
    // Status e corpo precisam bater; campos variáveis só precisam ter o mesmo tipo
    expect(resposta.status).toBe(gravacao.resposta.status)
    expect(resposta.corpo).toMatchObject(gravacao.resposta.corpoComCoringas)
  })
})
```

## 3. Construir o módulo no sistema novo

Siga `@/rules/backend-architecture.md` e a skill `tdd`, **de dentro para fora**:

1. **Domínio:** as regras do assunto, sem banco. Traga a regra que já funciona no legado (leia o código e os testes antigos) em vez de reinventar; corrija os achados do code review.
2. **Aplicação:** um caso de uso por ação, portas para banco e serviços externos, eventos publicados.
3. **Infra:**
   - Repositório Prisma no **schema do módulo** (skill `migration`).
   - **Dados que hoje estão no `public`:** decida com o usuário, na spec, entre (a) migração de dados que copia do `public` para o schema do módulo no momento da virada, ou (b) ler por um adaptador em `infra/legado/` até a virada. Registre como voltar atrás.
   - Dados de módulos que **ainda não migraram:** só por adaptador de leitura em `infra/legado/`, implementando uma porta.
   - Clientes externos (R2, Focus, Stripe): reaproveite os mappers do legado com teste.
4. **HTTP:** rotas `/v2` com schemas Zod (`@/rules/api-contract.md`).
5. **Tarefas agendadas e e-mails** do assunto saem do `features/cron` e dos envios diretos: viram tarefa do módulo (pg-boss) e eventos para `comunicacao`.

## 4. Adaptador `legado-erp`

O `legado-erp` atende as rotas **antigas** (`/erp/*`, `/licenca/*`) traduzindo para os casos de uso novos.

- Um controller por grupo de rotas antigas, com o **mesmo caminho, método e segurança** do legado.
- Ele chama o módulo novo **só pelo `index.ts`** e monta a resposta **no formato antigo** (inclusive os formatos estranhos: `{ msg, data }`, erro em `mensagem`...). Não "conserte" o formato.
- Sem regra de negócio: se precisar decidir algo, a decisão é do módulo, exposta no `index.ts`.
- Rotas duplicadas (`/licenca/x` e `/erp/x`) apontam para o mesmo tradutor.
- Teste de contrato verde para **cada** rota antiga antes da §5.

## 5. Preparar a virada (o usuário executa)

O agente **prepara**; o usuário **decide e aplica** em produção (`@/AGENT.md` §6.3).

1. Diff do `infra/nginx/rotas.conf` mudando só as rotas do módulo para o `apps/api`.
2. **Roteiro de volta** escrito: a linha exata a reverter e quanto tempo leva.
3. Checklist pré-virada para o usuário:
   - [ ] Testes de contrato do módulo verdes no CI
   - [ ] Migrações do módulo aplicadas (`prisma migrate deploy`) e backup do banco feito
   - [ ] Logs do sistema novo com requisição, licença e `X-ERP-Versao`
   - [ ] Medição da semana anterior no legado (5xx e p95 por rota) guardada para comparar
   - [ ] Nenhum outro módulo de risco alto virando na mesma janela
4. Registre a virada em `@/docs/_arquitetura/SUMMARY.md` quando o usuário confirmar que aplicou.

## 6. Observar e remover o legado

1. **Uma semana** no mínimo, comparando com o legado: erros 5xx, p95, chamadas por versão do ERP. Pare a migração se aparecer um sinal da `@/rules/strangler-migration.md` §5.
2. Algo errado → o usuário devolve as rotas no nginx; o agente registra a causa em `learn/` e escreve o teste que a reproduz antes de tentar de novo.
3. Estável → spec separada para **remover do legado**: controllers, services, trechos do `features/cron`, repositórios em `packages/database` e telas/rotas `/api` do painel que só serviam ao assunto. Antes de apagar, `grep` por quem ainda importa cada arquivo. O `schema.prisma` do legado só perde os models depois que nenhum código antigo os usa.

## 7. Fechar o módulo

- [ ] Definição de pronto (`@/rules/strangler-migration.md` §4) inteira marcada, com evidência
- [ ] `@/docs/{módulo}/SUMMARY.md` e `CHANGELOG.md` atualizados (skill `doc` §7)
- [ ] `@/docs/_arquitetura/SUMMARY.md` reescrito: módulo pronto, rotas viradas, próxima fase
- [ ] Proposta ao time de atualizar o `README.md` do módulo (o código mudou de lugar)
- [ ] Aprendizados da migração em `@/docs/_arquitetura/learn/` (o que serve para os próximos módulos)

## 8. Relatório ao usuário

```markdown
### Migração — <módulo> (fase N)
- Situação: construído | contratos verdes | pronto para virar | virado em AAAA-MM-DD | legado removido
- Rotas antigas cobertas por teste de contrato: N de M (lista das que faltam)
- Rotas /v2 novas: <lista>
- Dados: <como os dados do public chegam ao schema do módulo>
- Virada: <diff do rotas.conf> · Volta: <linha a reverter>
- Achados do code review resolvidos: S1, B2...
- Não verificado: <o que e por quê>
```
