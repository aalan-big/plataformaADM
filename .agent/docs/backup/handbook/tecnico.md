# ⚙️ Documentação Técnica · Backup em nuvem

> **Você está na Documentação Técnica.** Aqui está como o módulo foi construído, para quem mantém o código.
> Regras de negócio (IDs `RN-...`): [Especificação de Negócio](./negocio.md) · Em linguagem simples: [Visão Geral](./visao-geral.md)

| | |
|---|---|
| **Módulo** | Backup em nuvem (`backup`) · camada Negócio |
| **Situação** | Em migração (fase 1): construção completa no sistema novo (BKP-01 a BKP-06); nenhuma rota virada no nginx |
| **Código** | `apps/api/src/modulos/backup/` · rotas antigas: `apps/api/src/modulos/legado-erp/backup/` · legado: `apps/server/src/features/erp/erp-backup.*`, `features/backup/`, `common/storage/`, `features/cron/` · painel: `apps/web/src/app/backups/` |
| **Atualizado em** | 03/12/2026 |

---

## 1. Escopo e responsabilidades

O módulo autoriza e confirma os envios de backup do ERP, monta a corrente de restauração, alimenta a tela do painel e limpa o bucket R2. Não lê nem grava tabelas de outros módulos, salvo pelos adaptadores de `infra/legado/` (seção 10). O e-mail de aviso de retenção continua no legado até a fase 2.

---

## 2. Onde roda

| Parte | Legado (`apps/server`) | Sistema novo (`apps/api`) | Rota virada no nginx |
|-------|------------------------|---------------------------|----------------------|
| Rotas do ERP (`/erp/backup/*`) | `features/erp/erp-backup.controller.ts` + `.service.ts` | `modulos/legado-erp/backup/erp-backup-legado.controller.ts` | não |
| Rotas do painel (`/backups/*`) | `features/backup/backup.controller.ts` + `.service.ts` | `modulos/legado-erp/backup/backups-legado.controller.ts` | não |
| Rotas `/v2` | — | `modulos/backup/http/` | `/v2/` já vai para o `api-nova` |
| Bucket R2 | `common/storage/storage.service.ts` | `modulos/backup/infra/armazenamento-r2.ts` | — |
| Tarefas de limpeza | `features/cron/cron.service.ts` (ligadas) | `modulos/backup/infra/tarefas-agendadas.ts` (desligadas) | — |
| E-mail de retenção (75 e 83 dias) | `features/cron/cron.service.ts` | — (fase 2) | — |
| Tabela | model `Backup` (`public.backups`) | a mesma tabela, por SQL (acordo D-03, D-04) | — |

---

## 3. Arquitetura

### 3.1. Sistema novo (`apps/api/src/modulos/backup/`)

| Camada | Arquivos |
|--------|----------|
| `index.ts` | Exporta `BackupModule`, os 7 casos de uso das rotas, os tipos das respostas e `MaquinaNaoRevogadaGuard` |
| `dominio/` | `ciclo.ts` (`cicloAtual`, `inicioDoDiaEmSaoPaulo`), `direito-ao-backup.ts` (`motivoDeBloqueio`, `erroDoBloqueio`), `servidor-atual.ts` (`conferirMaquina`), `decidir-envio.ts`, `corrente.ts` (`cortarNoPrimeiroBuraco`), `situacao-no-painel.ts`, `chave-no-bucket.ts`, `formatar.ts`, `erros.ts`, `constantes.ts`, `tipos.ts` |
| `aplicacao/` | `conferir-maquina.ts`, `consultar-status.ts`, `solicitar-envio.ts`, `confirmar-envio.ts`, `solicitar-restauracao.ts`, `montar-painel.ts`, `listar-eventos.ts`, `baixar-pelo-suporte.ts`, `licenca-do-servidor.ts` (passos comuns) |
| `aplicacao/tarefas/` | `fechar-envios-pendurados.ts`, `verificar-integridade.ts`, `rotacionar-ciclos.ts`, `aplicar-retencao.ts`, `remover-orfaos.ts`, `rotina-diaria.ts` |
| `aplicacao/portas/` | `BackupRepositorio`, `LicencasDoBackup`, `ArmazenamentoNaNuvem`, `RegistroDeAuditoria`, `Relogio`, `Diario` |
| `infra/` | `legado/backup-repositorio-sql.ts`, `legado/licencas-do-backup-sql.ts`, `legado/registro-de-auditoria-sql.ts`, `armazenamento-r2.ts`, `relogio-do-sistema.ts`, `diario-pino.ts`, `tarefas-agendadas.ts` |
| `http/` | `erp-backups.controller.ts`, `backups.controller.ts`, `maquina-nao-revogada.guard.ts`, `esquemas.ts` |
| `backup.module.ts` | Liga cada porta à implementação (tokens `BACKUP_REPOSITORIO`, `LICENCAS_DO_BACKUP`, `ARMAZENAMENTO_NA_NUVEM`, `REGISTRO_DE_AUDITORIA`, `RELOGIO`, `OPCOES_DO_BACKUP`, `DIARIO`) e monta os casos de uso com `useFactory` |

O domínio não lê o relógio: os casos de uso pedem a hora à porta `Relogio` (acordo D-08).

### 3.2. Adaptador das rotas antigas (`apps/api/src/modulos/legado-erp/`)

Os controllers validam o corpo com uma **cópia** dos 3 schemas do legado (`backup/esquemas-do-legado.ts`) e chamam os casos de uso pelo `index.ts` do backup, com `@FormatoLegado()`. A cópia existe porque o `apps/api` compilado não carrega o `@startbig/schemas` (BKP-05, revisão 1); `testes/esquemas-do-legado.test.ts` compara cópia e original.

### 3.3. Legado (enquanto existir)

As regras do legado com a LIC-05 estão em `features/erp/erp-backup.service.ts`; o painel em `features/backup/backup.service.ts`; as tarefas em `features/cron/cron.service.ts`, desligáveis por `BACKUP_TAREFAS_NO_LEGADO=false` (BKP-06).

### 3.4. Painel

`apps/web/src/app/backups/page.tsx` chama `/api/backups/*` (repasse para `/backups/*`). Não muda nesta série (acordo D-23).

---

## 4. Modelo de dados

### 4.1. `public.backups` (dono: `backup`)

| Coluna | Tipo | Regras |
|--------|------|--------|
| `id` | text | UUID gerado no código (o banco não tem padrão) |
| `clienteId`, `licencaId` | text | Apagam em cascata com o cliente e a licença |
| `hwid` | text, nulo | Máquina que pediu o envio (no sistema novo, a do token) |
| `tipo` | `"TipoBackup"` | `FULL` ou `FRAGMENTO` |
| `ciclo` | text | Segunda-feira em `AAAA-MM-DD` |
| `sequencia` | int | 0 é o full; RN-BACKUP-10, 11 |
| `chaveS3` | text | `clientes/{clienteId}/{licencaId}/ciclos/{ciclo}/{full.zip \| frag-NNN.zip}` |
| `status` | `"StatusBackup"` | `EMITIDO`, `CONFIRMADO`, `FALHOU`, `REMOVIDO` |
| `origem` | text | `AUTOMATICO` ou `MANUAL` (RN-BACKUP-12) |
| `tamanhoBytes`, `tamanhoRealBytes` | int | Declarado no pedido e encontrado no bucket |
| `codigoConteudo` | text, nulo | RN-BACKUP-09 |
| `erroMensagem` | text, nulo | Motivo da falha |
| `emitidoEm`, `confirmadoEm` | timestamp sem fuso | **Em UTC**, como o Prisma grava |

⚠️ **Datas:** o `pg` lê e grava `timestamp` sem fuso no fuso do processo. Todo SQL do módulo converte com `AT TIME ZONE 'UTC'` (`EM_UTC` e `LER_UTC` em `backup-repositorio-sql.ts`); aprendizado em `.agent/docs/_shared/learn/2026-12-01-datas-do-prisma-no-pg-sem-fuso.md`.

### 4.2. Tabelas de outros módulos

| Tabela | Uso | Por onde |
|--------|-----|----------|
| `licencas`, `clientes`, `clientes_pf`, `clientes_pj`, `planos`, `licencas_hwids_revogados` | Leitura | `licencas-do-backup-sql.ts` |
| `licencas."hwidServidor"` | **Gravação** condicional (só se vazio) | `assumirServidorSeVazio` (ADR-002) |
| `logs` | **Gravação** do download do suporte | `registro-de-auditoria-sql.ts` (ADR-002) |

Nenhuma migração nesta série. A mudança para o schema `backup` é a BKP-09.

---

## 5. Eventos

Nenhum nesta série (acordo D-20). `BackupAtrasado` e `RetencaoProxima` entram com a fase 2.

---

## 6. Mecanismos do domínio

| Item | Valor | Origem |
|------|-------|--------|
| Validade da URL de envio | 30 min | `TTL_ENVIO_SEGUNDOS` |
| Validade da URL de download | 5 min | `TTL_DOWNLOAD_SEGUNDOS` |
| Lock entre máquinas | 30 min | `MINUTOS_DO_LOCK` |
| Envio pendurado | 60 min | `MINUTOS_ATE_PENDURADO` (sempre maior que a validade da URL) |
| Queda suspeita | 50% | `QUEDA_SUSPEITA` |
| Atrasado no painel | 36 h | `HORAS_ATE_ATRASADO` |
| Retenção · poda de eventos | 90 · 180 dias | `RETENCAO_DIAS`, `RETENCAO_EVENTOS_DIAS` |
| Ciclos antigos mantidos | 1 | `CICLOS_A_MANTER` |
| Tamanho | 1 KB a 5 GiB | `TAMANHO_MINIMO_BYTES`, `TAMANHO_MAXIMO_BYTES` |
| Limite diário | 4 | `BACKUP_LIMITE_DIARIO` → `OpcoesDoBackup` |

**Ordem das checagens do envio** (`decidirEnvio`, RN-BACKUP-05 a 13): trial com fragmento → ciclo divergente → lock (`AGUARDANDO_OUTRO_TERMINAL`) → código igual (`PULAR`) → full obrigatório → full já existe → tamanho suspeito → limite diário → `ENVIAR`. Antes delas: licença (404) → máquina (`conferirMaquina`, com `assumirServidorSeVazio`) → motivo de bloqueio.

**URL de envio:** `PutObjectCommand` assinado com `signableHeaders: content-length` (o tamanho entra na assinatura). A URL é assinada **antes** de gravar a linha (RN-BACKUP-16).

---

## 7. API

### 7.1. Rotas `/v2`

| Método e rota | Quem chama | Segurança | Resposta de sucesso |
|---------------|------------|-----------|---------------------|
| `GET /v2/erp/backups/status` | ERP | `@RotaDoErp` + `MaquinaNaoRevogadaGuard` | `200` + `{ data: StatusDoBackup }` |
| `POST /v2/erp/backups/envios` | ERP | idem | `201` (`ENVIAR`) ou `200` (`PULAR`, `AGUARDANDO_OUTRO_TERMINAL`) + `{ data: RespostaDoEnvio }` |
| `POST /v2/erp/backups/envios/{uploadId}/confirmar` | ERP | idem | `200` + `{ data: RespostaDaConfirmacao }` |
| `POST /v2/erp/backups/restauracoes` | ERP | idem | `200` + `{ data: RespostaDaRestauracao }` |
| `GET /v2/backups` | Painel | `@RotaDoAdmin` | `200` + `{ data: PainelDeBackups }` |
| `GET /v2/backups/{licencaId}/eventos` | Painel | `@RotaDoAdmin` | `200` + `{ data: EventosDoBackup }` |
| `POST /v2/backups/{licencaId}/downloads` | Painel | `@RotaDoAdmin` | `201` + `{ data: DownloadDoSuporte }` |

No `/v2` o hwid vem só do token (acordo D-13); entrada inválida é `422 ENTRADA_INVALIDA`. Documentado em `apps/api/openapi.json`.

### 7.2. Rotas antigas atendidas pelo `legado-erp`

| Método e rota antiga | Caso de uso chamado | Teste de contrato |
|----------------------|---------------------|-------------------|
| `POST /erp/backup/url-upload` | `SolicitarEnvio` | `post-erp-backup-url-upload.U1` a `U23` |
| `POST /erp/backup/confirmar` | `ConfirmarEnvio` | `post-erp-backup-confirmar.C1` a `C6` |
| `GET /erp/backup/status` | `ConsultarStatus` | `get-erp-backup-status.S1` a `S7` |
| `POST /erp/backup/url-download` | `SolicitarRestauracao` | `post-erp-backup-url-download.D1` a `D7` |
| `GET /backups` | `MontarPainel` | `get-backups.P1`, `P7` |
| `GET /backups/:licencaId/eventos` | `ListarEventos` | `get-backups-eventos.P2`, `P3` |
| `POST /backups/:licencaId/url-download` | `BaixarPeloSuporte` | `post-backups-url-download.P4` a `P6` |

Diferenças que o adaptador reproduz: todo `POST` responde **201**; corpo inválido é `400 BACKUP_DADOS_INVALIDOS` com os problemas do Zod em inglês; os 404 do painel saem **sem** `codigo`; o IP da auditoria é o primeiro item do `X-Forwarded-For`.

### 7.3. Erros

| Status | Código | Quando | Mensagem |
|--------|--------|--------|----------|
| 401 | `LICENCA_HWID_REVOGADO` | Máquina em `licencas_hwids_revogados` | "Esta máquina não é mais o servidor desta licença." |
| 403 | `BACKUP_HWID_AUSENTE` | Token sem hwid | "O token não tem a identificação da máquina." |
| 403 | `BACKUP_HWID_DIVERGENTE` | Só rotas antigas: hwid do corpo ≠ token | "HWID informado não corresponde ao da sessão autenticada." |
| 403 | `BACKUP_MAQUINA_REVOGADA` | Não é o servidor atual | "Esta máquina não é mais o servidor desta licença. O backup só é aceito do servidor atual." |
| 403 | `BACKUP_PLANO_INATIVO` | Licença não ativa ou vencida | a do motivo (ver Negócio §8) |
| 403 | `BACKUP_TRIAL_LIMITE` | Trial com full ou trial com fragmento | "O período de teste permite um backup completo. Assine para ter backups contínuos." |
| 404 | `BACKUP_LICENCA_NAO_ENCONTRADA` | Licença inexistente | "Licença não encontrada." |
| 404 | `BACKUP_NAO_ENCONTRADO` | Confirmação de envio inexistente ou de outra licença | "Upload não encontrado para esta licença." |
| 404 | `BACKUP_INEXISTENTE` | Nenhum backup no ciclo / arquivo apagado | ver Negócio §8 |
| 404 | `BACKUP_ELO_NAO_ENCONTRADO` | Só `/v2`: suporte pede elo inexistente | "Nenhum elo de sequência N confirmado no ciclo C desta licença." |
| 409 | `BACKUP_CICLO_DIVERGENTE`, `BACKUP_FULL_OBRIGATORIO`, `BACKUP_FULL_JA_EXISTE`, `BACKUP_TAMANHO_SUSPEITO`, `BACKUP_ARQUIVO_AUSENTE`, `BACKUP_TAMANHO_DIVERGENTE`, `BACKUP_CORRENTE_SEM_FULL` | RN-BACKUP-07, 10, 11, 12, 18, 22 | ver Negócio §8 |
| 429 | `BACKUP_LIMITE_DIARIO` | RN-BACKUP-13 | "Limite de N envios por dia já atingido nesta licença. Tente amanhã." |
| 503 | `BACKUP_NAO_CONFIGURADO` | Bucket sem credenciais (checado logo antes do primeiro uso do bucket) | "Backup em nuvem não está configurado neste servidor." |
| 400 | `BACKUP_DADOS_INVALIDOS` | Só rotas antigas: corpo inválido | "Dados inválidos" |

---

## 8. Fluxos

### 8.1. Envio

1. `GET status` → ciclo corrente e se o próximo é full (o servidor sem registro é assumido aqui).
2. `POST envios` → `decidirEnvio` → URL assinada → linha `EMITIDO`.
3. O ERP faz o `PUT` direto no R2, com `Content-Length` exato.
4. `POST confirmar` → `HeadObject` → `CONFIRMADO` ou `FALHOU` (409).

### 8.2. Restauração

1. `POST restauracoes` → corrente `CONFIRMADO` do ciclo, por sequência.
2. Sem elos → 404; primeiro elo não é full → 409.
3. `HeadObject` em cada elo → corte no primeiro buraco → URLs de 5 min; `expiraEm` é a menor.

---

## 9. Segurança

| Ameaça | Mitigação | Teste que prova |
|--------|-----------|-----------------|
| Servidor antigo baixando o banco da empresa | Revogação (401) e servidor atual (403) | `consultar-status.test.ts`, `rotas-v2.test.ts` (caso 2), contratos U9, U22, S6 |
| Uma loja pedindo URL para a pasta de outra | Chave montada no servidor a partir do token; nenhum caminho vem do corpo | `solicitar-envio.test.ts` |
| Envio maior que o declarado (custo) | Tamanho dentro da assinatura da URL | `armazenamento-r2.test.ts` (caso 1) |
| URL de download vazada | Validade de 5 minutos | `armazenamento-r2.test.ts` |
| Loop com bug gastando a nuvem | Limite diário e lock entre máquinas | `decidir-envio.test.ts` (casos 3, 8, 13) |
| Limpeza apagando a única cópia | Full novo reconferido no bucket; lista explícita de chaves; trava de lista vazia nos órfãos | `tarefas.test.ts` (casos 2, 3, 5) |
| Download do suporte sem rastro | Auditoria em `logs` | `baixar-pelo-suporte.test.ts`, `backup-legado.integracao.test.ts` (caso 4) |
| Credencial do R2 no ERP | Só a API conhece a chave; o ERP recebe URLs assinadas | (desenho) |

---

## 10. Contrato com outros módulos

- **Expõe** (`index.ts`): os casos de uso das rotas, os tipos das respostas e `MaquinaNaoRevogadaGuard`, usados pelo `legado-erp`.
- **Consome:** nada pelo `index.ts` de outros módulos ainda. Os dados de licença, cliente e plano vêm de `LicencasDoBackupSql` (acordo D-05), trocado pelo `index.ts` da `licenca` na fase 5.
- **Escuta:** nenhum evento.

---

## 11. Configuração

| Variável | Padrão | Regras |
|----------|--------|--------|
| `BACKUP_S3_BUCKET`, `BACKUP_S3_ACCESS_KEY_ID`, `BACKUP_S3_SECRET_ACCESS_KEY` | — | Opcionais; sem os três, as rotas respondem `503 BACKUP_NAO_CONFIGURADO` e as tarefas não fazem nada |
| `BACKUP_S3_ENDPOINT` | — | Endpoint do R2, **sem** o nome do bucket no fim (há aviso no log) |
| `BACKUP_S3_REGION` | `auto` | |
| `BACKUP_S3_PATH_STYLE` | — | Sem valor: path-style quando há endpoint |
| `BACKUP_LIMITE_DIARIO` | `4` | Inteiro positivo; valor inválido impede o boot |
| `BACKUP_TAREFAS_ATIVAS` | `false` | `true` só na virada, junto com `BACKUP_TAREFAS_NO_LEGADO=false` no legado |
| `BACKUP_TAREFAS_NO_LEGADO` (legado) | ligado | Só o texto `false` desliga as 5 rotinas de backup do cron |

---

## 12. Observabilidade

As tarefas escrevem no log pino com `modulo: "backup"` (porta `Diario`), inclusive uma linha no boot dizendo se as tarefas estão **LIGADAS** ou **DESLIGADAS**. A falha de gravação da auditoria vai para o log sem a descrição (que tem o nome do cliente). Nenhuma chave do bucket nem token é registrado.

---

## 13. Tarefas agendadas

| Tarefa | Quando roda | O que faz |
|--------|-------------|-----------|
| `backup.fechar-envios-pendurados` | a cada 10 min | RN-BACKUP-34 |
| `backup.rotina-diaria` | 01:00 (São Paulo) | Verificação de integridade → rotação (RN-BACKUP-30) → retenção e poda (RN-BACKUP-31, 32) → órfãos (RN-BACKUP-33); cada etapa isolada |

Registradas no pg-boss só com `BACKUP_TAREFAS_ATIVAS=true`; com `false`, as agendas são removidas no boot. Simulação: `npm run backup:simular --workspace=apps/api` (RN-BACKUP-35).

---

## 14. Testes

### 14.1. Sistema novo

| Arquivo (`modulos/backup/testes/`) | Cobertura |
|---------|-----------|
| `ciclo`, `direito-ao-backup`, `servidor-atual`, `decidir-envio` | Domínio |
| `solicitar-envio`, `confirmar-envio`, `consultar-status`, `solicitar-restauracao`, `montar-painel`, `baixar-pelo-suporte`, `tarefas` | Casos de uso com portas em memória |
| `*.integracao.test.ts` (repositório, licenças, auditoria, tarefas agendadas) | SQL e pg-boss com PostgreSQL |
| `armazenamento-r2.test.ts`, `rotas-v2.test.ts` | R2 com cliente simulado; as 7 rotas `/v2` |

Total: **109** testes em 17 arquivos (conferido em 2026-12-03 com `npx vitest run src/modulos/backup`). Teste de mutação em 2026-12-03: 32 alterações de propósito nas regras críticas, todas pegas pelos testes.

### 14.2. Contrato e legado

| Arquivo | Cobertura |
|---------|-----------|
| `legado-erp/testes/contrato/backup/legado-confere.integracao.test.ts` | O legado contra as 50 gravações |
| `legado-erp/testes/contrato/backup/adaptador-confere.integracao.test.ts` | O adaptador contra as mesmas 50 |
| `legado-erp/testes/backup-legado.integracao.test.ts` | 5 efeitos no banco (servidor gravado, linhas, auditoria com IP, ordem guard → corpo) |
| `legado-erp/testes/esquemas-do-legado.test.ts` | Cópia dos schemas igual ao original |
| `apps/server/test/cron/tarefas-de-backup.test.ts` | A chave `BACKUP_TAREFAS_NO_LEGADO` (4 testes) |

Total no `legado-erp`: **111** testes em 5 arquivos (conferido em 2026-12-03 com `npx vitest run src/modulos/legado-erp`).

---

## 15. Operação

- **Hoje:** nada muda em produção. As rotas antigas existem no `api-nova`, mas o nginx (`infra/nginx/rotas.conf`) manda `/erp/backup/` e `/backups` para o legado.
- **Virada (BKP-07, feita pelo usuário):** trocar os blocos do backup no `rotas.conf` e, na mesma janela, `BACKUP_TAREFAS_NO_LEGADO=false` no legado e `BACKUP_TAREFAS_ATIVAS=true` no `apps/api`. Antes, rodar `backup:simular`. A volta é trocar os blocos de novo (até a BKP-08).
- **Regravar contratos:** só com aprovação do usuário (`GRAVAR_CONTRATOS=1`); conferir de novo depois da PLAT-12.

---

## 16. Limitações conhecidas e evolução

| Item | Situação |
|------|----------|
| Full acima de 5 GB | Não cabe num envio único; envio em partes depois da virada (acordo D-11) |
| Logs da restauração do legado ("corrente com buraco", "download emitido") | Não existem no sistema novo; decidir antes da virada |
| Schemas do legado copiados no `legado-erp` | O teste de comparação avisa se o legado mudar |
| Gravações em tabelas de outros módulos | Exceções da ADR-002 até a fase 5 (`licenca`) e a migração da `auditoria` |
| Schema próprio `backup` | BKP-09, depois da BKP-08 e da fase 2 |

---

## 17. Histórico de construção

| Spec | Entrega |
|------|---------|
| BKP-02 | Domínio, portas, casos de uso e tarefas, testados em memória |
| BKP-03 | SQL, R2, guard e as 7 rotas `/v2` |
| BKP-04 | Tarefas no pg-boss, desligadas por padrão, e `backup:simular` |
| BKP-06 | Chave `BACKUP_TAREFAS_NO_LEGADO` no legado |
| BKP-01 | 50 gravações de contrato das 7 rotas antigas |
| BKP-05 | `legado-erp` atendendo as rotas antigas, igual ao legado |
