# Roteiro de implementação — Backup (fase 1)

> Skill `spec` §2.7. Começa quando o bloco 1 da [plataforma](../plataforma/ROTEIRO-IMPLEMENTACAO.md) (PLAT-01 a PLAT-07) estiver pronto.

## 1. Passos

| # | Spec | Módulo (skill `doc`) | Lugar | Depende de | Skills |
|---|------|----------------------|-------|------------|--------|
| 1 | BKP-02 | `backup` | Sistema novo | PLAT-01, PLAT-02 | `tdd` |
| 2 | BKP-03 | `backup` | Sistema novo | 1, PLAT-03, PLAT-04 | `tdd` |
| 3 | BKP-04 | `backup` | Sistema novo | 2, PLAT-05 | `tdd` |
| 4 | BKP-06 | `backup` | Legado | — | `tdd` (legado) |
| 5 | BKP-01 | `backup` (`legado-erp`) | Sistema novo (testes) | PLAT-07, **LIC-05 no `main`** | `strangler` §2 |
| 6 | BKP-05 | `backup` (`legado-erp`) | Sistema novo | 2, 5 | `tdd`, `strangler` §4 |
| 7 | BKP-07 | `backup` | Infra (usuário executa) | 3, 4, 6, Portão A, PLAT-11 | `strangler` §5, `verify` |
| 8 | BKP-08 | `backup` | Legado | 7 + 7 dias | `strangler` §6 |
| 9 | BKP-09 | `backup` | Sistema novo | 8, fase 2 | `migration` |

Os passos 1 a 3 vêm antes do 5 porque a LIC-05 pode demorar a entrar no `main`; o domínio já é escrito com a regra dela.

## 2. Pontos de atenção por passo

1. **BKP-02** — trazer as regras **lendo o legado com LIC-05** (`git show origin/fix/licenca-seguranca:apps/server/src/features/erp/erp-backup.service.ts`), não de memória. **Pronto quando:** os casos das 11 seções de teste passam e não há `Date.now()` no domínio nem na aplicação.
2. **BKP-03** — conferir cada SQL contra a consulta Prisma equivalente do legado (filtro e ordem). **Pronto quando:** os testes de integração e de rota passam e o `openapi.json` tem as 7 rotas.
3. **BKP-04** — testar ligar e desligar duas vezes seguidas. **Pronto quando:** 5 casos passam.
4. **BKP-06** — só o texto `false` desliga. **Pronto quando:** 4 casos passam e a suíte do legado continua verde.
5. **BKP-01** — pergunta antes: a LIC-05 já está no `main`? Se não, parar. **Pronto quando:** 50 gravações existem e o legado confere contra elas.
6. **BKP-05** — se uma gravação falhar, a correção é no adaptador ou no caso de uso, **nunca** na gravação (regra `strangler-migration` §6). **Pronto quando:** as 50 gravações passam contra o adaptador.
7. **BKP-07** — o agente prepara o diff e o `docs/virada-backup.md`; o usuário aplica. **Pronto quando:** o usuário confirma a virada e 7 dias sem sinal de volta.
8. **BKP-08** — avisar o usuário de que a volta pelo nginx deixa de existir. **Pronto quando:** nenhuma referência ao backup no legado além do aviso de retenção.
9. **BKP-09** — decidir com o usuário o destino dos 3 scripts de operação. **Pronto quando:** a definição de pronto do módulo está inteira marcada.

## 3. Verificação final ponta a ponta (skill `verify`)

Num ambiente local com PostgreSQL descartável, bucket falso (ou um bucket R2 de teste, com a confirmação do usuário), legado, `apps/api` e o nginx de teste da PLAT-11, com as rotas do backup viradas:

| Fluxo | Resultado esperado |
|-------|--------------------|
| ERP simulado: `/erp/backup/status` → `url-upload` (full) → PUT no bucket → `confirmar` | `ENVIAR`, objeto no bucket, `confirmado: true`, `/status` com `fullDoCicloConfirmado: true` |
| O mesmo envio de novo com o mesmo `codigoConteudo` | `PULAR` |
| Caixa (outro hwid) chama `/status` | 403 `BACKUP_MAQUINA_REVOGADA` |
| ERP novo: `/v2/erp/backups/envios` com fragmento | 201 `{ data: { acao: "ENVIAR", sequencia: 1 } }` |
| Restaurar pelo `url-download` | Full e fragmento, em ordem |
| Painel: tela de backups e download do suporte | Licença "em dia"; download gera linha em `logs` |
| `backup:simular` | Lista o que removeria, sem apagar |
| Tarefas ligadas no novo e desligadas no legado | Só o `api-nova` tem agendas `backup.*` |

## 4. Virada e volta

Na [SPEC-07](./SPEC-07-VIRADA-BACKUP.md): blocos `/erp/backup/` e `/backups` no `rotas.conf`, tarefas trocadas antes das rotas, `SERVER_URL` do painel se necessário. Volta em menos de um minuto até a SPEC-08; depois dela, só corrigindo no sistema novo.

Sinais da semana de observação: 5xx e p95 por rota contra a semana anterior no legado, chamadas por versão do ERP, execução diária da `backup.rotina-diaria` e confirmações diárias em `public.backups`.

## 5. Branches e entrega

Uma branch para a série (`AGENT.md` §7), um commit por spec concluída e um PR no fim, aberto só quando o usuário pedir. Sugestão: `refactor/fase-1-backup`, a partir da branch da plataforma.
