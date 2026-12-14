// Testes do caso de uso SolicitarRestauracao (SPEC-02 §10.8).
import { describe, it, expect } from 'vitest'
import { cenario } from './em-memoria/cenario'
import { umaLicenca, umRegistro } from './em-memoria/fabricas'

const BASE = 'clientes/cli-1/lic-1/ciclos/2026-11-30/'

// Uma corrente com o full (seq 0) e "n" fragmentos, cada elo confirmado num dia.
function corrente(n: number) {
  const elos = [umRegistro({ chave: `${BASE}full.zip`, tamanhoRealBytes: 1000, confirmadoEm: new Date('2026-11-30T10:00:00Z') })]
  for (let s = 1; s <= n; s++)
    elos.push(umRegistro({
      tipo: 'FRAGMENTO', sequencia: s, chave: `${BASE}frag-00${s}.zip`, tamanhoRealBytes: 100 * s,
      confirmadoEm: new Date(Date.UTC(2026, 10, 30 + s, 10)),
    }))
  return elos
}
// Coloca no bucket os arquivos de todos os elos (menos os de "faltando").
const noBucket = (elos: ReturnType<typeof corrente>, faltando: number[] = []) =>
  elos.filter(e => !faltando.includes(e.sequencia)).map(e => [e.chave, e.tamanhoRealBytes!] as [string, number])

const pedido = { licencaId: 'lic-1', hwidDoToken: 'HWID-1' }

describe('SolicitarRestauracao', () => {
  it('1. corrente completa → cadeiaCompleta true, nada indisponível, totalBytes = soma', async () => {
    const elos = corrente(2)
    const resposta = await cenario({ registros: elos, objetos: noBucket(elos) }).solicitarRestauracao.executar(pedido)
    expect(resposta).toMatchObject({ ciclo: '2026-11-30', indisponiveis: [], cadeiaCompleta: true, totalBytes: 1300 })
    expect(resposta.arquivos.map(a => a.sequencia)).toEqual([0, 1, 2])
    expect(resposta.arquivos[0]).toEqual({
      tipo: 'FULL', sequencia: 0, url: `https://bucket.example.com/${BASE}full.zip?get`, chave: `${BASE}full.zip`,
      tamanhoBytes: 1000, geradoEm: new Date('2026-11-30T10:00:00Z'),
    })
  })

  it('2. elo 2 de 4 ausente → arquivos 0 e 1, indisponiveis [2], restauraAte = data do elo 1', async () => {
    const elos = corrente(3)
    const resposta = await cenario({ registros: elos, objetos: noBucket(elos, [2]) }).solicitarRestauracao.executar(pedido)
    expect(resposta.arquivos.map(a => a.sequencia)).toEqual([0, 1])
    expect(resposta).toMatchObject({ indisponiveis: [2], cadeiaCompleta: false, restauraAte: new Date('2026-12-01T10:00:00Z'), totalBytes: 1100 })
  })

  it('diário: sempre registra o download emitido; com buraco, registra também o aviso', async () => {
    // Corrente completa: só a linha "download emitido" (nível info).
    const elos = corrente(2)
    const completa = cenario({ registros: elos, objetos: noBucket(elos) })
    await completa.solicitarRestauracao.executar(pedido)
    expect(completa.diario.linhas.map(l => l.nivel)).toEqual(['info'])
    expect(completa.diario.texto).toContain('download emitido — licenca=lic-1 ciclo=2026-11-30 arquivos=3 hwid=HWID-1')
    // Elo 2 ausente: o aviso do buraco vem antes e lista o elo que sumiu.
    const furada = cenario({ registros: corrente(3), objetos: noBucket(corrente(3), [2]) })
    await furada.solicitarRestauracao.executar(pedido)
    expect(furada.diario.linhas.map(l => l.nivel)).toEqual(['aviso', 'info'])
    expect(furada.diario.texto).toContain('corrente com buraco — licenca=lic-1 ciclo=2026-11-30 elos ausentes na nuvem: 2')
  })

  it('3. expiraEm é o MENOR prazo entre as URLs', async () => {
    const elos = corrente(2)
    const resposta = await cenario({ registros: elos, objetos: noBucket(elos) }).solicitarRestauracao.executar(pedido)
    // O bucket em memória dá a cada URL 1 s a mais que a anterior: a menor é a primeira (12:05:01).
    expect(resposta.expiraEm).toBe('2026-12-01T12:05:01.000Z')
  })

  it('4. só fragmentos → BACKUP_CORRENTE_SEM_FULL', async () => {
    const elos = corrente(2).slice(1)
    await expect(cenario({ registros: elos, objetos: noBucket(elos) }).solicitarRestauracao.executar(pedido)).rejects.toMatchObject({
      codigo: 'BACKUP_CORRENTE_SEM_FULL', message: 'O ciclo 2026-11-30 não tem full confirmado — os fragmentos sozinhos não restauram nada.',
    })
  })

  it('ciclo sem backup → BACKUP_INEXISTENTE; o próprio full sumiu → BACKUP_INEXISTENTE (não disponível)', async () => {
    await expect(cenario().solicitarRestauracao.executar({ ...pedido, ciclo: '2026-11-23' })).rejects.toThrow(
      'Nenhum backup confirmado no ciclo 2026-11-23 para esta licença.',
    )
    await expect(cenario({ registros: corrente(1) }).solicitarRestauracao.executar(pedido)).rejects.toThrow(
      'O backup registrado não está mais disponível na nuvem.',
    )
  })

  it('trial com full ainda baixa (a regra do trial é só do envio); vencida não baixa', async () => {
    const elos = corrente(0)
    const trial = cenario({ licencas: [umaLicenca({ isTrial: true })], registros: elos, objetos: noBucket(elos) })
    await expect(trial.solicitarRestauracao.executar(pedido)).resolves.toMatchObject({ cadeiaCompleta: true })
    const vencida = cenario({ licencas: [umaLicenca({ status: 'VENCIDA' })], registros: elos, objetos: noBucket(elos) })
    await expect(vencida.solicitarRestauracao.executar(pedido)).rejects.toMatchObject({ codigo: 'BACKUP_PLANO_INATIVO' })
  })
})
