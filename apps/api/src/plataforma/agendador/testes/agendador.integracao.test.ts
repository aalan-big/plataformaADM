// Testes do agendador contra o banco descartável (PLAT-05 §10).
// Não esperamos o relógio: executarAgora() põe um trabalho na fila na hora.
import { describe, it, expect, beforeAll, afterAll, inject } from 'vitest'
import { Writable } from 'node:stream'
import { Client } from 'pg'
import { criarLogger } from '../../logs/logger'
import { AgendadorPgBoss } from '../agendador'

const urlDoBanco = () => inject('urlDoBancoDeTeste')
const linhasDeLog: string[] = []
const logger = criarLogger({ LOG_NIVEL: 'info' }, new Writable({ write(p, _c, fim) { linhasDeLog.push(p.toString()); fim() } }))

// Liga um agendador como o Nest faria (onModuleInit).
async function novoAgendador() {
  const agendador = new AgendadorPgBoss({ DATABASE_URL: urlDoBanco() }, logger)
  await agendador.onModuleInit()
  return agendador
}

// Consulta direta ao banco, para conferir o que o pg-boss gravou.
async function consultar<T>(sql: string, parametros: unknown[] = []): Promise<T[]> {
  const cliente = new Client({ connectionString: urlDoBanco() })
  await cliente.connect()
  try {
    return (await cliente.query(sql, parametros)).rows as T[]
  } finally {
    await cliente.end()
  }
}

let agendador: AgendadorPgBoss

beforeAll(async () => {
  agendador = await novoAgendador()
})

afterAll(async () => {
  await agendador.onModuleDestroy()
})

describe('AgendadorPgBoss', () => {
  it('1. registrar + executarAgora chama a tarefa uma vez', async () => {
    let vezes = 0
    await agendador.registrar({ nome: 'teste.uma-vez', cron: '0 1 * * *', executar: async () => { vezes++ } })
    await agendador.executarAgora('teste.uma-vez')
    expect(vezes).toBe(1)
  })

  it('2. dois processos com a mesma tarefa: um disparo roda uma vez só', async () => {
    const outro = await novoAgendador()
    let vezes = 0
    const tarefa = { nome: 'teste.dois-processos', cron: '0 1 * * *', executar: async () => { vezes++ } }
    await agendador.registrar(tarefa)
    await outro.registrar(tarefa)
    await agendador.executarAgora('teste.dois-processos')
    await new Promise(resolve => setTimeout(resolve, 3000)) // tempo para o outro processo tentar pegar também
    expect(vezes).toBe(1)
    await outro.onModuleDestroy()
  }, 20_000)

  it('3. tarefa que falha: o erro vai para o log e o próximo disparo roda normal', async () => {
    let vezes = 0
    await agendador.registrar({
      nome: 'teste.falha',
      cron: '0 1 * * *',
      executar: async () => { vezes++; if (vezes === 1) throw new Error('falha-de-proposito') },
    })
    await agendador.executarAgora('teste.falha')
    expect(linhasDeLog.join('')).toContain('falha-de-proposito')
    await agendador.executarAgora('teste.falha')
    expect(vezes).toBe(2)
  })

  it('4. depois de parar, nenhuma conexão do pg-boss fica aberta', async () => {
    // Para o agendador principal e um segundo, e confere que o banco não tem mais conexão do pg-boss.
    const temporario = await novoAgendador()
    await temporario.onModuleDestroy()
    await agendador.onModuleDestroy()
    const abertas = await consultar<{ n: string }>(
      "SELECT count(*) AS n FROM pg_stat_activity WHERE datname = current_database() AND application_name = 'pgboss'",
    )
    expect(Number(abertas[0]!.n)).toBe(0)
    agendador = await novoAgendador() // religa para os próximos testes
  }, 20_000)

  it('5. o pg-boss mora no schema pgboss e não cria tabela no public', async () => {
    const schema = await consultar<{ n: string }>("SELECT count(*) AS n FROM information_schema.schemata WHERE schema_name = 'pgboss'")
    expect(Number(schema[0]!.n)).toBe(1)
    // Nenhuma tabela do pg-boss (job, queue, schedule...) foi parar no public. Conferir só estas,
    // e não o total, porque outros testes criam tabelas próprias no mesmo banco ao mesmo tempo.
    const doPgbossNoPublic = await consultar(
      "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_name IN (SELECT table_name FROM information_schema.tables WHERE table_schema = 'pgboss')",
    )
    expect(doPgbossNoPublic).toHaveLength(0)
  })

  it('6. remover apaga a agenda; remover o que não existe não dá erro', async () => {
    await agendador.registrar({ nome: 'teste.remover', cron: '0 1 * * *', executar: async () => {} })
    expect(await consultar("SELECT name FROM pgboss.schedule WHERE name = 'teste.remover'")).toHaveLength(1)
    await agendador.remover('teste.remover')
    expect(await consultar("SELECT name FROM pgboss.schedule WHERE name = 'teste.remover'")).toHaveLength(0)
    await expect(agendador.remover('teste.nunca-existiu')).resolves.toBeUndefined()
  })
})
