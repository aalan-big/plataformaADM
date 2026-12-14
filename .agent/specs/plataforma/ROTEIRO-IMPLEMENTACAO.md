# Roteiro de implementação — Plataforma (fase 0)

> Skill `spec` §2.7. Ordem, pontos de atenção e "pronto quando" de cada passo. A série do backup ([roteiro](../backup/ROTEIRO-IMPLEMENTACAO.md)) começa quando o bloco 1 estiver pronto.

## 1. Passos

| # | Spec | Módulo (skill `doc`) | Lugar | Depende de | Skills |
|---|------|----------------------|-------|------------|--------|
| 1 | PLAT-01 | `plataforma` | Sistema novo | — | `tdd` |
| 2 | PLAT-02 | `plataforma` | Sistema novo | 1 | `tdd` |
| 3 | PLAT-03 | `plataforma` | Sistema novo | 2 | `tdd` |
| 4 | PLAT-04 | `plataforma` | Sistema novo | 3 | `tdd` |
| 5 | PLAT-05 | `plataforma` | Sistema novo | 2 | `tdd` |
| 6 | PLAT-07 | `plataforma` | Sistema novo (testes) | 2 | `tdd`, `strangler` §2 |
| 7 | PLAT-06 | `plataforma` | Sistema novo + CI | 1–5 | `tdd` |
| 8 | PLAT-08 | `plataforma` | Legado + infra | — | `tdd` (legado) |
| 9 | PLAT-09 | `plataforma` | Legado | 8 | `tdd` (legado) |
| 10 | PLAT-10 | `plataforma` | Legado (Prisma) | LIC-05 no `main` | `migration` |
| 11 | PLAT-11 | `plataforma` | Infra | 7, 10 | `verify` |

Os passos 8 a 10 podem ser feitos em paralelo ao bloco 1, em outra sessão.

## 2. Pontos de atenção por passo

1. **PLAT-01** — confirmar que `npm install` na raiz instala o novo workspace sem mexer nas versões do legado no `package-lock.json` (o diff do lock deve só acrescentar). **Pronto quando:** 12 casos passam e `node dist/main.js` sobe na 3002.
2. **PLAT-02** — o `prisma db push` do banco descartável roda com `DATABASE_URL` **e** `DIRECT_URL` (armadilha do `prisma.config.ts`). **Pronto quando:** 7 casos passam e o banco `teste_api_*` some no fim.
3. **PLAT-03** — conferir que nenhum código chama `z.config`. **Pronto quando:** 17 casos passam e o `openapi.json` só tem `/v2`.
4. **PLAT-04** — testar o ataque de troca de algoritmo (RS256 → HS256). **Pronto quando:** 15 casos passam e o boot falha com rota sem carimbo.
5. **PLAT-05** — ler a documentação do pg-boss 12.38.2 instalado antes de escrever (`createQueue`, `schedule`, `unschedule`, `work`). **Pronto quando:** 6 casos passam sem conexão aberta no fim.
6. **PLAT-07** — as chaves de teste são definidas **antes** de importar qualquer arquivo do legado. **Pronto quando:** 11 casos passam.
7. **PLAT-06** — rodar o workflow numa branch e ver verde no GitHub. **Pronto quando:** 10 casos passam e o CI fica verde.
8. **PLAT-08** — nenhuma resposta do legado pode mudar: rodar a suíte inteira do legado. **Pronto quando:** 7 casos passam.
9. **PLAT-09** — desligado sem `ERP_VERSAO_MINIMA`. **Pronto quando:** 6 casos passam.
10. **PLAT-10** — só começa com a LIC-05 no `main`. Pergunta antes de implementar: confirmar com o usuário a data em que ele roda o roteiro §6.4 em produção. **Pronto quando:** 4 casos passam no banco descartável.
11. **PLAT-11** — resolver P-01 (proxy da VPS) antes. **Pronto quando:** os 3 ensaios da §10 passam num nginx de teste.

## 3. Verificação final da série (skill `verify`)

| Fluxo | Resultado esperado |
|-------|--------------------|
| `node dist/main.js` sem `JWT_SECRET` | Sai com código 1 e cita o nome da variável |
| `GET /v2/saude` pelo nginx de teste | `{ data: { status: "ok", banco: "ok" } }` vindo da 3002 |
| `GET /erp/backup/status` pelo nginx de teste | Vai para a 3001 (legado) |
| Chamada ao legado com `X-ERP-Versao: 1.0.0` e mínima `2.0.0` | 426 `ERP_DESATUALIZADO` |
| Relatório de chamadas sobre o log gerado nos passos acima | Mostra as rotas, os status e a versão `1.0.0` |
| CI no GitHub | Verde |

## 4. Virada e volta

Esta série **não** vira rota de módulo. O único roteamento novo é `/v2/` → `api_nova`, que não existe no legado (sem volta necessária: tirar o bloco devolve 404, como hoje).

## 5. Portão A

Fecha quando: PLAT-08 em produção **e** o ERP mandando `X-ERP-Versao` (P-03, time do ERP); PLAT-09 em produção; PLAT-10 aplicada em produção; PLAT-07 pronta e as gravações do módulo que vai virar ([ADR-004](../../docs/_arquitetura/adr/ADR-004-CONTRATOS-DO-PORTAO-A-POR-MODULO.md), aceita). O usuário registra no [`SUMMARY.md`](../../docs/_arquitetura/SUMMARY.md).

## 6. Branches e entrega

Uma branch para a série (`AGENT.md` §7), um commit por spec concluída e um PR no fim, aberto só quando o usuário pedir. Sugestão: `refactor/fase-0-plataforma`.
