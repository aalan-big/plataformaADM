// ============================================================================
// Módulo Nest do backup (SPEC-03 §6.6 e SPEC-04): liga cada porta à
// implementação de verdade e monta os casos de uso e as tarefas agendadas.
//
// Os casos de uso são classes comuns (sem decorators do Nest): aqui eles são
// criados com "useFactory", recebendo as portas pelo "token" de cada uma.
// Um token é só um nome único (Symbol) pelo qual se pede uma interface ao Nest,
// já que interfaces do TypeScript não existem quando o código roda.
// ============================================================================
import { Module, type Provider } from '@nestjs/common'
import type { Logger } from 'pino'
import { BancoDeDados } from '../../plataforma/banco/banco-de-dados'
import { CONFIGURACAO, type Configuracao } from '../../plataforma/config/configuracao'
import { LOGGER } from '../../plataforma/logs/logger'
import { BaixarPeloSuporte } from './aplicacao/baixar-pelo-suporte'
import { ConferirMaquina } from './aplicacao/conferir-maquina'
import { ConfirmarEnvio } from './aplicacao/confirmar-envio'
import { ConsultarStatus } from './aplicacao/consultar-status'
import { ListarEventos } from './aplicacao/listar-eventos'
import { MontarPainel } from './aplicacao/montar-painel'
import type { OpcoesDoBackup } from './aplicacao/opcoes-do-backup'
import type { Relogio } from './aplicacao/portas/relogio'
import { SolicitarEnvio } from './aplicacao/solicitar-envio'
import { SolicitarRestauracao } from './aplicacao/solicitar-restauracao'
import { AplicarRetencao } from './aplicacao/tarefas/aplicar-retencao'
import { FecharEnviosPendurados } from './aplicacao/tarefas/fechar-envios-pendurados'
import { RemoverOrfaos } from './aplicacao/tarefas/remover-orfaos'
import { RotacionarCiclos } from './aplicacao/tarefas/rotacionar-ciclos'
import { RotinaDiariaDoBackup } from './aplicacao/tarefas/rotina-diaria'
import { VerificarIntegridade } from './aplicacao/tarefas/verificar-integridade'
import { BackupsController } from './http/backups.controller'
import { ErpBackupsController } from './http/erp-backups.controller'
import { MaquinaNaoRevogadaGuard } from './http/maquina-nao-revogada.guard'
import { ArmazenamentoR2 } from './infra/armazenamento-r2'
import { DiarioPino } from './infra/diario-pino'
import { BackupRepositorioSql } from './infra/legado/backup-repositorio-sql'
import { LicencasDoBackupSql } from './infra/legado/licencas-do-backup-sql'
import { RegistroDeAuditoriaSql } from './infra/legado/registro-de-auditoria-sql'
import { RelogioDoSistema } from './infra/relogio-do-sistema'
import { DIARIO, TarefasAgendadasDoBackup } from './infra/tarefas-agendadas'

// Os tokens das portas do backup.
export const BACKUP_REPOSITORIO = Symbol('BackupRepositorio')
export const LICENCAS_DO_BACKUP = Symbol('LicencasDoBackup')
export const ARMAZENAMENTO_NA_NUVEM = Symbol('ArmazenamentoNaNuvem')
export const REGISTRO_DE_AUDITORIA = Symbol('RegistroDeAuditoria')
export const RELOGIO = Symbol('Relogio')
export const OPCOES_DO_BACKUP = Symbol('OpcoesDoBackup')

// Atalho: "para criar <Classe>, chame new Classe(...) com estas dependências, nesta ordem".
// (A ordem de "dependencias" é a ordem dos parâmetros do construtor.)
function casoDeUso<T>(Classe: new (...args: never[]) => T, dependencias: (symbol | Function)[]): Provider {
  return { provide: Classe, useFactory: (...portas: never[]) => new Classe(...portas), inject: dependencias }
}

// As portas → implementações de verdade (os testes trocam estas por versões em memória).
const portas: Provider[] = [
  { provide: RELOGIO, useClass: RelogioDoSistema },
  { provide: BACKUP_REPOSITORIO, useFactory: (banco: BancoDeDados) => new BackupRepositorioSql(banco), inject: [BancoDeDados] },
  { provide: LICENCAS_DO_BACKUP, useFactory: (banco: BancoDeDados) => new LicencasDoBackupSql(banco), inject: [BancoDeDados] },
  {
    provide: REGISTRO_DE_AUDITORIA,
    useFactory: (banco: BancoDeDados, relogio: Relogio, logger: Logger) => new RegistroDeAuditoriaSql(banco, relogio, logger),
    inject: [BancoDeDados, RELOGIO, LOGGER],
  },
  {
    provide: ARMAZENAMENTO_NA_NUVEM,
    useFactory: (config: Configuracao, logger: Logger, relogio: Relogio) => new ArmazenamentoR2(config, logger, relogio),
    inject: [CONFIGURACAO, LOGGER, RELOGIO],
  },
  // O diário das tarefas escreve no log da API (pino).
  { provide: DIARIO, useFactory: (logger: Logger) => new DiarioPino(logger), inject: [LOGGER] },
  {
    provide: OPCOES_DO_BACKUP,
    useFactory: (config: Configuracao): OpcoesDoBackup => ({ limiteDiario: config.BACKUP_LIMITE_DIARIO }),
    inject: [CONFIGURACAO],
  },
]

// Os casos de uso, cada um com as portas que o construtor dele pede.
const casosDeUso: Provider[] = [
  casoDeUso(ConferirMaquina, [LICENCAS_DO_BACKUP]),
  casoDeUso(ConsultarStatus, [LICENCAS_DO_BACKUP, BACKUP_REPOSITORIO, RELOGIO, OPCOES_DO_BACKUP]),
  casoDeUso(SolicitarEnvio, [LICENCAS_DO_BACKUP, BACKUP_REPOSITORIO, ARMAZENAMENTO_NA_NUVEM, RELOGIO, OPCOES_DO_BACKUP]),
  casoDeUso(ConfirmarEnvio, [BACKUP_REPOSITORIO, ARMAZENAMENTO_NA_NUVEM, RELOGIO]),
  casoDeUso(SolicitarRestauracao, [LICENCAS_DO_BACKUP, BACKUP_REPOSITORIO, ARMAZENAMENTO_NA_NUVEM, RELOGIO, DIARIO]),
  casoDeUso(MontarPainel, [LICENCAS_DO_BACKUP, BACKUP_REPOSITORIO, RELOGIO]),
  casoDeUso(ListarEventos, [LICENCAS_DO_BACKUP, BACKUP_REPOSITORIO]),
  casoDeUso(BaixarPeloSuporte, [LICENCAS_DO_BACKUP, BACKUP_REPOSITORIO, ARMAZENAMENTO_NA_NUVEM, REGISTRO_DE_AUDITORIA, RELOGIO]),
]

// As tarefas de manutenção (SPEC-04): as 5 limpezas, a rotina diária que roda 4 delas em ordem,
// e quem liga ou desliga as agendas no boot.
const tarefas: Provider[] = [
  casoDeUso(FecharEnviosPendurados, [BACKUP_REPOSITORIO, RELOGIO, DIARIO]),
  casoDeUso(VerificarIntegridade, [BACKUP_REPOSITORIO, ARMAZENAMENTO_NA_NUVEM, DIARIO]),
  casoDeUso(RotacionarCiclos, [BACKUP_REPOSITORIO, ARMAZENAMENTO_NA_NUVEM, RELOGIO, DIARIO]),
  casoDeUso(AplicarRetencao, [BACKUP_REPOSITORIO, LICENCAS_DO_BACKUP, ARMAZENAMENTO_NA_NUVEM, RELOGIO, DIARIO]),
  casoDeUso(RemoverOrfaos, [LICENCAS_DO_BACKUP, ARMAZENAMENTO_NA_NUVEM, DIARIO]),
  casoDeUso(RotinaDiariaDoBackup, [VerificarIntegridade, RotacionarCiclos, AplicarRetencao, RemoverOrfaos, DIARIO]),
  TarefasAgendadasDoBackup,
]

// O que outros módulos (o legado-erp, na SPEC-05) podem pedir ao Nest.
const exportados = [ConferirMaquina, ConsultarStatus, SolicitarEnvio, ConfirmarEnvio, SolicitarRestauracao, MontarPainel, ListarEventos, BaixarPeloSuporte, MaquinaNaoRevogadaGuard]

@Module({
  controllers: [ErpBackupsController, BackupsController],
  providers: [...portas, ...casosDeUso, ...tarefas, MaquinaNaoRevogadaGuard],
  exports: exportados,
})
export class BackupModule {}
