# Backup — pendências de teste

> Organiza o que ainda precisa ser testado ou decidido no backup. Não é uma spec: não muda escopo.
> Atualizado em 2026-12-08 na branch `feat/plataforma`.
> Fontes: `.agent/docs/backup/SUMMARY.md`, `.agent/specs/backup/SPEC-07` a `10`, `.agent/docs/backup/adr/ADR-003`, `.agent/docs/backup/ACORDO.md` (D-11) e os commits das branches `feat/backup` e `feat/plataforma`.

## Legenda

| Símbolo | Significado |
|---------|-------------|
| ✅ | Feito e verificado |
| ⚠️ | Pendente de código ou de teste, que eu consigo resolver aqui |
| 🔌 | Precisa de ambiente real (VPS, R2, ERP) |
| 🧑 | Decisão ou ação que é sua |

---

## 1. Já coberto por testes automáticos ✅

`apps/api` (`npx vitest run`): **40 arquivos, 308 testes, todos passando**, com integração em PostgreSQL local. Também passam `tsc --noEmit` e a regra de fronteiras.

| Área | O que os testes cobrem | Onde |
|------|------------------------|------|
| Regras do envio | Ordem das checagens, ciclo, direito ao backup, servidor atual | `backup/testes/decidir-envio`, `ciclo`, `direito-ao-backup`, `servidor-atual` |
| Casos de uso | Status, envio, confirmação, restauração, painel, eventos, download pelo suporte | `backup/testes/*.test.ts` |
| Infra | SQL das tabelas, R2 (com servidor falso), tarefas agendadas | `*.integracao.test.ts`, `armazenamento-r2.test.ts` |
| Rotas `/v2` | Autenticação, `X-ERP-Versao` obrigatório, limite de tamanho (mínimo e máximo) | `backup/testes/rotas-v2.test.ts` |
| Logs da restauração | "corrente com buraco" e "download emitido" no diário | `backup/testes/solicitar-restauracao.test.ts` |
| Contrato com o ERP | 50 gravações das 7 rotas antigas, contra o legado e contra o adaptador | `legado-erp/testes/contrato/backup/` |
| Schemas do legado | A cópia dos schemas bate com o legado | `legado-erp/testes/esquemas-do-legado.test.ts` |

---

## 2. Pendências de código e decisão

| ID | Pendência | Situação | O que foi feito |
|----|-----------|----------|-----------------|
| **A1** | Logs da restauração (BKP-10) | ✅ Feito | Trazidos para a `feat/plataforma` os commits `68950a2` (BKP-10, com a SPEC-10) e `8066aa7` (ADR-003 e revisões das specs). Teste novo passa. |
| **A2** | ADR-003 × SPEC-07 sobre a LIC-05 | ✅ Decidido | Seguido o ADR-003: a LIC-05 não é condição da virada. Você confirmou que ela será substituída pelo novo sistema. O resumo do backup registra que as regras copiadas dela vão para o módulo `licenca` (fase 5). |
| **A3** | Reconferir as 50 gravações depois da PLAT-12 | 🧑 Decisão pendente | Veja a seção 3. |
| **A4** | Teste de recusa acima de 5 GB | ✅ Feito | `rotas-v2.test.ts`, casos 4b (1 byte acima recusa com 422) e 4c (exatamente 5 GiB passa do schema). |

### A3 — o que a PLAT-12 faz

- **Atualiza as dependências vulneráveis** do `apps/api` e do legado para versões corrigidas: `@nestjs/*` para 11.2.12 ou mais, `zod` para 4.6.6 ou mais, e as dependências indiretas `proxy-addr`, `body-parser`, `qs` e `multer`.
- **Fixa as versões**, sem `"*"`, no legado e em `packages/schemas`.
- **Torna o `npm audit` bloqueante no CI**, tirando o `continue-on-error`.
- **Não muda respostas da API.** A única mudança possível é o texto das mensagens de validação em inglês, que aparecem no `detalhes` do `BACKUP_DADOS_INVALIDOS`.
- **Não cobre** as outras 19 vulnerabilidades do legado nem o Next.js do painel.
- **Auditoria agora** (só leitura, `npm audit --omit=dev` no `apps/api`): 6 vulnerabilidades (1 crítica, 4 altas, 1 moderada). Todas estão nos pacotes que a PLAT-12 lista.
- **Data:** a spec só começa em 2026-12-09.

Opções para a A3:

| Alternativa | Prós | Contras |
|-------------|------|---------|
| **a) Rodar as gravações depois da PLAT-12. Se algo mudar, corrigir o adaptador** | Segue a regra do Harness: a gravação não é alterada. | Se a mudança for legítima do Zod, o adaptador precisa acompanhar. |
| b) Regravar as gravações, com sua aprovação | Aceita a mudança como nova referência. | Muda o contrato. Só vale se a mudança for intencional. |
| c) Adiar a PLAT-12 e manter o Zod atual | Nenhuma mudança agora. | As 6 vulnerabilidades continuam. A SPEC-07 exige audit verde para a virada. |

**Recomendação:** (a). **Pode adiar?** Sim: a PLAT-12 pode esperar, mas a virada fica bloqueada pelo audit enquanto isso.

---

## 3. Dependem de ambiente real 🔌

| ID | Pendência | Situação | Pré-requisito | O que testar |
|----|-----------|----------|---------------|--------------|
| **E1** | Ensaio da virada no nginx | ✅ Ensaio local feito; ⚠️ VPS pendente | Nenhum para o ensaio local | Ensaio local com nginx 1.24 e servidores falsos: baseline, virada (`/erp/backup/*` e `/backups` para `api_nova`), verificação e volta. Tudo passou. Na VPS, o ensaio ainda é 🔌. |
| **E2** | Ponta a ponta com o ERP | 🔌 | E1 e acesso à VPS | Envio real: pedido de URL, upload, confirmação e restauração, passando pelo nginx |
| **E3** | Armazenamento real no R2 | 🔌 | Credenciais do bucket | `npm run test:r2` com o bucket real |
| **E4** | Tarefas agendadas | ⚠️ Pode rodar | Nenhum | `npm run backup:simular --workspace=apps/api`: conferir o que seria apagado antes de ligar `BACKUP_TAREFAS_ATIVAS=true` |
| **E5** | Virada em janela segura | 🔌 | E1 a E4, Portão A e acesso à VPS | Evitar 00:45–01:30. Checklist do SPEC-07 §9 |
| **E6** | Sete dias de observação | 🔌 | Virada feita | Erros 5xx e p95 por rota com `infra/relatorios/chamadas-por-rota.mjs` |
| **E7** | Remoção do backup no legado (BKP-08) | 🔌 | E6 concluída | `npm test` e `tsc` do legado; aviso de retenção por e-mail continua |

Pré-requisitos do Portão A ainda abertos: ERP enviando `X-ERP-Versao`, PLAT-10 e PLAT-11 aplicadas na VPS, PLAT-12 e acesso à VPS.

---

## 4. Ordem sugerida

1. **A3:** sua decisão sobre a PLAT-12. Depois, rodar as gravações (a ou b).
2. **E4:** a simulação das tarefas, que eu consigo rodar agora.
3. **E2 e E3:** quando houver acesso à VPS e credenciais do R2.
4. **E5 a E7:** só depois da virada.

---

## 5. Checklist

- [x] A1 — BKP-10 trazido para a `feat/plataforma`
- [x] A2 — LIC-05 decidida (ADR-003, substituída pelo novo sistema)
- [ ] A3 — decidir a PLAT-12 e reconferir as 50 gravações
- [x] A4 — teste de recusa acima de 5 GB
- [x] E1 — ensaio local de virada e volta no nginx 1.24
- [ ] E1 — ensaio na VPS
- [ ] E2 — envio ponta a ponta com o ERP de teste
- [ ] E3 — `test:r2` com o bucket real
- [ ] E4 — `backup:simular` conferido antes de ligar as tarefas
- [ ] E5 — virada na janela segura
- [ ] E6 — sete dias sem sinal de volta
- [ ] E7 — remoção do backup do legado (BKP-08)
