# ADR-001 — Substituição gradual (Strangler Fig) com adaptador para o ERP antigo

> *ADR* (*Architecture Decision Record*) é o registro de uma decisão que muda uma premissa do projeto: o contexto, o que foi decidido, as alternativas e como voltar atrás.

- **Status:** Aceita em 2026-11-25 (Plano de Refatoração)
- **Módulos afetados:** todos

## 1. Contexto

O code review de 24/11/2026 deu nota 5,2 de 10. Os problemas mais graves estão na base (licença insegura, banco sem migrações, assuntos acoplados pelo banco) e não se resolvem movendo arquivos. Ao mesmo tempo, o ERP desktop está instalado nas lojas, chama a API direto e **não atualiza junto** com este repositório: as rotas `/erp/*` e `/licenca/*` não podem mudar de formato.

## 2. Decisão

Reconstruir a plataforma **módulo por módulo** num sistema novo (`apps/api`) que roda ao lado do atual (`apps/server`). Um **nginx** na frente dos dois decide, rota por rota, quem responde. As rotas antigas do ERP passam a ser atendidas por um módulo adaptador (`legado-erp`) que traduz para os módulos novos, até nenhuma loja chamá-las.

Pré-requisitos antes de virar qualquer rota: `X-ERP-Versao` no ERP, testes de contrato gravados do sistema atual, aviso de versão mínima e migrações no banco do legado.

## 3. Alternativas consideradas

| Alternativa | Por que foi descartada |
|-------------|------------------------|
| Corrigir o legado ponto a ponto | A reorganização do branch `claude/wonderful-gates-97el7n` mostrou o limite: não dá para desfazer o acoplamento sem mudar comportamento |
| Reescrever tudo e trocar de uma vez ("big bang") | Produção parada ou trocada sem volta; exigiria todas as lojas atualizarem o ERP no mesmo dia |

## 4. Consequências

- **Aceitas:** durante meses existem dois sistemas no ar; um bug urgente pode precisar de correção nos dois; funcionalidade nova fica mais lenta; o adaptador é código extra; a infra ganha nginx e um segundo processo na VPS.
- **Mitigações:** legado congelado (só bug e segurança); toda funcionalidade nova nasce no sistema novo; adaptador só assume uma rota com os testes de contrato verdes; cobrança e fiscal migram por último.
- **Efeitos no Harness:** regras `@/rules/strangler-migration.md` e `@/rules/legacy-server.md`; skill `strangler`.

## 5. Como reverter

Por rota: devolver a rota ao legado no `infra/nginx/rotas.conf` (minutos, sem deploy). Pelo plano inteiro: parar de virar rotas; o que já migrou continua no ar e o legado segue atendendo o resto (risco R2).
