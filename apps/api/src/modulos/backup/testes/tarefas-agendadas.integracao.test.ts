// Testes das tarefas agendadas do backup no pg-boss (SPEC-04 §10), contra o banco descartável.
// O pg-boss guarda as agendas na tabela pgboss.schedule: é lá que conferimos o que ficou ligado.
import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach, inject } from 'vitest'
import { AgendadorPgBoss } from '../../../plataforma/agendador/agendador'
import { RotinaDiariaDoBackup } from '../aplicacao/tarefas/rotina-diaria'
import { RotacionarCiclos } from '../aplicacao/tarefas/rotacionar-ciclos'
import { AplicarRetencao } from '../aplicacao/tarefas/aplicar-retencao'
import { RemoverOrfaos } from '../aplicacao/tarefas/remover-orfaos'
import { VerificarIntegridade } from '../aplicacao/tarefas/verificar-integridade'
import { FecharEnviosPendurados } from '../aplicacao/tarefas/fechar-envios-pendurados'
import { TarefasAgendadasDoBackup } from '../infra/tarefas-agendadas'
import { abrirBanco, loggerMudo } from './apoio-sql'
import { cenario } from './em-memoria/cenario'
import { DiarioEmMemoria } from './em-memoria/outras-portas-em-memoria'
import { umRegistro } from './em-memoria/fabricas'
import type { BancoDeDados } from '../../../plataforma/banco/banco-de-dados'

let agendador: AgendadorPgBoss
let banco: BancoDeDados

// Cada teste usa um agendador novo, desligado no fim. Num mesmo processo o pg-boss guarda o
// "trabalhador" de cada registro; reaproveitar o agendador deixaria o trabalhador de um teste
// pegar o disparo do outro. (Em produção liga/desliga só muda com o reinício da API.)
beforeEach(async () => {
  agendador = new AgendadorPgBoss({ DATABASE_URL: inject('urlDoBancoDeTeste') }, loggerMudo())
  await agendador.onModuleInit() // liga o pg-boss, como o Nest faria
})
afterEach(async () => {
  await agendador.onModuleDestroy()
})

beforeAll(() => { banco = abrirBanco() })
afterAll(async () => { await banco.onModuleDestroy() })

// As agendas do backup que existem agora: [nome, cron].
async function agendasDoBackup() {
  const linhas = await banco.consultar<{ name: string; cron: string }>(`SELECT name, cron FROM pgboss.schedule WHERE name LIKE 'backup.%' ORDER BY name`)
  return linhas.map(l => [l.name, l.cron])
}

// Uma etapa falsa: anota na lista quando roda (e pode falhar de propósito).
const etapa = (nome: string, ordem: string[], falhar = false) => ({
  executar: async () => {
    ordem.push(nome)
    if (falhar) throw new Error(`${nome} quebrou`)
    return { afetados: 0 }
  },
})

// Monta o "liga/desliga" com a chave escolhida e etapas falsas.
function tarefas(ativas: boolean, ordem: string[] = [], diario = new DiarioEmMemoria(), rotacaoFalha = false) {
  const rotina = new RotinaDiariaDoBackup(
    etapa('verificar', ordem), etapa('rotacionar', ordem, rotacaoFalha), etapa('reter', ordem), etapa('orfaos', ordem), diario,
  )
  const fechar = etapa('fechar', ordem) as unknown as FecharEnviosPendurados // só precisa do executar()
  return { ligaDesliga: new TarefasAgendadasDoBackup(agendador, { BACKUP_TAREFAS_ATIVAS: ativas }, rotina, fechar, diario), diario }
}

describe('TarefasAgendadasDoBackup', () => {
  it('1. boot com BACKUP_TAREFAS_ATIVAS=false → nenhuma agenda backup.*, e o diário diz DESLIGADAS', async () => {
    const { ligaDesliga, diario } = tarefas(false)
    await ligaDesliga.onApplicationBootstrap()
    expect(await agendasDoBackup()).toEqual([])
    expect(diario.texto).toContain('tarefas do backup DESLIGADAS')
  })

  it('2 e 3. boot com true → 2 agendas com os crons certos; boot com false depois → removidas', async () => {
    const ligadas = tarefas(true)
    await ligadas.ligaDesliga.onApplicationBootstrap()
    expect(await agendasDoBackup()).toEqual([['backup.fechar-envios-pendurados', '*/10 * * * *'], ['backup.rotina-diaria', '0 1 * * *']])
    expect(ligadas.diario.texto).toContain('tarefas do backup LIGADAS')

    await tarefas(false).ligaDesliga.onApplicationBootstrap()
    expect(await agendasDoBackup()).toEqual([])
  })

  it('4. rotina diária com a rotação quebrando → as 4 etapas rodam na ordem e o erro fica no diário', async () => {
    const ordem: string[] = []
    const { ligaDesliga, diario } = tarefas(true, ordem, new DiarioEmMemoria(), true)
    await ligaDesliga.onApplicationBootstrap()
    await agendador.executarAgora('backup.rotina-diaria') // não espera o relógio: dispara agora
    expect(ordem).toEqual(['verificar', 'rotacionar', 'reter', 'orfaos'])
    expect(diario.texto).toContain('[erro] [backup] rotina diária: a etapa "rotação de ciclos" falhou: rotacionar quebrou')
    await tarefas(false).ligaDesliga.onApplicationBootstrap() // deixa desligado para os outros testes
  }, 40_000)
})

describe('RotinaDiariaDoBackup em simulação', () => {
  it('5. três objetos de um ciclo superado continuam no bucket; o diário diz REMOVERIA', async () => {
    // Três ciclos: o mais velho (16/11) é o superado, com 3 arquivos.
    const registros = [
      umRegistro({ ciclo: '2026-11-16', chave: 'clientes/cli-1/lic-1/ciclos/2026-11-16/full.zip' }),
      umRegistro({ ciclo: '2026-11-16', tipo: 'FRAGMENTO', sequencia: 1, chave: 'clientes/cli-1/lic-1/ciclos/2026-11-16/frag-001.zip' }),
      umRegistro({ ciclo: '2026-11-16', tipo: 'FRAGMENTO', sequencia: 2, chave: 'clientes/cli-1/lic-1/ciclos/2026-11-16/frag-002.zip' }),
      umRegistro({ ciclo: '2026-11-23', chave: 'clientes/cli-1/lic-1/ciclos/2026-11-23/full.zip' }),
      umRegistro({ ciclo: '2026-11-30', chave: 'clientes/cli-1/lic-1/ciclos/2026-11-30/full.zip' }),
    ]
    const c = cenario({ registros, objetos: registros.map(r => [r.chave, r.tamanhoRealBytes!] as [string, number]) })
    const rotina = new RotinaDiariaDoBackup(
      new VerificarIntegridade(c.repositorio, c.armazenamento, c.diario),
      new RotacionarCiclos(c.repositorio, c.armazenamento, c.relogio, c.diario),
      new AplicarRetencao(c.repositorio, c.licencas, c.armazenamento, c.relogio, c.diario),
      new RemoverOrfaos(c.licencas, c.armazenamento, c.diario),
      c.diario,
    )
    await rotina.executar({ simular: true })
    expect(c.armazenamento.objetos.size).toBe(5)
    expect(c.repositorio.linhas.every(l => l.status === 'CONFIRMADO')).toBe(true)
    expect(c.diario.texto).toContain('[SIMULAÇÃO] [backup] REMOVERIA o ciclo 2026-11-16 da licença lic-1 (3 objeto(s)).')
  })
})
