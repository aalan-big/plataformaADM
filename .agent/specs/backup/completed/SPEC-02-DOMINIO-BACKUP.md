# Backup 02 — Domínio, portas e casos de uso

| Campo        | Valor |
|--------------|-------|
| Status       | Concluída (2026-12-01) |
| Lugar        | Sistema novo (`apps/api/src/modulos/backup/`) |
| Fase         | 1 · Backup |
| Dependências | PLAT-01, PLAT-02 (`ErroDeNegocio`, `UnidadeDeTrabalho`) |
| Bloqueia     | SPEC-03, SPEC-04, SPEC-05 |
| Referência   | [acordo](../../../docs/backup/ACORDO.md) D-05, D-07, D-08, D-09, D-10, D-13, §4.3; LIC-05 `erp-backup.service.ts`; `features/backup/backup.service.ts`; `cron.service.ts` |

> **Revisão 1 (2026-12-01) — implementação:** sem mudança de comportamento; três pontos de interpretação e os arquivos fora da lista ficam registrados aqui.
> - **Bucket não configurado (§6.7):** a checagem de `armazenamento.configurado` acontece logo antes do **primeiro uso do bucket** em cada caso de uso, o mesmo ponto em que o legado lançava `BACKUP_NAO_CONFIGURADO` (ao montar o cliente S3). Assim um envio recusado por regra (ex.: ciclo divergente) continua recebendo o erro da regra, como no legado.
> - **`ultimoConfirmadoAntesDe` (§6.6, retenção):** devolve, por licença, o confirmado mais novo **entre os emitidos antes do limite** — a mesma consulta do legado (`findBackupsDeLicencasMortas`).
> - **Tarefas sem bucket:** escrevem "bucket não configurado" no diário e devolvem contagem zero (o legado só retornava; a SPEC-04 §6.2 pede a linha no log).
> - **Fora da lista:** `aplicacao/licenca-do-servidor.ts` (carregar a licença, exigir o servidor atual e saber se o trial já tem full — passos repetidos por 3 casos de uso); `erroDoBloqueio()` em `dominio/direito-ao-backup.ts`; `testes/em-memoria/backup-repositorio-em-memoria.ts`, `outras-portas-em-memoria.ts` (as 6 portas) e `cenario.ts`.
> - **Ficou de fora:** as duas linhas de log do legado na restauração ("corrente com buraco" e "download emitido"): a aplicação só tem porta de log nas tarefas. Anotado como pendência do módulo.

## 1. Objetivo

Trazer **todas** as regras do backup para o sistema novo, sem banco, sem Nest e sem HTTP: o ciclo semanal, quem tem direito, o servidor atual, o trial, a decisão de envio, a corrente da restauração, a situação no painel e as tarefas de limpeza. Cada ação vira um caso de uso testado com portas em memória.

## 2. Escopo

**Dentro:** `dominio/` (regras puras e erros); `aplicacao/portas/` (6 portas); `aplicacao/` (8 casos de uso das rotas + 5 das tarefas); versões em memória das portas e os testes.

**Fora:** SQL, R2, controllers (SPEC-03); registro das tarefas no agendador (SPEC-04).

## 3. Arquivos afetados

Todos em `apps/api/src/modulos/backup/` (criar):

| Arquivo | O quê |
|---------|-------|
| `dominio/constantes.ts` | Números da regra (§6.1) |
| `dominio/ciclo.ts` | `cicloAtual(agora)`, `inicioDoDiaEmSaoPaulo(agora)` |
| `dominio/tipos.ts` | `RegistroDeBackup`, `SituacaoDaLicenca`, `TipoDeBackup`, `StatusDoBackup`, `OrigemDoEnvio` |
| `dominio/erros.ts` | Uma função por código de erro, com a mensagem exata (§6.3) |
| `dominio/direito-ao-backup.ts` | `motivoDeBloqueio(licenca, contexto, agora)` |
| `dominio/servidor-atual.ts` | `conferirMaquina(...)` |
| `dominio/decidir-envio.ts` | A ordem das checagens do envio (§6.5) |
| `dominio/chave-no-bucket.ts` | `montarChave(...)`, `prefixoDaLicenca(...)` |
| `dominio/corrente.ts` | `cortarNoPrimeiroBuraco(...)` |
| `dominio/situacao-no-painel.ts` | `situacaoDaLicenca(...)`, ordenação e resumo |
| `dominio/formatar.ts` | `formatarTamanho(bytes)`, `nomeDoArquivoDeDownload(...)` |
| `aplicacao/portas/backup-repositorio.ts` | Porta |
| `aplicacao/portas/licencas-do-backup.ts` | Porta (acordo D-05) |
| `aplicacao/portas/armazenamento-na-nuvem.ts` | Porta |
| `aplicacao/portas/registro-de-auditoria.ts` | Porta (acordo D-06) |
| `aplicacao/portas/relogio.ts` | Porta (acordo D-08) |
| `aplicacao/portas/diario.ts` | Porta de log das tarefas (`info`, `aviso`, `erro`); implementada na SPEC-04 |
| `aplicacao/opcoes-do-backup.ts` | `{ limiteDiario }` (vem da configuração, injetado pelo módulo) |
| `aplicacao/conferir-maquina.ts` | Revogação (acordo D-07) |
| `aplicacao/consultar-status.ts` | `/status` |
| `aplicacao/solicitar-envio.ts` | `url-upload` / `envios` |
| `aplicacao/confirmar-envio.ts` | `confirmar` |
| `aplicacao/solicitar-restauracao.ts` | `url-download` do ERP / `restauracoes` |
| `aplicacao/montar-painel.ts` | `GET /backups` |
| `aplicacao/listar-eventos.ts` | `GET /backups/:id/eventos` |
| `aplicacao/baixar-pelo-suporte.ts` | `POST /backups/:id/url-download` |
| `aplicacao/tarefas/fechar-envios-pendurados.ts` | Tarefa |
| `aplicacao/tarefas/verificar-integridade.ts` | Tarefa |
| `aplicacao/tarefas/rotacionar-ciclos.ts` | Tarefa |
| `aplicacao/tarefas/aplicar-retencao.ts` | Tarefa (inclui a poda de eventos) |
| `aplicacao/tarefas/remover-orfaos.ts` | Tarefa |
| `testes/em-memoria/*.ts` | As 5 portas em memória e fábricas de dados (`umaLicenca`, `umRegistro`) |
| `testes/*.test.ts` | §10 |

## 4. Contrato da API

Nenhuma rota nesta spec. Os casos de uso devolvem objetos **com os mesmos campos e valores** que o legado devolve hoje (a SPEC-03 embrulha em `{ data }`; a SPEC-05 devolve puro). As datas saem como `Date` (o JSON as transforma em texto ISO igual ao legado).

## 5. Dados e eventos

Sem banco. Nenhum evento publicado (acordo D-20).

## 6. Especificação técnica

### 6.1. Constantes (`dominio/constantes.ts`)

```ts
// Números da regra, copiados do legado (acordo D-10). Cada um com o motivo, em uma linha.
export const TTL_ENVIO_SEGUNDOS = 30 * 60                     // URL de envio vale 30 min (loja com internet lenta)
export const TTL_DOWNLOAD_SEGUNDOS = 5 * 60                   // URL de download vale 5 min (vazada, entrega o banco do cliente)
export const MINUTOS_DO_LOCK = Math.ceil(TTL_ENVIO_SEGUNDOS / 60)        // lock entre as máquinas = validade da URL
export const MINUTOS_ATE_PENDURADO = Math.round(TTL_ENVIO_SEGUNDOS / 60) + 30  // sempre MAIOR que o TTL
export const QUEDA_SUSPEITA = 0.5                             // full com menos da metade do anterior é suspeito
export const HORAS_ATE_ATRASADO = 36                          // painel: atrasado depois de 36 h
export const RETENCAO_DIAS = 90                               // licença inativa perde o backup depois de 90 dias
export const RETENCAO_EVENTOS_DIAS = 180                      // poda das linhas de histórico
export const CICLOS_A_MANTER = 1                              // 1 ciclo antigo de reserva
export const TAMANHO_MINIMO_BYTES = 1024
export const TAMANHO_MAXIMO_BYTES = 5 * 1024 * 1024 * 1024    // limite do PUT único do S3/R2 (acordo D-11)
export const EVENTOS_NO_STATUS = 30
export const EVENTOS_NO_PAINEL = 50
```

O limite diário **não** está aqui: vem da configuração (`BACKUP_LIMITE_DIARIO`, padrão 4) por `OpcoesDoBackup`.

### 6.2. Ciclo (`dominio/ciclo.ts`)

Mesma lógica de `cicloAtual` e `inicioDoDiaSaoPaulo` de `packages/database/src/repositories/backup.repository.ts`, recebendo `agora: Date` por parâmetro (nunca `new Date()` dentro do domínio):

```ts
// Ciclo = a SEGUNDA-FEIRA da semana, no fuso de São Paulo, em 'AAAA-MM-DD'.
export function cicloAtual(agora: Date): string {
  // 1º descobre que dia é em São Paulo (domingo 22h em SP já é segunda em UTC).
  const hojeEmSaoPaulo = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(agora)                                            // ex.: '2026-12-01'
  // 2º faz conta de calendário em UTC (UTC não tem horário de verão para atrapalhar).
  const dia = new Date(`${hojeEmSaoPaulo}T00:00:00Z`)
  const diasDesdeSegunda = (dia.getUTCDay() + 6) % 7          // domingo → 6, segunda → 0
  dia.setUTCDate(dia.getUTCDate() - diasDesdeSegunda)
  return dia.toISOString().slice(0, 10)
}
```

`inicioDoDiaEmSaoPaulo(agora)` devolve o instante (UTC) da meia-noite de São Paulo daquele dia, como o legado.

### 6.3. Erros (`dominio/erros.ts`)

Cada função devolve um `ErroDeNegocio` com o **texto exato** do legado (acordo D-10):

| Função | `codigo` | Tipo | Mensagem |
|--------|----------|------|----------|
| `licencaNaoEncontrada()` | `BACKUP_LICENCA_NAO_ENCONTRADA` | `NAO_ENCONTRADO` | `Licença não encontrada.` |
| `maquinaRevogadaNoToken()` | `LICENCA_HWID_REVOGADO` | `NAO_AUTENTICADO` | `Esta máquina não é mais o servidor desta licença.` |
| `hwidAusente()` | `BACKUP_HWID_AUSENTE` | `PROIBIDO` | `O token não tem a identificação da máquina.` |
| `hwidDivergente()` | `BACKUP_HWID_DIVERGENTE` | `PROIBIDO` | `HWID informado não corresponde ao da sessão autenticada.` |
| `naoEhOServidor()` | `BACKUP_MAQUINA_REVOGADA` | `PROIBIDO` | `Esta máquina não é mais o servidor desta licença. O backup só é aceito do servidor atual.` |
| `planoInativo(mensagem)` | `BACKUP_PLANO_INATIVO` | `PROIBIDO` | a do motivo (§6.4) |
| `trialLimite()` | `BACKUP_TRIAL_LIMITE` | `PROIBIDO` | `O período de teste permite um backup completo. Assine para ter backups contínuos.` |
| `cicloDivergente(corrente, enviado)` | `BACKUP_CICLO_DIVERGENTE` | `CONFLITO` | `O ciclo corrente é ${corrente}, não ${enviado}. Releia o /status antes de enviar.` |
| `fullObrigatorio(ciclo)` | `BACKUP_FULL_OBRIGATORIO` | `CONFLITO` | `O ciclo ${ciclo} ainda não tem full confirmado. O próximo envio precisa ser full.` |
| `fullJaExiste(ciclo)` | `BACKUP_FULL_JA_EXISTE` | `CONFLITO` | `O ciclo ${ciclo} já tem full confirmado. Envie fragmento até a próxima segunda.` |
| `tamanhoSuspeito(novo, anterior)` | `BACKUP_TAMANHO_SUSPEITO` | `CONFLITO` | `Full de ${formatarTamanho(novo)} é muito menor que o anterior (${formatarTamanho(anterior)}). Envio automático recusado para não autorizar a limpeza do ciclo antigo. Se a redução é esperada, refaça pelo botão manual.` |
| `limiteDiario(limite)` | `BACKUP_LIMITE_DIARIO` | `LIMITE_EXCEDIDO` | `Limite de ${limite} envios por dia já atingido nesta licença. Tente amanhã.` |
| `envioNaoEncontrado()` | `BACKUP_NAO_ENCONTRADO` | `NAO_ENCONTRADO` | `Upload não encontrado para esta licença.` |
| `arquivoAusente()` | `BACKUP_ARQUIVO_AUSENTE` | `CONFLITO` | `O arquivo não foi encontrado na nuvem. Refaça o envio.` |
| `tamanhoDivergente()` | `BACKUP_TAMANHO_DIVERGENTE` | `CONFLITO` | `O arquivo na nuvem tem tamanho diferente do informado. Refaça o envio.` |
| `nenhumBackupNoCiclo(ciclo)` | `BACKUP_INEXISTENTE` | `NAO_ENCONTRADO` | `Nenhum backup confirmado no ciclo ${ciclo} para esta licença.` |
| `backupNaoDisponivel()` | `BACKUP_INEXISTENTE` | `NAO_ENCONTRADO` | `O backup registrado não está mais disponível na nuvem.` |
| `correnteSemFull(ciclo)` | `BACKUP_CORRENTE_SEM_FULL` | `CONFLITO` | `O ciclo ${ciclo} não tem full confirmado — os fragmentos sozinhos não restauram nada.` |
| `eloNaoEncontrado(seq, ciclo)` | `BACKUP_ELO_NAO_ENCONTRADO` | `NAO_ENCONTRADO` | `Nenhum elo de sequência ${seq} confirmado no ciclo ${ciclo} desta licença.` |
| `naoConfigurado()` | `BACKUP_NAO_CONFIGURADO` | `INDISPONIVEL` | `Backup em nuvem não está configurado neste servidor.` |

`formatarTamanho`: `< 1024` → `"N bytes"`; `< 1 MB` → `"N.N KB"`; senão `"N.N MB"` (ponto decimal, como o legado).

### 6.4. Direito ao backup (`dominio/direito-ao-backup.ts`)

```ts
export type Operacao = 'envio' | 'download'

// Devolve POR QUE a licença não pode, ou null se pode. Código para o ERP decidir; mensagem para a pessoa.
export function motivoDeBloqueio(
  licenca: Pick<SituacaoDaLicenca, 'status' | 'isTrial' | 'dataVencimento'>,
  contexto: { operacao: Operacao; trialJaTemFull: boolean },
  agora: Date,
): { codigo: string; mensagem: string } | null {
  // Trial (LIC-05): um full e nada mais, só no ENVIO. O download do trial segue a regra da paga.
  if (licenca.isTrial && contexto.operacao === 'envio' && contexto.trialJaTemFull)
    return { codigo: 'TRIAL_BACKUP_USADO', mensagem: 'O período de teste permite um backup completo. Assine para ter backups contínuos.' }
  // Qualquer status que não seja ATIVA bloqueia, e o código carrega o nome do status.
  if (licenca.status !== 'ATIVA')
    return { codigo: `LICENCA_${licenca.status}`, mensagem: `Licença ${licenca.status.toLowerCase()} — backup em nuvem indisponível.` }
  // ATIVA mas com vencimento no passado: mesmo código do status VENCIDA (o cron só não passou ainda).
  if (licenca.dataVencimento && licenca.dataVencimento < agora)
    return { codigo: 'LICENCA_VENCIDA', mensagem: 'Licença vencida — backup em nuvem indisponível até a renovação.' }
  return null
}
```

No envio e no download, um motivo vira erro `BACKUP_TRIAL_LIMITE` (se `TRIAL_BACKUP_USADO`) ou `BACKUP_PLANO_INATIVO` (os outros), com a mensagem do motivo.

### 6.5. Servidor atual e decisão do envio

`conferirMaquina({ hwidDoToken, hwidDoCorpo, servidorRegistrado })` (domínio), na ordem da LIC-05:

1. `hwidDoToken` vazio → `hwidAusente()`.
2. `hwidDoCorpo` informado (só rotas antigas) e diferente → `hwidDivergente()`.
3. `servidorRegistrado` vazio (`null` ou `''`) → devolve `'ASSUMIR'` (o caso de uso grava e repete a checagem com o valor gravado).
4. `servidorRegistrado !== hwidDoToken` → `naoEhOServidor()`.
5. Senão → `'OK'`.

`decidirEnvio(estado)` (domínio) recebe tudo que o caso de uso leu e aplica, **nesta ordem** (LIC-05 `urlUpload`):

| # | Checagem | Resultado |
|---|----------|-----------|
| 1 | Trial e tipo ≠ FULL | `trialLimite()` |
| 2 | `ciclo` enviado ≠ ciclo corrente | `cicloDivergente` |
| 3 | Existe envio `EMITIDO` dentro do lock | `{ acao: 'AGUARDANDO_OUTRO_TERMINAL', desde, hwid, motivo: 'Outro terminal já está enviando o backup de hoje.' }` |
| 4 | `codigoConteudo` = o do último **confirmado** | `{ acao: 'PULAR', motivo: 'Nada mudou desde o último envio confirmado.', chave, ultimoEm }` |
| 5 | Sem full confirmado no ciclo e tipo ≠ FULL | `fullObrigatorio` |
| 6 | Com full confirmado no ciclo e tipo = FULL | `fullJaExiste` |
| 7 | FULL, origem ≠ MANUAL e tamanho < 50% do último full confirmado (ou removido) | `tamanhoSuspeito` |
| 8 | Envios de hoje (sem contar `FALHOU`) ≥ limite | `limiteDiario` |
| 9 | Senão | `{ acao: 'ENVIAR', sequencia }`: 0 para FULL; próxima livre para fragmento |

### 6.6. Portas

```ts
// aplicacao/portas/backup-repositorio.ts — tudo que o backup lê e grava na tabela dele.
export interface BackupRepositorio {
  criar(dados: NovoRegistro): Promise<RegistroDeBackup>
  porId(id: string): Promise<RegistroDeBackup | null>
  marcarConfirmado(id: string, tamanhoRealBytes: number, quando: Date): Promise<void>
  marcarFalhou(id: string, mensagem: string): Promise<void>
  contarEnviosDesde(licencaId: string, inicio: Date): Promise<number>          // status ≠ FALHOU
  ultimoConfirmado(licencaId: string): Promise<RegistroDeBackup | null>
  ultimoFullConfirmadoOuRemovido(licencaId: string): Promise<RegistroDeBackup | null>
  fullConfirmadoDoCiclo(licencaId: string, ciclo: string): Promise<RegistroDeBackup | null>
  correnteDoCiclo(licencaId: string, ciclo: string): Promise<RegistroDeBackup[]>   // CONFIRMADO, por sequência
  envioPendenteDesde(licencaId: string, desde: Date): Promise<RegistroDeBackup | null>
  proximaSequencia(licencaId: string, ciclo: string): Promise<number>          // maior (≠ FALHOU) + 1
  recentes(licencaId: string, limite: number): Promise<RegistroDeBackup[]>
  paraOPainel(falhasDesde: Date): Promise<{ fulls: RegistroDeBackup[]; fragmentos: RegistroDeBackup[]; falhasPorLicenca: Map<string, number> }>
  // usados pelas tarefas:
  pendentesEmitidosAntesDe(limite: Date): Promise<RegistroDeBackup[]>
  confirmadosParaVerificar(): Promise<RegistroDeBackup[]>
  ciclosSuperados(manter: number): Promise<{ licencaId: string; ciclo: string; ids: string[]; chaves: string[] }[]>
  marcarRemovidos(ids: string[]): Promise<void>
  ultimoConfirmadoAntesDe(limite: Date): Promise<{ licencaId: string; clienteId: string; emitidoEm: Date }[]>  // um por licença
  apagarDaLicenca(licencaId: string): Promise<void>
  contarEventosAntesDe(limite: Date): Promise<number>
  podarEventosAntesDe(limite: Date): Promise<number>
}
```

```ts
// aplicacao/portas/licencas-do-backup.ts — o que o backup precisa saber da licença (acordo D-05).
export interface LicencasDoBackup {
  porId(licencaId: string): Promise<SituacaoDaLicenca | null>      // status, trial, vencimento, servidor, cliente
  hwidRevogado(licencaId: string, hwid: string): Promise<boolean>
  assumirServidorSeVazio(licencaId: string, hwid: string): Promise<string | null>  // ADR-002
  paraOPainel(): Promise<LicencaNoPainel[]>                          // todas, mais novas primeiro
  todosOsIds(): Promise<string[]>
  statusDe(ids: string[]): Promise<Map<string, string>>
}
```

`ArmazenamentoNaNuvem` (`configurado`, `gerarUrlDeEnvio`, `gerarUrlDeDownload(chave, nomeArquivo?)`, `conferirObjeto`, `listarPastas`, `removerChaves`, `removerPrefixo(prefixo, { simular })`), `RegistroDeAuditoria` (`registrar({ usuarioId, acao, entidadeNome, entidadeId, descricao, ip })`) e `Relogio` (`agora(): Date`) seguem os métodos do `StorageService` e do `registrarLog` do legado.

### 6.7. Casos de uso

Todos são classes com `executar(entrada)` e recebem as portas no construtor.

| Caso de uso | Entrada | Passos (resumo; a regra está no domínio) |
|-------------|---------|------------------------------------------|
| `ConferirMaquina` | `{ licencaId, hwid }` | `hwid` presente e `hwidRevogado` → `maquinaRevogadaNoToken()` |
| `ConsultarStatus` | `{ licencaId, hwidDoToken }` | licença (404) → `conferirMaquina` (assume se vazio) → motivo pela regra do **envio** → monta o objeto do `/status` com os 11 campos do legado (`planoPermiteBackup`, `motivoBloqueio`, `codigoBloqueio`, `limiteDiario`, `enviadosHoje`, `tamanhoMaximoBytes`, `cicloCorrente`, `fullDoCicloConfirmado`, `envioEmAndamento`, `corrente`, `historicoEventos`) |
| `SolicitarEnvio` | `{ licencaId, hwidDoToken, hwidDoCorpo?, tipo, ciclo, tamanhoBytes, codigoConteudo, origem }` | licença (404) → máquina → motivo de **envio** → `decidirEnvio` → se ENVIAR: assina a URL **antes** de gravar a linha (a linha conta cota e segura o lock) → grava → `{ acao: 'ENVIAR', uploadId, url, chave, ciclo, sequencia, metodo: 'PUT', headers: { 'Content-Type': 'application/zip', 'Content-Length': '<tamanho>' }, expiraEm }` |
| `ConfirmarEnvio` | `{ licencaId, uploadId, ok, erro? }` | registro da licença (404) → `ok: false`: marca falha com `erro ?? 'Falha reportada pelo ERP.'` e devolve `{ confirmado: false, motivo: 'Falha registrada.' }` → confere o objeto no bucket: ausente → marca falha "Arquivo não encontrado na nuvem após o upload." e `arquivoAusente()`; tamanho ≠ → marca falha "Tamanho divergente: reservado X, encontrado Y." e `tamanhoDivergente()` → marca confirmado → `{ confirmado: true, uploadId, tamanhoBytes, confirmadoEm }` |
| `SolicitarRestauracao` | `{ licencaId, hwidDoToken, hwidDoCorpo?, ciclo? }` | licença → máquina → motivo de **download** → corrente do ciclo (vazia → `nenhumBackupNoCiclo`) → primeiro elo não é FULL seq 0 → `correnteSemFull` → confere cada elo → `cortarNoPrimeiroBuraco` (nada sobra → `backupNaoDisponivel`) → assina cada URL → `{ ciclo, arquivos, indisponiveis, cadeiaCompleta, restauraAte, totalBytes, expiraEm }` (expiraEm = a menor) |
| `MontarPainel` | — | licenças + `paraOPainel(agora − 7 dias)` → `situacaoDaLicenca` por licença → ordena (NUNCA, ATRASADO, EM_DIA, NAO_ELEGIVEL; dentro do grupo, mais horas primeiro) → `{ resumo, itens }` com os campos do legado |
| `ListarEventos` | `{ licencaId }` | licença (404) → últimos 50 → `{ licencaId, prefixo, eventos }` |
| `BaixarPeloSuporte` | `{ licencaId, usuarioId, ip, ciclo?, sequencia? }` | licença (404) → elo `sequencia ?? 0` do ciclo (`eloNaoEncontrado`) → objeto (`backupNaoDisponivel`) → nome do arquivo → URL com `Content-Disposition` → **auditoria** `BACKUP_DOWNLOAD` com a mesma descrição do legado → objeto de resposta do legado |

Toda operação que usa o bucket checa `armazenamento.configurado` primeiro e lança `naoConfigurado()` (como o legado, que lança ao montar o cliente S3).

### 6.8. Tarefas (`aplicacao/tarefas/`)

Mesma lógica do `cron.service.ts` do legado, com o relógio e o modo `simular` (que percorre tudo sem apagar):

| Tarefa | Regra |
|--------|-------|
| `FecharEnviosPendurados` | `EMITIDO` antes de `agora − MINUTOS_ATE_PENDURADO` → falha "URL expirou sem confirmação do ERP." |
| `VerificarIntegridade` | Para cada confirmado: objeto ausente → lista no log de erro; tamanho diferente → aviso. **Não** conserta nada |
| `RotacionarCiclos` | Para cada ciclo superado (manter 1): reconfere o full do ciclo corrente **no bucket**; ausente → não apaga e avisa; presente → apaga as chaves (lista explícita, nunca prefixo) e marca `REMOVIDO` |
| `AplicarRetencao` | Licenças com último confirmado antes de `agora − 90 dias` e status ≠ `ATIVA` → apaga o prefixo da licença e as linhas; depois poda eventos com mais de 180 dias |
| `RemoverOrfaos` | Pastas `clientes/<cliente>/<licenca>/` cuja licença não existe mais → apaga o prefixo. **Trava:** lista de licenças vazia → aborta |

Cada tarefa devolve um resumo (`{ afetados, ... }`) e escreve no log pelo relógio e por uma porta de log mínima (`Diario`: `info`, `aviso`, `erro`), implementada na SPEC-04.

## 7. Decisões desta spec

1. A revogação (`ConferirMaquina`) é um caso de uso separado, chamado por um guard do módulo **antes** da validação do corpo (SPEC-03), porque no legado o guard roda antes de tudo.
2. `MontarPainel` recebe as licenças pela porta `LicencasDoBackup` e as linhas pelo repositório: a junção acontece no caso de uso, não em SQL entre tabelas de módulos diferentes.
3. `AplicarRetencao` filtra o status da licença no caso de uso (`statusDe`), em vez de um `JOIN` com `licencas`, pelo mesmo motivo.
4. Os textos das mensagens são cópia literal do legado; mudá-los é mudança de contrato (regra `api-contract` §8).

## 8. Ajustes em outras specs

Nenhum.

## 9. Critérios de aceite

- [x] Nenhum arquivo de `dominio/` importa algo além do próprio domínio e de `plataforma/erros/erro-de-negocio.ts`
- [x] Nenhum `new Date()` ou `Date.now()` em `dominio/` nem em `aplicacao/` (o relógio vem pela porta)
- [x] Toda mensagem da tabela §6.3 é igual, caractere por caractere, à do legado (conferida texto a texto contra o legado com LIC-05 em 2026-12-01; a prova pelas gravações vem com a SPEC-01 e a SPEC-05)
- [x] Testes da §10 passando com portas em memória (`npm run test:unidade`)

## 10. Casos de teste

### 10.1. `testes/ciclo.test.ts`

1. Segunda 00:00 em SP → o próprio dia.
2. Domingo 22:00 em SP (segunda 01:00 UTC) → a segunda **anterior**.
3. Quarta → a segunda da mesma semana; virada de mês e de ano.
4. `inicioDoDiaEmSaoPaulo` às 23:59 em SP → meia-noite daquele dia (03:00 UTC).

### 10.2. `testes/direito-ao-backup.test.ts`

1. Ativa, sem vencimento → `null`.
2. `SUSPENSA`, `REVOGADA`, `BLOQUEADA`, `VENCIDA`, `AGUARDANDO` → `LICENCA_<STATUS>` com a mensagem em minúsculas.
3. Ativa com vencimento ontem → `LICENCA_VENCIDA`.
4. Trial sem full, envio → `null`; trial com full, envio → `TRIAL_BACKUP_USADO`; trial com full, download → `null`.

### 10.3. `testes/decidir-envio.test.ts`

Um caso por linha da tabela §6.5 (9 casos) e mais: (10) a ordem — com lock **e** ciclo divergente, vence o ciclo; (11) com lock **e** código igual, vence o lock; (12) tamanho exatamente 50% → aceito; (13) envio que falhou não conta no limite; (14) próxima sequência ignora linhas `FALHOU`.

### 10.4. `testes/servidor-atual.test.ts`

Os 5 passos da §6.5, mais: servidor `''` (texto vazio) conta como vazio.

### 10.5. `testes/solicitar-envio.test.ts` (portas em memória)

1. Servidor vazio → grava o servidor e responde ENVIAR.
2. Duas chamadas simultâneas com servidor vazio e hwids diferentes → só uma assume; a outra recebe `BACKUP_MAQUINA_REVOGADA`.
3. Assinatura da URL falha → **nenhuma** linha criada.
4. Resposta ENVIAR tem `headers['Content-Length']` igual ao tamanho, em texto.
5. Bucket não configurado → `BACKUP_NAO_CONFIGURADO`, nenhuma linha criada.

### 10.6. `testes/confirmar-envio.test.ts`

Os 5 caminhos da §6.7 e: confirmação de um `uploadId` de outra licença → 404 sem tocar na linha.

### 10.7. `testes/consultar-status.test.ts`

1. Os 11 campos presentes e com os tipos certos.
2. `historicoEventos` com no máximo 30, mais novos primeiro.
3. Trial com full → `planoPermiteBackup: false`, `codigoBloqueio: TRIAL_BACKUP_USADO`.

### 10.8. `testes/solicitar-restauracao.test.ts`

1. Corrente completa → `cadeiaCompleta: true`, `indisponiveis: []`, `totalBytes` = soma.
2. Elo 2 de 4 ausente → arquivos 0 e 1, `indisponiveis: [2]`, `restauraAte` = data do elo 1.
3. `expiraEm` é a menor das URLs.
4. Só fragmentos → `BACKUP_CORRENTE_SEM_FULL`.

### 10.9. `testes/montar-painel.test.ts`

1. Licença sem backup e elegível → `NUNCA`, primeiro da lista.
2. Último elo há 40 h → `ATRASADO`; há 10 h → `EM_DIA`; trial → `NAO_ELEGIVEL`.
3. Fragmento de ciclo diferente do full não entra na corrente nem nos bytes.
4. `prefixo` = `clientes/<clienteId>/<licencaId>/`.

### 10.10. `testes/baixar-pelo-suporte.test.ts`

1. Sem `sequencia` → o full; nome do arquivo `jose-da-silva-full-2026-11-30.zip` para "José da Silva" (sem acento, minúsculas).
2. Grava a auditoria com `acao: BACKUP_DOWNLOAD`, usuário, IP e a descrição do legado.
3. Elo inexistente → `BACKUP_ELO_NAO_ENCONTRADO`; objeto ausente → `BACKUP_INEXISTENTE`; nenhum dos dois grava auditoria.

### 10.11. `testes/tarefas.test.ts`

1. Pendurado há 61 min → falha; há 59 → fica.
2. Rotação com full corrente ausente do bucket → não apaga nada.
3. Rotação normal → apaga só as chaves do ciclo superado e marca `REMOVIDO`; mantém 1 ciclo antigo.
4. Retenção → licença `VENCIDA` com último backup há 91 dias perde o prefixo; `ATIVA` com 91 dias fica.
5. Órfãos com lista de licenças vazia → aborta sem apagar.
6. Modo `simular` em rotação, retenção e órfãos → nada apagado, contagem igual à do modo real.
