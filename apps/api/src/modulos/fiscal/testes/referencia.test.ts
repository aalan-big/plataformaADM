// Testes da regra da "ref" da nota (fiscal FIS-03 §10.1).
import { describe, it, expect } from 'vitest'
import { ehReferenciaValida, TAMANHO_MAXIMO_DA_REF } from '../dominio/referencia'

describe('ehReferenciaValida', () => {
  it('1. de 1 a 60 caracteres → válida; vazia, 61 caracteres ou número → inválida', () => {
    expect(TAMANHO_MAXIMO_DA_REF).toBe(60)
    expect(ehReferenciaValida('a')).toBe(true)
    expect(ehReferenciaValida('x'.repeat(60))).toBe(true)
    expect(ehReferenciaValida('')).toBe(false)
    expect(ehReferenciaValida('x'.repeat(61))).toBe(false)
    expect(ehReferenciaValida(1)).toBe(false)
  })
})
