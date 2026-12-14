/**
 * BKP-06 — a chave BACKUP_TAREFAS_NO_LEGADO desliga as 5 rotinas de backup do
 * cron do legado (para a virada ao sistema novo), sem tocar no aviso de retenção
 * por e-mail nem nas outras rotinas. Só o texto "false" desliga.
 */
import { describe, it, beforeEach, afterEach } from 'node:test'
import assert from 'node:assert/strict'
import { reiniciarBanco, tabelas } from '../apoio/prisma-falso'
import { CronService } from '../../src/features/cron/cron.service'

// As rotinas de backup que o teste vigia (as privadas também: em JavaScript são métodos comuns).
const ROTINAS = [
  'fecharBackupsPendurados',
  'avisarRetencaoDeBackup',
  'verificarIntegridadeDeBackups',
  'rotacionarCiclosDeBackup',
  'aplicarRetencaoDeBackups',
  'removerBackupsOrfaos',
] as const

// Cria o serviço e troca cada rotina de backup por um "espião" que só anota que foi chamado.
// O e-mail e o bucket não são usados (as rotinas que os usam viraram espiões).
function montar() {
  const servico = new CronService({} as any, { configurado: false } as any)
  const chamadas: string[] = []
  for (const nome of ROTINAS) (servico as any)[nome] = async () => { chamadas.push(nome) }
  return { servico, chamadas }
}

const valorOriginal = process.env.BACKUP_TAREFAS_NO_LEGADO

beforeEach(() => {
  reiniciarBanco()
  delete process.env.BACKUP_TAREFAS_NO_LEGADO
})
afterEach(() => {
  // Devolve a variável como estava, para não afetar outros testes.
  if (valorOriginal === undefined) delete process.env.BACKUP_TAREFAS_NO_LEGADO
  else process.env.BACKUP_TAREFAS_NO_LEGADO = valorOriginal
})

describe('cron do legado: chave BACKUP_TAREFAS_NO_LEGADO', () => {
  it('1. variável ausente → a rotina diária chama verificação, rotação, retenção e órfãos (como hoje)', async () => {
    const { servico, chamadas } = montar()
    await servico.handleDailyJobs()
    assert.deepEqual(chamadas, [
      'avisarRetencaoDeBackup', 'verificarIntegridadeDeBackups', 'rotacionarCiclosDeBackup', 'aplicarRetencaoDeBackups', 'removerBackupsOrfaos',
    ])
  })

  it('2. "false" → nenhuma das quatro; o aviso de retenção por e-mail continua', async () => {
    process.env.BACKUP_TAREFAS_NO_LEGADO = 'false'
    const { servico, chamadas } = montar()
    await servico.handleDailyJobs()
    assert.deepEqual(chamadas, ['avisarRetencaoDeBackup'])
  })

  it('3. "FALSE" ou "0" → continua ligado (erro de digitação não desliga a limpeza)', async () => {
    for (const valor of ['FALSE', '0', '']) {
      process.env.BACKUP_TAREFAS_NO_LEGADO = valor
      const { servico, chamadas } = montar()
      await servico.handleDailyJobs()
      assert.equal(chamadas.length, 5, `valor "${valor}"`)
    }
  })

  it('4. "false" → o GC não fecha backups pendurados, mas continua limpando sessões', async () => {
    process.env.BACKUP_TAREFAS_NO_LEGADO = 'false'
    // Uma sessão sem heartbeat há 2 horas: o GC tem que apagá-la.
    tabelas.licenca.push({ id: 'lic-1', totalUsuarios: 1 })
    tabelas.licencaSessao.push({ id: 's-1', licencaId: 'lic-1', hwid: 'H', ultimoHeartbeat: new Date(Date.now() - 2 * 60 * 60 * 1000) })
    const { servico, chamadas } = montar()
    await servico.handleGarbageCollector()
    assert.deepEqual(chamadas, [])
    assert.equal(tabelas.licencaSessao.length, 0)

    // Sem a variável, o GC volta a fechar os pendurados.
    delete process.env.BACKUP_TAREFAS_NO_LEGADO
    const ligado = montar()
    await ligado.servico.handleGarbageCollector()
    assert.deepEqual(ligado.chamadas, ['fecharBackupsPendurados'])
  })
})
