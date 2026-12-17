// Testes da tarefa agendada do fiscal no pg-boss (fiscal FIS-07 §6.3.6; critério 19), contra o banco
// descartável. O pg-boss guarda as agendas na tabela pgboss.schedule: é lá que conferimos.
import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach, inject } from 'vitest'
import { AgendadorPgBoss } from '../../../plataforma/agendador/agendador'
import { ClienteDoPrisma } from '../../../plataforma/banco/prisma'
import type { ReconciliarNotasPendentes } from '../aplicacao/tarefas/reconciliar-notas-pendentes'
import type { VigiarTokenDaNotabig } from '../aplicacao/tarefas/vigiar-token-da-notabig'
import { TAREFA_RECONCILIAR, TAREFA_VIGIAR_TOKEN, TarefasAgendadasDoFiscal } from '../infra/tarefas-agendadas'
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

// Monta o liga/desliga com uma reconciliação e uma vigia falsas, que só contam as execuções.
// "notabig": com true, a configuração tem a URL da NotaBig (a vigia do token liga; FIS-11).
function tarefas(ativa: boolean, execucoes: { total: number } = { total: 0 }, notabig = false, vigias: { total: number } = { total: 0 }) {
  const diario = new DiarioEmMemoria()
  const reconciliar = { executar: async () => { execucoes.total++; return {} } } as unknown as ReconciliarNotasPendentes
  const vigiar = { executar: async () => { vigias.total++ } } as unknown as VigiarTokenDaNotabig
  const config = { FISCAL_RECONCILIACAO_ATIVA: ativa, NOTABIG_URL_BASE: notabig ? 'http://127.0.0.1:9/api/v1' : undefined }
  return { ligaDesliga: new TarefasAgendadasDoFiscal(agendador, config, reconciliar, vigiar, diario), diario }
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

  // ── FIS-11 §10.3: a vigia do token da NotaBig ──
  it('T1. NotaBig configurada e reconciliação desligada → só a vigia, com o cron 15 8 * * *', async () => {
    const { ligaDesliga, diario } = tarefas(false, undefined, true)
    await ligaDesliga.onApplicationBootstrap()
    expect(await agendasDoFiscal()).toEqual([['fiscal.vigiar-token-da-notabig', '15 8 * * *']])
    expect(TAREFA_VIGIAR_TOKEN).toEqual({ nome: 'fiscal.vigiar-token-da-notabig', cron: '15 8 * * *', limiteEmSegundos: 60 })
    expect(diario.infos.map(i => i.mensagem)).toEqual([
      '[fiscal] reconciliação de notas pendentes DESLIGADA (FISCAL_RECONCILIACAO_ATIVA=false)',
      '[fiscal] vigia do token da NotaBig LIGADA (todo dia às 08h15)',
    ])
  })

  it('T2. NotaBig configurada e reconciliação ligada → as duas agendas', async () => {
    await tarefas(true, undefined, true).ligaDesliga.onApplicationBootstrap()
    expect(await agendasDoFiscal()).toEqual([['fiscal.reconciliar-notas-pendentes', '*/10 * * * *'], ['fiscal.vigiar-token-da-notabig', '15 8 * * *']])
  })

  it('T3. depois, sem NotaBig → a vigia é REMOVIDA (e a reconciliação segue a variável dela)', async () => {
    await tarefas(true, undefined, true).ligaDesliga.onApplicationBootstrap()
    await tarefas(false).ligaDesliga.onApplicationBootstrap()
    expect(await agendasDoFiscal()).toEqual([])
  })

  it('T4. a função agendada da vigia chama VigiarTokenDaNotabig.executar() uma vez', async () => {
    const vigias = { total: 0 }
    await tarefas(false, undefined, true, vigias).ligaDesliga.onApplicationBootstrap()
    await agendador.executarAgora(TAREFA_VIGIAR_TOKEN.nome)
    expect(vigias.total).toBe(1)
  }, 40_000)
})
