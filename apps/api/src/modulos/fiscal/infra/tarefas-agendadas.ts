// ============================================================================
// Liga ou desliga a tarefa do fiscal no agendador (pg-boss), no boot
// (fiscal FIS-07 §6.3.6; mesmo molde de modulos/backup/infra/tarefas-agendadas.ts).
//
// A reconciliação nasce DESLIGADA (FISCAL_RECONCILIACAO_ATIVA=false): o admin liga
// depois de conferir em homologação.
// A vigia do token da NotaBig (FIS-11) liga SOZINHA quando a NotaBig está configurada:
// ela só lê, e ficar desligada sem querer seria pior (o token vencido para toda a emissão).
// ============================================================================
import { Inject, Injectable, type OnApplicationBootstrap } from '@nestjs/common'
import { AGENDADOR, type Agendador } from '../../../plataforma/agendador/agendador'
import { CONFIGURACAO, type Configuracao } from '../../../plataforma/config/configuracao'
import type { Diario } from '../aplicacao/portas/diario'
import { ReconciliarNotasPendentes } from '../aplicacao/tarefas/reconciliar-notas-pendentes'
import { VigiarTokenDaNotabig } from '../aplicacao/tarefas/vigiar-token-da-notabig'

// Token da porta Diario do fiscal (o Nest precisa de um nome para entregar uma interface).
// Mora aqui (e o fiscal.module.ts reexporta), para este arquivo não importar o módulo (evita ciclo).
export const DIARIO = Symbol('DiarioDoFiscal')

// A tarefa: a cada 10 minutos (fuso de São Paulo, o do agendador), no máximo 5 minutos por execução.
export const TAREFA_RECONCILIAR = { nome: 'fiscal.reconciliar-notas-pendentes', cron: '*/10 * * * *', limiteEmSegundos: 300 }

// A vigia do token (FIS-11 §6.3.3): todo dia às 08h15 (São Paulo), no máximo 1 minuto por execução.
export const TAREFA_VIGIAR_TOKEN = { nome: 'fiscal.vigiar-token-da-notabig', cron: '15 8 * * *', limiteEmSegundos: 60 }

// "onApplicationBootstrap" roda depois que todos os módulos iniciaram (o pg-boss já está de pé).
@Injectable()
export class TarefasAgendadasDoFiscal implements OnApplicationBootstrap {
  constructor(
    @Inject(AGENDADOR) private readonly agendador: Agendador,
    // Só as duas variáveis que decidem: a da reconciliação e a URL da NotaBig (para a vigia).
    @Inject(CONFIGURACAO) private readonly config: Pick<Configuracao, 'FISCAL_RECONCILIACAO_ATIVA' | 'NOTABIG_URL_BASE'>,
    private readonly reconciliar: ReconciliarNotasPendentes,
    private readonly vigiar: VigiarTokenDaNotabig,
    @Inject(DIARIO) private readonly diario: Diario,
  ) {}

  async onApplicationBootstrap() {
    // As duas tarefas são independentes: uma não pode impedir a outra de ser ligada.
    await this.ligarReconciliacao()
    await this.ligarVigiaDoToken()
  }

  private async ligarReconciliacao() {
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

  private async ligarVigiaDoToken() {
    // Sem NotaBig configurada não há token para vigiar: remove a agenda (pode ter ficado de um boot antigo).
    if (!this.config.NOTABIG_URL_BASE) {
      await this.agendador.remover(TAREFA_VIGIAR_TOKEN.nome)
      return
    }
    await this.agendador.registrar({ ...TAREFA_VIGIAR_TOKEN, executar: async () => { await this.vigiar.executar() } })
    this.diario.info('[fiscal] vigia do token da NotaBig LIGADA (todo dia às 08h15)')
  }
}
