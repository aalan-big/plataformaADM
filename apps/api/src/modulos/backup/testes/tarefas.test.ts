// Testes das tarefas de manutenção do backup (SPEC-02 §10.11), com portas em memória.
// "agora" = terça 2026-12-01 12:00 UTC; ciclo corrente 2026-11-30.
import { describe, it, expect } from 'vitest'
import { FecharEnviosPendurados } from '../aplicacao/tarefas/fechar-envios-pendurados'
import { VerificarIntegridade } from '../aplicacao/tarefas/verificar-integridade'
import { RotacionarCiclos } from '../aplicacao/tarefas/rotacionar-ciclos'
import { AplicarRetencao } from '../aplicacao/tarefas/aplicar-retencao'
import { RemoverOrfaos } from '../aplicacao/tarefas/remover-orfaos'
import { cenario } from './em-memoria/cenario'
import { umaLicenca, umRegistro } from './em-memoria/fabricas'

const AGORA = new Date('2026-12-01T12:00:00Z')
const minutosAntes = (m: number) => new Date(AGORA.getTime() - m * 60_000)
const diasAntes = (d: number) => new Date(AGORA.getTime() - d * 86_400_000)

// Monta as 5 tarefas sobre as portas de um cenário.
function tarefas(c: ReturnType<typeof cenario>) {
  return {
    fechar: new FecharEnviosPendurados(c.repositorio, c.relogio, c.diario),
    verificar: new VerificarIntegridade(c.repositorio, c.armazenamento, c.diario),
    rotacionar: new RotacionarCiclos(c.repositorio, c.armazenamento, c.relogio, c.diario),
    reter: new AplicarRetencao(c.repositorio, c.licencas, c.armazenamento, c.relogio, c.diario),
    orfaos: new RemoverOrfaos(c.licencas, c.armazenamento, c.diario),
  }
}

// Três ciclos de uma licença: 16/11 e 23/11 (antigos) e 30/11 (corrente), cada um com full + 1 fragmento.
function tresCiclos() {
  const registros = ['2026-11-16', '2026-11-23', '2026-11-30'].flatMap(ciclo => [
    umRegistro({ ciclo, chave: `clientes/cli-1/lic-1/ciclos/${ciclo}/full.zip` }),
    umRegistro({ ciclo, tipo: 'FRAGMENTO', sequencia: 1, chave: `clientes/cli-1/lic-1/ciclos/${ciclo}/frag-001.zip` }),
  ])
  return { registros, objetos: registros.map(r => [r.chave, 10_000] as [string, number]) }
}

describe('FecharEnviosPendurados', () => {
  it('1. pendurado há 61 min → FALHOU; há 59 min → fica', async () => {
    const c = cenario({
      agora: AGORA,
      registros: [
        umRegistro({ id: 'velho', status: 'EMITIDO', emitidoEm: minutosAntes(61) }),
        umRegistro({ id: 'novo', status: 'EMITIDO', emitidoEm: minutosAntes(59) }),
      ],
    })
    expect(await tarefas(c).fechar.executar()).toEqual({ afetados: 1 })
    expect(c.repositorio.linhas.find(l => l.id === 'velho')).toMatchObject({ status: 'FALHOU', erroMensagem: 'URL expirou sem confirmação do ERP.' })
    expect(c.repositorio.linhas.find(l => l.id === 'novo')!.status).toBe('EMITIDO')
  })
})

describe('VerificarIntegridade', () => {
  it('lista no erro o que falta e avisa o tamanho diferente, sem consertar nada', async () => {
    const c = cenario({
      agora: AGORA,
      registros: [umRegistro({ id: 'a' }), umRegistro({ id: 'b', tipo: 'FRAGMENTO', sequencia: 1, chave: 'clientes/cli-1/lic-1/ciclos/2026-11-30/frag-001.zip' })],
      objetos: [['clientes/cli-1/lic-1/ciclos/2026-11-30/full.zip', 9_999]],
    })
    expect(await tarefas(c).verificar.executar()).toEqual({ verificados: 2, faltando: 1, divergentes: 1 })
    expect(c.diario.texto).toContain('[aviso] [backup] tamanho divergente — clientes/cli-1/lic-1/ciclos/2026-11-30/full.zip: inventário 10000, bucket 9999.')
    expect(c.diario.texto).toContain('[erro] [backup] 1 elo(s) NO INVENTÁRIO E NÃO NA NUVEM — a corrente desses ciclos não restaura por inteiro: lic-1 2026-11-30#1 (FRAGMENTO)')
    expect(c.repositorio.linhas.every(l => l.status === 'CONFIRMADO')).toBe(true)
  })
})

describe('RotacionarCiclos', () => {
  it('2. full do ciclo corrente ausente do bucket → não apaga nada', async () => {
    const { registros, objetos } = tresCiclos()
    const semFullCorrente = objetos.filter(([chave]) => !chave.endsWith('2026-11-30/full.zip'))
    const c = cenario({ agora: AGORA, registros, objetos: semFullCorrente })
    expect(await tarefas(c).rotacionar.executar()).toEqual({ afetados: 0 })
    expect(c.armazenamento.objetos.size).toBe(5)
    expect(c.diario.texto).toContain('rotação abortada em lic-1: o full do ciclo corrente não está no bucket. O ciclo 2026-11-16 fica.')
  })

  it('3. rotação normal → apaga só o ciclo superado e marca REMOVIDO; mantém 1 ciclo antigo', async () => {
    const { registros, objetos } = tresCiclos()
    const c = cenario({ agora: AGORA, registros, objetos })
    expect(await tarefas(c).rotacionar.executar()).toEqual({ afetados: 2 })
    expect([...c.armazenamento.objetos.keys()].some(k => k.includes('2026-11-16'))).toBe(false)
    expect([...c.armazenamento.objetos.keys()].filter(k => k.includes('2026-11-23'))).toHaveLength(2)
    expect(c.repositorio.linhas.filter(l => l.status === 'REMOVIDO').map(l => l.ciclo)).toEqual(['2026-11-16', '2026-11-16'])
  })
})

describe('AplicarRetencao', () => {
  it('4. VENCIDA com último backup há 91 dias perde o prefixo; ATIVA com 91 dias fica; poda eventos > 180 dias', async () => {
    const c = cenario({
      agora: AGORA,
      licencas: [umaLicenca({ id: 'morta', clienteId: 'cli-m', status: 'VENCIDA' }), umaLicenca({ id: 'viva', clienteId: 'cli-v' })],
      registros: [
        umRegistro({ licencaId: 'morta', clienteId: 'cli-m', emitidoEm: diasAntes(91) }),
        umRegistro({ licencaId: 'viva', clienteId: 'cli-v', emitidoEm: diasAntes(91) }),
        umRegistro({ licencaId: 'viva', clienteId: 'cli-v', status: 'FALHOU', emitidoEm: diasAntes(181) }),
      ],
      objetos: [['clientes/cli-m/morta/ciclos/x/full.zip', 1], ['clientes/cli-v/viva/ciclos/x/full.zip', 1]],
    })
    expect(await tarefas(c).reter.executar()).toEqual({ afetados: 1, licencas: 1, eventos: 1 })
    expect([...c.armazenamento.objetos.keys()]).toEqual(['clientes/cli-v/viva/ciclos/x/full.zip'])
    expect(c.repositorio.linhas.map(l => l.licencaId)).toEqual(['viva'])
    expect(c.diario.texto).toContain('[backup] retenção: 1 objeto(s) removido(s) de clientes/cli-m/morta/ (licença VENCIDA, último backup em 2026-09-01).')
  })
})

describe('RemoverOrfaos', () => {
  it('5. lista de licenças vazia → aborta sem apagar', async () => {
    const c = cenario({ agora: AGORA, licencas: [], objetos: [['clientes/cli-x/lic-x/ciclos/a/full.zip', 1]] })
    expect(await tarefas(c).orfaos.executar()).toEqual({ afetados: 0 })
    expect(c.armazenamento.objetos.size).toBe(1)
    expect(c.diario.texto).toContain('varredura de órfãos abortada: nenhuma licença no banco.')
  })

  it('apaga a pasta de licença que não existe mais e mantém a que existe', async () => {
    const c = cenario({ agora: AGORA, objetos: [['clientes/cli-1/lic-1/ciclos/a/full.zip', 1], ['clientes/cli-x/lic-x/ciclos/a/full.zip', 1]] })
    expect(await tarefas(c).orfaos.executar()).toEqual({ afetados: 1 })
    expect([...c.armazenamento.objetos.keys()]).toEqual(['clientes/cli-1/lic-1/ciclos/a/full.zip'])
  })
})

describe('Modo simular', () => {
  it('6. rotação, retenção e órfãos não apagam nada e contam igual ao modo real', async () => {
    // Um mundo com algo a apagar nas três tarefas.
    const montar = () => {
      const { registros, objetos } = tresCiclos()
      return cenario({
        agora: AGORA,
        licencas: [umaLicenca(), umaLicenca({ id: 'morta', clienteId: 'cli-m', status: 'VENCIDA' })],
        registros: [...registros, umRegistro({ licencaId: 'morta', clienteId: 'cli-m', emitidoEm: diasAntes(91) })],
        objetos: [...objetos, ['clientes/cli-m/morta/ciclos/x/full.zip', 1], ['clientes/cli-x/lic-x/ciclos/a/full.zip', 1]],
      })
    }
    const simulado = montar()
    const real = montar()
    const t = tarefas(simulado)
    const r = tarefas(real)

    const contagemSimulada = [await t.rotacionar.executar({ simular: true }), await t.reter.executar({ simular: true }), await t.orfaos.executar({ simular: true })]
    const contagemReal = [await r.rotacionar.executar(), await r.reter.executar(), await r.orfaos.executar()]

    expect(contagemSimulada).toEqual(contagemReal)
    expect(simulado.armazenamento.objetos.size).toBe(8)
    expect(simulado.armazenamento.chamadasDeRemocao).toBe(0)
    expect(simulado.repositorio.linhas.every(l => l.status === 'CONFIRMADO')).toBe(true)
    expect(simulado.diario.texto).toContain('[SIMULAÇÃO] [backup] REMOVERIA clientes/cli-x/lic-x/')
  })
})
