// Testes da leitura e comparação de versões (PLAT-04 §10.1).
import { describe, it, expect } from 'vitest'
import { lerVersao, versaoMenor } from '../versao-do-erp'

describe('versão do ERP', () => {
  it('1. lerVersao aceita só MAIOR.MENOR.CORRECAO', () => {
    expect(lerVersao('2.14.0')).toEqual([2, 14, 0])
    for (const invalida of ['2.14', '', 'v2.14.0', undefined]) expect(lerVersao(invalida)).toBeNull()
  })

  it('2. versaoMenor compara número a número (2.9 é menor que 2.14)', () => {
    expect(versaoMenor([2, 9, 0], [2, 14, 0])).toBe(true)
    expect(versaoMenor([2, 14, 0], [2, 14, 0])).toBe(false)
    expect(versaoMenor([3, 0, 0], [2, 99, 99])).toBe(false)
  })
})
