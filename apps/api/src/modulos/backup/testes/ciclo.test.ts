// Testes do ciclo semanal do backup (SPEC-02 §10.1).
// O ciclo é a segunda-feira da semana no fuso de São Paulo; o "dia" do limite diário
// também vira à meia-noite de São Paulo. São Paulo está em UTC−3 (sem horário de verão).
import { describe, it, expect } from 'vitest'
import { cicloAtual, inicioDoDiaEmSaoPaulo } from '../dominio/ciclo'

describe('cicloAtual', () => {
  it('1. segunda 00:00 em SP → o próprio dia', () => {
    // 2026-11-30 é uma segunda-feira; 00:00 em SP = 03:00 em UTC.
    expect(cicloAtual(new Date('2026-11-30T03:00:00Z'))).toBe('2026-11-30')
  })

  it('2. domingo 22:00 em SP (segunda 01:00 UTC) → a segunda ANTERIOR', () => {
    // Em UTC já é segunda dia 30, mas em SP ainda é domingo dia 29.
    expect(cicloAtual(new Date('2026-11-30T01:00:00Z'))).toBe('2026-11-23')
  })

  it('3. quarta → a segunda da mesma semana; virada de mês e de ano', () => {
    expect(cicloAtual(new Date('2026-12-02T15:00:00Z'))).toBe('2026-11-30') // quarta, volta para novembro
    expect(cicloAtual(new Date('2027-01-01T15:00:00Z'))).toBe('2026-12-28') // sexta, volta para o ano anterior
  })
})

describe('inicioDoDiaEmSaoPaulo', () => {
  it('4. às 23:59 em SP → meia-noite daquele dia (03:00 UTC)', () => {
    // 23:59 de 01/12 em SP = 02:59 de 02/12 em UTC.
    expect(inicioDoDiaEmSaoPaulo(new Date('2026-12-02T02:59:00Z')).toISOString()).toBe('2026-12-01T03:00:00.000Z')
  })
})
