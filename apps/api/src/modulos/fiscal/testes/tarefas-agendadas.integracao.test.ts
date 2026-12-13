// Testes da tarefa agendada do fiscal no pg-boss (fiscal FIS-07 §6.3.6; critério 19), contra o banco
// descartável. O pg-boss guarda as agendas na tabela pgboss.schedule: é lá que conferimos.
import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach, inject } from 'vitest'
import { AgendadorPgBoss } from '../../../plataforma/agendador/agendador'
import { ClienteDoPrisma } from '../../../plataforma/banco/prisma'
import type { ReconciliarNotasPendentes } from '../aplicacao/tarefas/reconciliar-notas-pendentes'
import { TAREFA_RECONCILIAR, TarefasAgendadasDoFiscal } from '../infra/tarefas-agendadas'
import { logCapturado } from './apoio/log-capturado'
import { DiarioEmMemoria } from './em-memoria/registro-de-notas-em-memoria'

let agendador: AgendadorPgBoss
let prisma: ClienteDoPrisma

// Um agendador novo por teste, desligado no fim (mesmo cuidado do teste do backup).
beforeEach(async () => {
  agendador = new AgendadorPgBoss({ DATABASE_URL: inject('urlDoBancoDeTeste') }, logCapturado().logger)
  await agendador.onModuleInit()
})
afterEach(async () => { await agendador.onModuleDestroy() })
beforeAll(() => { prisma = new ClienteDoPrisma({ DATABASE_URL: inject('urlDoBancoDeTeste') }) })
afterAll(async () => { await prisma.onModuleDestroy() })

// As agendas do fiscal que existem agora: [nome, cron].
async function agendasDoFiscal() {
  const linhas = await prisma.$queryRaw<{ name: string; cron: string }[]>`SELECT name, cron FROM pgboss.schedule WHERE name LIKE 'fiscal.%' ORDER BY name`
  return linhas.map(l => [l.name, l.cron])
}

// Monta o liga/desliga com uma reconciliação falsa que só conta as execuções.
function tarefas(ativa: boolean, execucoes: { total: number } = { total: 0 }) {
  const diario = new DiarioEmMemoria()
  const reconciliar = { executar: async () => { execucoes.total++; return {} } } as unknown as ReconciliarNotasPendentes
  return { ligaDesliga: new TarefasAgendadasDoFiscal(agendador, { FISCAL_RECONCILIACAO_ATIVA: ativa }, reconciliar, diario), diario }
}

describe('TarefasAgendadasDoFiscal (pg-boss)', () => {
  it('19. boot com false → nenhuma agenda fiscal.* e o diário diz DESLIGADA', async () => {
    const { ligaDesliga, diario } = tarefas(false)
    await ligaDesliga.onApplicationBootstrap()
    expect(await agendasDoFiscal()).toEqual([])
    expect(diario.infos.map(i => i.mensagem)).toEqual(['[fiscal] reconciliação de notas pendentes DESLIGADA (FISCAL_RECONCILIACAO_ATIVA=false)'])
  })

  it('19. boot com true → agenda com o nome e o cron da §6.3.6; boot com false depois → REMOVIDA', async () => {
    const execucoes = { total: 0 }
    const ligada = tarefas(true, execucoes)
    await ligada.ligaDesliga.onApplicationBootstrap()
    expect(await agendasDoFiscal()).toEqual([['fiscal.reconciliar-notas-pendentes', '*/10 * * * *']])
    expect(TAREFA_RECONCILIAR).toEqual({ nome: 'fiscal.reconciliar-notas-pendentes', cron: '*/10 * * * *', limiteEmSegundos: 300 })
    expect(ligada.diario.infos.map(i => i.mensagem)).toEqual(['[fiscal] reconciliação de notas pendentes LIGADA'])
    // Disparo sob demanda (sem esperar o relógio): o pg-boss executa a reconciliação.
    await agendador.executarAgora(TAREFA_RECONCILIAR.nome)
    expect(execucoes.total).toBe(1)

    await tarefas(false).ligaDesliga.onApplicationBootstrap()
    expect(await agendasDoFiscal()).toEqual([])
  }, 40_000)
})
