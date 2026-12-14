// A semeadura dos contratos põe os envios "de hoje" sempre no dia de hoje (São Paulo),
// mesmo quando a suíte roda logo depois da meia-noite, e mantém a ordem entre eles.
import { describe, it, expect } from 'vitest'
import { hojeHa } from './semear'

// O dia (AAAA-MM-DD) de um instante no relógio de São Paulo.
const diaEmSaoPaulo = (d: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(d)

describe('hojeHa', () => {
  it('no meio do dia: é simplesmente "agora menos N segundos"', () => {
    const agora = new Date('2026-12-02T15:00:00Z') // 12:00 em São Paulo
    expect(hojeHa(300, agora).toISOString()).toBe('2026-12-02T14:55:00.000Z')
  })

  it('logo depois da meia-noite: continua no mesmo dia e na mesma ordem', () => {
    const agora = new Date('2026-12-02T03:00:30Z') // 00:00:30 em São Paulo
    const maisAntigo = hojeHa(300, agora)
    const maisNovo = hojeHa(10, agora)
    expect(diaEmSaoPaulo(maisAntigo)).toBe('2026-12-02')
    expect(diaEmSaoPaulo(maisNovo)).toBe('2026-12-02')
    expect(maisAntigo.getTime()).toBeLessThan(maisNovo.getTime())
  })
})
