# ADR-005 — Docker para o sistema novo: avaliar depois que o legado sair

- **Status:** Proposta (2026-12-01) — decisão de **adiar**, tomada pelo usuário; a adoção será decidida na fase 7
- **Módulos afetados:** `plataforma` (infraestrutura de produção)

## 1. Contexto

O plano (§4.1 e riscos) prevê os dois sistemas na mesma VPS, com o PM2 rodando o legado (`api`), o painel (`web`) e o sistema novo (`api-nova`), e um nginx decidindo rota por rota. Ao tratar o crescimento do log do PM2 (PLAT-08), o usuário perguntou se não seria melhor rodar o sistema novo em **Docker**.

Docker traz: build reproduzível (a mesma versão do Node no CI, no desenvolvimento e na VPS), volta para a versão anterior trocando a imagem, e limite de tamanho de log nativo (`max-size`). Custa: uma ferramenta nova na VPS para um time que está começando, dois jeitos de rodar processos durante toda a migração (PM2 para o legado e o painel, Docker para o novo) e uma revisão da PLAT-11 e do deploy.

## 2. Decisão

- **Agora:** o `apps/api` roda no PM2 (PLAT-11), com `pm2-logrotate` para o tamanho do log.
- **Na fase 7** (legado desligado, um sistema só): avaliar Docker para o `apps/api` e o painel juntos, com um jeito só de rodar tudo. A avaliação vira uma spec com Dockerfile, compose, deploy e volta.

## 3. Alternativas consideradas

| Alternativa | Por que não agora |
|-------------|-------------------|
| Docker só para o `apps/api` já na fase 0 | Dois jeitos de rodar na VPS durante meses; mais coisas para o time aprender no meio da migração |
| Docker para tudo já | Mudança grande de infraestrutura no meio da migração, antes da primeira virada |

## 4. Consequências

- **Aceitas:** o problema do log se resolve com `pm2-logrotate`; a versão do Node na VPS continua sendo conferida à mão (o `engines` do `apps/api` pede `>=22.12.0`).
- **Efeitos:** a PLAT-11 ganhou uma nota de revisão apontando para esta ADR.

## 5. Como reverter

Se a fase 7 decidir não usar Docker, esta ADR é marcada como "Rejeitada" e nada muda. Se decidir usar, uma spec nova troca o PM2 pelo Docker.
