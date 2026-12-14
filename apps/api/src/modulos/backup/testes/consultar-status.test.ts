// Testes do caso de uso ConsultarStatus (SPEC-02 §10.7) e do ConferirMaquina.
import { describe, it, expect } from 'vitest'
import { cenario } from './em-memoria/cenario'
import { umaLicenca, umRegistro } from './em-memoria/fabricas'

describe('ConsultarStatus', () => {
  it('1. os 11 campos presentes e com os tipos certos', async () => {
    const c = cenario({
      registros: [
        umRegistro(), // full confirmado do ciclo corrente
        umRegistro({ id: 'pend', status: 'EMITIDO', tipo: 'FRAGMENTO', sequencia: 1, hwid: 'CAIXA', emitidoEm: new Date('2026-12-01T11:45:00Z') }),
      ],
    })
    const status = await c.consultarStatus.executar({ licencaId: 'lic-1', hwidDoToken: 'HWID-1' })
    expect(Object.keys(status)).toEqual([
      'planoPermiteBackup', 'motivoBloqueio', 'codigoBloqueio', 'limiteDiario', 'enviadosHoje', 'tamanhoMaximoBytes',
      'cicloCorrente', 'fullDoCicloConfirmado', 'envioEmAndamento', 'corrente', 'historicoEventos',
    ])
    expect(status).toMatchObject({
      planoPermiteBackup: true, motivoBloqueio: null, codigoBloqueio: null, limiteDiario: 4,
      enviadosHoje: 1, // o EMITIDO de hoje conta; o full de ontem não
      tamanhoMaximoBytes: 5 * 1024 * 1024 * 1024, cicloCorrente: '2026-11-30', fullDoCicloConfirmado: true,
      envioEmAndamento: { hwid: 'CAIXA', desde: new Date('2026-12-01T11:45:00Z') },
    })
    expect(status.corrente).toEqual([{
      tipo: 'FULL', sequencia: 0, tamanhoBytes: 10_000, geradoEm: new Date('2026-11-30T12:05:00Z'),
      hwid: 'HWID-1', chave: 'clientes/cli-1/lic-1/ciclos/2026-11-30/full.zip', codigoConteudo: 'a'.repeat(64),
    }])
  })

  it('2. historicoEventos com no máximo 30, mais novos primeiro', async () => {
    // 35 registros, um por minuto.
    const registros = Array.from({ length: 35 }, (_, i) => umRegistro({ status: 'FALHOU', emitidoEm: new Date(Date.UTC(2026, 10, 1, 0, i)) }))
    const status = await cenario({ registros }).consultarStatus.executar({ licencaId: 'lic-1', hwidDoToken: 'HWID-1' })
    expect(status.historicoEventos).toHaveLength(30)
    expect(status.historicoEventos[0]!.emitidoEm).toEqual(new Date(Date.UTC(2026, 10, 1, 0, 34)))
    expect(Object.keys(status.historicoEventos[0]!)).toEqual(['tipo', 'ciclo', 'sequencia', 'status', 'origem', 'tamanhoBytes', 'hwid', 'emitidoEm', 'confirmadoEm', 'erro'])
  })

  it('3. trial com full → planoPermiteBackup false e codigoBloqueio TRIAL_BACKUP_USADO', async () => {
    const c = cenario({ licencas: [umaLicenca({ isTrial: true })], registros: [umRegistro()] })
    expect(await c.consultarStatus.executar({ licencaId: 'lic-1', hwidDoToken: 'HWID-1' })).toMatchObject({
      planoPermiteBackup: false, codigoBloqueio: 'TRIAL_BACKUP_USADO',
      motivoBloqueio: 'O período de teste permite um backup completo. Assine para ter backups contínuos.',
    })
  })

  it('outra máquina → BACKUP_MAQUINA_REVOGADA; sem servidor → assume', async () => {
    await expect(cenario().consultarStatus.executar({ licencaId: 'lic-1', hwidDoToken: 'CAIXA' })).rejects.toMatchObject({ codigo: 'BACKUP_MAQUINA_REVOGADA' })
    const c = cenario({ licencas: [umaLicenca({ hwidServidor: '' })] })
    await c.consultarStatus.executar({ licencaId: 'lic-1', hwidDoToken: 'NOVO' })
    expect(c.licencas.licencas[0]!.hwidServidor).toBe('NOVO')
  })
})

describe('ConferirMaquina', () => {
  it('máquina revogada → 401 LICENCA_HWID_REVOGADO; token sem hwid passa (a regra do backup decide depois)', async () => {
    const c = cenario({ revogados: [{ licencaId: 'lic-1', hwid: 'VELHO' }] })
    await expect(c.conferirMaquina.executar({ licencaId: 'lic-1', hwid: 'VELHO' })).rejects.toMatchObject({ codigo: 'LICENCA_HWID_REVOGADO', tipo: 'NAO_AUTENTICADO' })
    await expect(c.conferirMaquina.executar({ licencaId: 'lic-1', hwid: 'HWID-1' })).resolves.toBeUndefined()
    await expect(c.conferirMaquina.executar({ licencaId: 'lic-1', hwid: null })).resolves.toBeUndefined()
  })
})
