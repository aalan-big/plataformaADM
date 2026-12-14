// ============================================================================
// Liga ou desliga a tarefa do fiscal no agendador (pg-boss), no boot
// (fiscal FIS-07 §6.3.6; mesmo molde de modulos/backup/infra/tarefas-agendadas.ts).
//
// A reconciliação nasce DESLIGADA (FISCAL_RECONCILIACAO_ATIVA=false): o admin liga
// depois de conferir em homologação.
// ============================================================================
import { Inject, Injectable, type OnApplicationBootstrap } from '@nestjs/common'
import { AGENDADOR, type Agendador } from '../../../plataforma/agendador/agendador'
import { CONFIGURACAO, type Configuracao } from '../../../plataforma/config/configuracao'
import type { Diario } from '../aplicacao/portas/diario'
import { ReconciliarNotasPendentes } from '../aplicacao/tarefas/reconciliar-notas-pendentes'

// Token da porta Diario do fiscal (o Nest precisa de um nome para entregar uma interface).
// Mora aqui (e o fiscal.module.ts reexporta), para este arquivo não importar o módulo (evita ciclo).
export const DIARIO = Symbol('DiarioDoFiscal')

// A tarefa: a cada 10 minutos (fuso de São Paulo, o do agendador), no máximo 5 minutos por execução.
export const TAREFA_RECONCILIAR = { nome: 'fiscal.reconciliar-notas-pendentes', cron: '*/10 * * * *', limiteEmSegundos: 300 }

// "onApplicationBootstrap" roda depois que todos os módulos iniciaram (o pg-boss já está de pé).
@Injectable()
export class TarefasAgendadasDoFiscal implements OnApplicationBootstrap {
  constructor(
    @Inject(AGENDADOR) private readonly agendador: Agendador,
    @Inject(CONFIGURACAO) private readonly config: Pick<Configuracao, 'FISCAL_RECONCILIACAO_ATIVA'>,
    private readonly reconciliar: ReconciliarNotasPendentes,
    @Inject(DIARIO) private readonly diario: Diario,
  ) {}

  async onApplicationBootstrap() {
    if (!this.config.FISCAL_RECONCILIACAO_ATIVA) {
      // Desligada: REMOVE a agenda (só "não registrar" deixaria a antiga gravada no pg-boss).
      await this.agendador.remover(TAREFA_RECONCILIAR.nome)
      this.diario.info('[fiscal] reconciliação de notas pendentes DESLIGADA (FISCAL_RECONCILIACAO_ATIVA=false)')
      return
    }
    // "async () => { await ... }": o agendador espera uma função que não devolve nada.
    await this.agendador.registrar({ ...TAREFA_RECONCILIAR, executar: async () => { await this.reconciliar.executar() } })
    this.diario.info('[fiscal] reconciliação de notas pendentes LIGADA')
  }
}
