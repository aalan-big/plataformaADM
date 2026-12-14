// Testes do caso de uso SolicitarEnvio (SPEC-02 §10.5), com portas em memória.
// O "agora" padrão do cenário é terça 01/12/2026 12:00 UTC: o ciclo corrente é 2026-11-30.
import { describe, it, expect } from 'vitest'
import { cenario } from './em-memoria/cenario'
import { umaLicenca, umRegistro } from './em-memoria/fabricas'

// Um pedido de full válido, vindo do servidor HWID-1.
const pedidoDeFull = {
  licencaId: 'lic-1', hwidDoToken: 'HWID-1', tipo: 'FULL' as const, ciclo: '2026-11-30',
  tamanhoBytes: 31_457_280, codigoConteudo: 'c'.repeat(64), origem: 'AUTOMATICO' as const,
}

describe('SolicitarEnvio', () => {
  it('1. servidor vazio → grava esta máquina como servidor e responde ENVIAR', async () => {
    const c = cenario({ licencas: [umaLicenca({ hwidServidor: null })] })
    const resposta = await c.solicitarEnvio.executar(pedidoDeFull)
    expect(resposta).toMatchObject({ acao: 'ENVIAR', ciclo: '2026-11-30', sequencia: 0, chave: 'clientes/cli-1/lic-1/ciclos/2026-11-30/full.zip' })
    expect(c.licencas.licencas[0]!.hwidServidor).toBe('HWID-1')
    expect(c.repositorio.linhas).toHaveLength(1)
  })

  it('2. duas chamadas simultâneas com servidor vazio e hwids diferentes → só uma assume', async () => {
    const c = cenario({ licencas: [umaLicenca({ hwidServidor: null })] })
    // Promise.allSettled dispara as duas ao mesmo tempo e espera as duas terminarem.
    const [a, b] = await Promise.allSettled([
      c.solicitarEnvio.executar({ ...pedidoDeFull, hwidDoToken: 'HWID-A' }),
      c.solicitarEnvio.executar({ ...pedidoDeFull, hwidDoToken: 'HWID-B' }),
    ])
    expect(a.status).toBe('fulfilled')
    expect(b).toMatchObject({ status: 'rejected', reason: { codigo: 'BACKUP_MAQUINA_REVOGADA' } })
    expect(c.licencas.licencas[0]!.hwidServidor).toBe('HWID-A')
  })

  it('3. a assinatura da URL falha → nenhuma linha criada (a vaga da cota não é gasta)', async () => {
    const c = cenario()
    c.armazenamento.falharAoAssinar = new Error('credencial vencida')
    await expect(c.solicitarEnvio.executar(pedidoDeFull)).rejects.toThrow('credencial vencida')
    expect(c.repositorio.linhas).toHaveLength(0)
  })

  it('4. resposta ENVIAR traz os cabeçalhos do PUT, com Content-Length em texto', async () => {
    const c = cenario()
    const resposta = await c.solicitarEnvio.executar(pedidoDeFull)
    expect(resposta).toMatchObject({
      acao: 'ENVIAR', metodo: 'PUT',
      headers: { 'Content-Type': 'application/zip', 'Content-Length': '31457280' },
      uploadId: c.repositorio.linhas[0]!.id,
      expiraEm: '2026-12-01T12:30:00.000Z',
    })
    // A linha guarda o hwid do TOKEN e a hora do relógio.
    expect(c.repositorio.linhas[0]).toMatchObject({ hwid: 'HWID-1', status: 'EMITIDO', emitidoEm: new Date('2026-12-01T12:00:00Z') })
  })

  it('5. bucket não configurado → BACKUP_NAO_CONFIGURADO e nenhuma linha', async () => {
    const c = cenario()
    c.armazenamento.configurado = false
    await expect(c.solicitarEnvio.executar(pedidoDeFull)).rejects.toMatchObject({ codigo: 'BACKUP_NAO_CONFIGURADO' })
    expect(c.repositorio.linhas).toHaveLength(0)
  })

  it('licença inexistente → BACKUP_LICENCA_NAO_ENCONTRADA; plano inativo → BACKUP_PLANO_INATIVO', async () => {
    await expect(cenario({ licencas: [] }).solicitarEnvio.executar(pedidoDeFull)).rejects.toMatchObject({ codigo: 'BACKUP_LICENCA_NAO_ENCONTRADA' })
    await expect(cenario({ licencas: [umaLicenca({ status: 'SUSPENSA' })] }).solicitarEnvio.executar(pedidoDeFull)).rejects.toMatchObject({
      codigo: 'BACKUP_PLANO_INATIVO', message: 'Licença suspensa — backup em nuvem indisponível.',
    })
  })

  it('trial que já tem full → BACKUP_TRIAL_LIMITE; o fragmento pega a próxima sequência', async () => {
    const trial = cenario({ licencas: [umaLicenca({ isTrial: true })], registros: [umRegistro({ ciclo: '2026-11-23' })] })
    await expect(trial.solicitarEnvio.executar(pedidoDeFull)).rejects.toMatchObject({ codigo: 'BACKUP_TRIAL_LIMITE' })

    const paga = cenario({ registros: [umRegistro()] })
    const resposta = await paga.solicitarEnvio.executar({ ...pedidoDeFull, tipo: 'FRAGMENTO', tamanhoBytes: 2048 })
    expect(resposta).toMatchObject({ acao: 'ENVIAR', sequencia: 1, chave: 'clientes/cli-1/lic-1/ciclos/2026-11-30/frag-001.zip' })
  })
})
