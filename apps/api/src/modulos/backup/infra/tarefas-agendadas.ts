// ============================================================================
// Liga ou desliga as tarefas do backup no agendador (pg-boss), no boot
// (SPEC-04 §6.2; acordo D-18).
//
// Rotação e retenção APAGAM arquivos do bucket: nunca podem rodar no legado e no
// sistema novo ao mesmo tempo. Por isso nascem DESLIGADAS
// (BACKUP_TAREFAS_ATIVAS=false) e só ligam na virada, quando o legado desliga
// as dele (BACKUP_TAREFAS_NO_LEGADO=false, SPEC-06).
// ============================================================================
import { Inject, Injectable, type OnApplicationBootstrap } from '@nestjs/common'
import { AGENDADOR, type Agendador } from '../../../plataforma/agendador/agendador'
import { CONFIGURACAO, type Configuracao } from '../../../plataforma/config/configuracao'
import type { Diario } from '../aplicacao/portas/diario'
import { FecharEnviosPendurados } from '../aplicacao/tarefas/fechar-envios-pendurados'
import { RotinaDiariaDoBackup } from '../aplicacao/tarefas/rotina-diaria'

// Token da porta Diario (o Nest precisa de um nome para entregar uma interface).
export const DIARIO = Symbol('Diario')

// As duas tarefas, com o cron no fuso de São Paulo (o agendador já usa esse fuso).
export const TAREFA_PENDURADOS = { nome: 'backup.fechar-envios-pendurados', cron: '*/10 * * * *' } // a cada 10 minutos
export const TAREFA_ROTINA_DIARIA = { nome: 'backup.rotina-diaria', cron: '0 1 * * *' } //          todo dia à 01:00

// "onApplicationBootstrap" roda depois que todos os módulos iniciaram (o pg-boss já está de pé).
@Injectable()
export class TarefasAgendadasDoBackup implements OnApplicationBootstrap {
  constructor(
    @Inject(AGENDADOR) private readonly agendador: Agendador,
    @Inject(CONFIGURACAO) private readonly config: Pick<Configuracao, 'BACKUP_TAREFAS_ATIVAS'>,
    private readonly rotinaDiaria: RotinaDiariaDoBackup,
    private readonly fecharPendurados: FecharEnviosPendurados,
    @Inject(DIARIO) private readonly diario: Diario,
  ) {}

  async onApplicationBootstrap() {
    if (!this.config.BACKUP_TAREFAS_ATIVAS) {
      // Desligadas (padrão até a virada): REMOVE as agendas, caso tenham sido ligadas antes.
      // Só "não registrar" deixaria a agenda antiga gravada no banco do pg-boss (SPEC-04 §7.2).
      for (const tarefa of [TAREFA_PENDURADOS, TAREFA_ROTINA_DIARIA]) await this.agendador.remover(tarefa.nome)
      this.diario.info('[backup] tarefas do backup DESLIGADAS (BACKUP_TAREFAS_ATIVAS=false); o legado cuida delas')
      return
    }
    // "async () => { await ... }": o agendador espera uma função que não devolve nada.
    await this.agendador.registrar({ ...TAREFA_PENDURADOS, executar: async () => { await this.fecharPendurados.executar() } })
    await this.agendador.registrar({ ...TAREFA_ROTINA_DIARIA, executar: () => this.rotinaDiaria.executar() })
    // A linha aparece nos DOIS casos, para o "pm2 logs" mostrar o estado sem depender da falta de uma linha.
    this.diario.info('[backup] tarefas do backup LIGADAS')
  }
}
