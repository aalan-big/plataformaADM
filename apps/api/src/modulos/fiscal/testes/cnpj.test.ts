// Testes da regra do CNPJ nesta fase: 14 dígitos, sempre como texto (fiscal FIS-02 §10.1).
import { describe, it, expect } from 'vitest'
import { ehCnpjValido } from '../dominio/cnpj'

describe('ehCnpjValido', () => {
  it('1. 14 dígitos em texto → válido (o zero da frente é preservado)', () => {
    expect(ehCnpjValido('11222333000181')).toBe(true)
    expect(ehCnpjValido('01234567000189')).toBe(true)
  })

  it.each([['13 dígitos', '1122233300018'], ['15 dígitos', '112223330001811'], ['com pontuação', '11.222.333/0001-81'],
    ['número', 11222333000181], ['null', null], ['letras', '11ABC333000181']])('2. %s → inválido', (_caso, valor) => {
    expect(ehCnpjValido(valor)).toBe(false)
  })
})
