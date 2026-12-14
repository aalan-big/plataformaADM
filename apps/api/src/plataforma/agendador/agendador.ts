// ============================================================================
// Agendador de tarefas (acordo da plataforma D-18).
//
// Os módulos agendam tarefas ("todo dia à 01:00") por esta interface, sem
// saber que existe pg-boss. O pg-boss guarda as agendas e a fila no próprio
// PostgreSQL (schema "pgboss") e garante que cada disparo rode UMA vez, mesmo
// com dois processos da API no ar.
// ============================================================================
import { Inject, Injectable, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common'
import { PgBoss } from 'pg-boss' // pacote só-ESM; funciona no nosso CommonJS (acordo F10)
import type { Logger } from 'pino'
import { CONFIGURACAO, type Configuracao } from '../config/configuracao'
import { LOGGER } from '../logs/logger'

// Uma tarefa agendada: um nome único, quando roda e o que faz.
export interface TarefaAgendada {
  // Nome com o prefixo do módulo, para dois módulos nunca disputarem a mesma fila (ex.: 'backup.rotina-diaria').
  nome: string
  // Expressão cron no fuso de São Paulo. Ex.: '0 1 * * *' = todo dia à 01:00; '*/10 * * * *' = a cada 10 minutos.
  cron: string
  // O trabalho em si; normalmente chama um caso de uso do módulo.
  executar: () => Promise<void>
  // Tempo máximo de uma execução, em segundos. Passado isso o pg-boss a dá como perdida. Padrão: 1 hora.
  limiteEmSegundos?: number
}

// A porta que os módulos usam. A camada "infra" do módulo registra as tarefas no boot.
export interface Agendador {
  registrar(tarefa: TarefaAgendada): Promise<void>
  // Tira a agenda do banco. Sem isto, uma tarefa desligada continuaria agendada no pg-boss
  // (a agenda fica gravada no schema pgboss) e os trabalhos se acumulariam na fila sem ninguém executar.
  remover(nome: string): Promise<void>
}
export const AGENDADOR = Symbol('Agendador')

const FUSO = 'America/Sao_Paulo' // o mesmo fuso das regras do projeto (ciclo, limite diário)
const LIMITE_PADRAO_EM_SEGUNDOS = 60 * 60

@Injectable()
export class AgendadorPgBoss implements Agendador, OnModuleInit, OnModuleDestroy {
  private readonly boss: PgBoss

  constructor(
    @Inject(CONFIGURACAO) configuracao: Pick<Configuracao, 'DATABASE_URL'>,
    @Inject(LOGGER) private readonly logger: Logger,
  ) {
    // schema "pgboss": separado do "public" do legado (o db push do legado só olha o "public").
    this.boss = new PgBoss({ connectionString: configuracao.DATABASE_URL, schema: 'pgboss' })
    // Erros internos do pg-boss (ex.: conexão caiu) vão para o log em vez de derrubar o processo.
    this.boss.on('error', erro => this.logger.error({ err: erro }, 'pg-boss: erro interno'))
  }

  // O Nest chama ao iniciar: cria o schema na primeira vez e começa a vigiar as agendas.
  async onModuleInit() {
    await this.boss.start()
  }

  async registrar(tarefa: TarefaAgendada) {
    const opcoes = {
      retryLimit: 0, // tarefa que falha NÃO é repetida sozinha (igual ao @Cron do legado)
      expireInSeconds: tarefa.limiteEmSegundos ?? LIMITE_PADRAO_EM_SEGUNDOS,
    }
    // A fila guarda os trabalhos a fazer; criar de novo uma que já existe não faz nada.
    await this.boss.createQueue(tarefa.nome, opcoes)
    // schedule = "a cada vez que o cron bater, ponha UM trabalho na fila".
    await this.boss.schedule(tarefa.nome, tarefa.cron, null, { ...opcoes, tz: FUSO })
    // work = quem pega o trabalho da fila e executa. Cada trabalho é pego por um processo só.
    await this.boss.work(tarefa.nome, async () => this.executarComLog(tarefa))
  }

  async remover(nome: string) {
    await this.boss.unschedule(nome) // sem agenda com esse nome, não faz nada
  }

  // Só para testes e para rodar uma tarefa sob demanda: põe um trabalho na fila
  // e espera ele terminar (até 30 segundos). Não faz parte da interface Agendador.
  async executarAgora(nome: string): Promise<void> {
    const id = await this.boss.send(nome, {})
    if (!id) throw new Error(`não foi possível pôr "${nome}" na fila`)
    for (let tentativa = 0; tentativa < 120; tentativa++) {
      const trabalho = await this.boss.getJobById(nome, id)
      if (trabalho && ['completed', 'failed', 'cancelled'].includes(trabalho.state)) return
      await new Promise(resolve => setTimeout(resolve, 250))
    }
    throw new Error(`"${nome}" não terminou em 30 segundos`)
  }

  // Roda a tarefa registrando início, fim e falha. A falha é ENGOLIDA de propósito:
  // a API continua no ar e o próximo horário roda normal.
  private async executarComLog(tarefa: TarefaAgendada) {
    const inicio = Date.now()
    this.logger.info({ tarefa: tarefa.nome }, 'tarefa começou')
    try {
      await tarefa.executar()
      this.logger.info({ tarefa: tarefa.nome, duracaoMs: Date.now() - inicio }, 'tarefa terminou')
    } catch (erro) {
      this.logger.error({ tarefa: tarefa.nome, err: erro }, 'tarefa falhou')
    }
  }

  // O Nest chama ao desligar: espera o trabalho em curso terminar (até 30 s) e fecha as conexões.
  async onModuleDestroy() {
    await this.boss.stop({ graceful: true, timeout: 30_000 })
  }
}
