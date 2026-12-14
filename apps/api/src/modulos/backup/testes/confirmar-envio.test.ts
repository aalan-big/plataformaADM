// Testes do caso de uso ConfirmarEnvio (SPEC-02 §10.6): os 5 caminhos da §6.7.
import { describe, it, expect } from 'vitest'
import { cenario } from './em-memoria/cenario'
import { umRegistro } from './em-memoria/fabricas'

// Um envio recém-emitido de 20 KB, esperando confirmação.
const emitido = () => umRegistro({ id: 'up-1', status: 'EMITIDO', tamanhoBytes: 20_000, tamanhoRealBytes: null, confirmadoEm: null })
const CHAVE = 'clientes/cli-1/lic-1/ciclos/2026-11-30/full.zip'

describe('ConfirmarEnvio', () => {
  it('1. envio de outra licença (ou inexistente) → 404 sem tocar na linha', async () => {
    const c = cenario({ registros: [emitido()] })
    await expect(c.confirmarEnvio.executar({ licencaId: 'lic-2', uploadId: 'up-1', ok: true })).rejects.toMatchObject({
      codigo: 'BACKUP_NAO_ENCONTRADO', message: 'Upload não encontrado para esta licença.',
    })
    expect(c.repositorio.linhas[0]!.status).toBe('EMITIDO')
  })

  it('2. ERP reporta falha → marca FALHOU com o texto dele (ou o padrão)', async () => {
    const c = cenario({ registros: [emitido()] })
    expect(await c.confirmarEnvio.executar({ licencaId: 'lic-1', uploadId: 'up-1', ok: false })).toEqual({ confirmado: false, motivo: 'Falha registrada.' })
    expect(c.repositorio.linhas[0]).toMatchObject({ status: 'FALHOU', erroMensagem: 'Falha reportada pelo ERP.' })

    const d = cenario({ registros: [emitido()] })
    await d.confirmarEnvio.executar({ licencaId: 'lic-1', uploadId: 'up-1', ok: false, erro: 'sem internet' })
    expect(d.repositorio.linhas[0]!.erroMensagem).toBe('sem internet')
  })

  it('3. arquivo ausente no bucket → FALHOU e BACKUP_ARQUIVO_AUSENTE', async () => {
    const c = cenario({ registros: [emitido()] })
    await expect(c.confirmarEnvio.executar({ licencaId: 'lic-1', uploadId: 'up-1', ok: true })).rejects.toMatchObject({ codigo: 'BACKUP_ARQUIVO_AUSENTE' })
    expect(c.repositorio.linhas[0]).toMatchObject({ status: 'FALHOU', erroMensagem: 'Arquivo não encontrado na nuvem após o upload.' })
  })

  it('4. tamanho diferente no bucket → FALHOU com os dois tamanhos e BACKUP_TAMANHO_DIVERGENTE', async () => {
    const c = cenario({ registros: [emitido()], objetos: [[CHAVE, 19_999]] })
    await expect(c.confirmarEnvio.executar({ licencaId: 'lic-1', uploadId: 'up-1', ok: true })).rejects.toMatchObject({ codigo: 'BACKUP_TAMANHO_DIVERGENTE' })
    expect(c.repositorio.linhas[0]!.erroMensagem).toBe('Tamanho divergente: reservado 20000, encontrado 19999.')
  })

  it('5. tudo certo → CONFIRMADO com o tamanho real e a hora do relógio', async () => {
    const c = cenario({ registros: [emitido()], objetos: [[CHAVE, 20_000]] })
    expect(await c.confirmarEnvio.executar({ licencaId: 'lic-1', uploadId: 'up-1', ok: true })).toEqual({
      confirmado: true, uploadId: 'up-1', tamanhoBytes: 20_000, confirmadoEm: '2026-12-01T12:00:00.000Z',
    })
    expect(c.repositorio.linhas[0]).toMatchObject({ status: 'CONFIRMADO', tamanhoRealBytes: 20_000, confirmadoEm: new Date('2026-12-01T12:00:00Z') })
  })

  it('6. bucket não configurado → BACKUP_NAO_CONFIGURADO (a falha reportada continua funcionando)', async () => {
    const c = cenario({ registros: [emitido()] })
    c.armazenamento.configurado = false
    await expect(c.confirmarEnvio.executar({ licencaId: 'lic-1', uploadId: 'up-1', ok: true })).rejects.toMatchObject({ codigo: 'BACKUP_NAO_CONFIGURADO' })
    expect(await c.confirmarEnvio.executar({ licencaId: 'lic-1', uploadId: 'up-1', ok: false })).toMatchObject({ confirmado: false })
  })
})
