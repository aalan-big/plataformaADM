// Testes do caso de uso MontarPainel (SPEC-02 §10.9) e do ListarEventos.
import { describe, it, expect } from 'vitest'
import { cenario } from './em-memoria/cenario'
import { umaLicencaNoPainel, umRegistro } from './em-memoria/fabricas'

// "agora" do cenário: 2026-12-01 12:00 UTC. Um full confirmado "h" horas antes disso.
const fullHa = (licencaId: string, horas: number, ciclo = '2026-11-30') =>
  umRegistro({ licencaId, ciclo, confirmadoEm: new Date(Date.UTC(2026, 11, 1, 12) - horas * 3_600_000) })

describe('MontarPainel', () => {
  it('1 e 2. NUNCA primeiro; depois ATRASADO (40 h), EM_DIA (10 h) e NAO_ELEGIVEL (trial)', async () => {
    const c = cenario({
      noPainel: [
        umaLicencaNoPainel({ id: 'em-dia' }),
        umaLicencaNoPainel({ id: 'trial', isTrial: true }),
        umaLicencaNoPainel({ id: 'nunca' }),
        umaLicencaNoPainel({ id: 'atrasada' }),
      ],
      registros: [fullHa('em-dia', 10), fullHa('atrasada', 40), fullHa('trial', 1)],
    })
    const painel = await c.montarPainel.executar()
    expect(painel.itens.map(i => [i.licencaId, i.situacao, i.horasDesdeUltimo])).toEqual([
      ['nunca', 'NUNCA', null],
      ['atrasada', 'ATRASADO', 40],
      ['em-dia', 'EM_DIA', 10],
      ['trial', 'NAO_ELEGIVEL', 1],
    ])
    expect(painel.resumo).toEqual({ elegiveis: 3, emDia: 1, atrasados: 1, nunca: 1, bytesTotal: 30_000, horasAteAtrasado: 36 })
  })

  it('2b. fronteira das 36 h: exatamente 36 h ainda é EM_DIA; um minuto a mais já é ATRASADO', async () => {
    // Igual ao legado: atrasado é MAIS de 36 horas (horasDesde > 36), não "36 ou mais".
    const c = cenario({
      noPainel: [umaLicencaNoPainel({ id: 'no-limite' }), umaLicencaNoPainel({ id: 'passou' })],
      registros: [fullHa('no-limite', 36), fullHa('passou', 36 + 1 / 60)],
    })
    const situacoes = Object.fromEntries((await c.montarPainel.executar()).itens.map(i => [i.licencaId, i.situacao]))
    expect(situacoes).toEqual({ 'no-limite': 'EM_DIA', passou: 'ATRASADO' })
  })

  it('3. fragmento de ciclo diferente do full não entra na corrente nem nos bytes', async () => {
    const c = cenario({
      noPainel: [umaLicencaNoPainel()],
      registros: [
        fullHa('lic-1', 20),
        umRegistro({ tipo: 'FRAGMENTO', sequencia: 1, tamanhoRealBytes: 500, confirmadoEm: new Date('2026-12-01T06:00:00Z') }),
        umRegistro({ tipo: 'FRAGMENTO', sequencia: 3, ciclo: '2026-11-23', tamanhoRealBytes: 999 }),
      ],
    })
    const [item] = (await c.montarPainel.executar()).itens
    expect(item!.corrente).toEqual({ elos: 1, bytes: 500, ultimaSequencia: 1, lista: [{ sequencia: 1, bytes: 500, geradoEm: new Date('2026-12-01T06:00:00Z') }] })
    // A referência é o último elo (6 h atrás), não o full (20 h atrás).
    expect(item!.horasDesdeUltimo).toBe(6)
  })

  it('4. prefixo = clientes/<clienteId>/<licencaId>/ e falhas dos últimos 7 dias', async () => {
    const c = cenario({
      noPainel: [umaLicencaNoPainel({ id: 'lic-9', clienteId: 'cli-9' })],
      registros: [
        umRegistro({ licencaId: 'lic-9', status: 'FALHOU', emitidoEm: new Date('2026-11-30T00:00:00Z') }),
        umRegistro({ licencaId: 'lic-9', status: 'FALHOU', emitidoEm: new Date('2026-11-20T00:00:00Z') }), // mais de 7 dias
      ],
    })
    expect((await c.montarPainel.executar()).itens[0]).toMatchObject({ prefixo: 'clientes/cli-9/lic-9/', falhas7Dias: 1, full: null, ciclo: null })
  })
})

describe('ListarEventos', () => {
  it('lista os eventos com o prefixo; licença inexistente → BACKUP_LICENCA_NAO_ENCONTRADA', async () => {
    const c = cenario({ registros: [umRegistro({ id: 'r1' })] })
    expect(await c.listarEventos.executar({ licencaId: 'lic-1' })).toEqual({
      licencaId: 'lic-1',
      prefixo: 'clientes/cli-1/lic-1/',
      eventos: [{
        id: 'r1', tipo: 'FULL', ciclo: '2026-11-30', sequencia: 0, status: 'CONFIRMADO', origem: 'AUTOMATICO', tamanhoBytes: 10_000,
        hwid: 'HWID-1', emitidoEm: new Date('2026-11-30T12:00:00Z'), confirmadoEm: new Date('2026-11-30T12:05:00Z'), erro: null,
      }],
    })
    await expect(cenario({ licencas: [] }).listarEventos.executar({ licencaId: 'x' })).rejects.toMatchObject({ codigo: 'BACKUP_LICENCA_NAO_ENCONTRADA' })
  })
})
