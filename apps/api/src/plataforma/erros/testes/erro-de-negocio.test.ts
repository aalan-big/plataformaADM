// Testes do erro de negócio (PLAT-02 §10.1).
import { describe, it, expect } from 'vitest'
import { ErroDeNegocio } from '../erro-de-negocio'

describe('ErroDeNegocio', () => {
  it('1. guarda código, mensagem, tipo e detalhes (null por padrão)', () => {
    const erro = new ErroDeNegocio('X', 'msg', 'CONFLITO')
    expect(erro.codigo).toBe('X')
    expect(erro.mensagem).toBe('msg')
    expect(erro.tipo).toBe('CONFLITO')
    expect(erro.detalhes).toBeNull()
  })

  it('2. é um Error de verdade (aparece em catch e tem pilha)', () => {
    const erro = new ErroDeNegocio('X', 'msg', 'PROIBIDO')
    expect(erro).toBeInstanceOf(Error)
    expect(erro).toBeInstanceOf(ErroDeNegocio)
    expect(erro.name).toBe('ErroDeNegocio')
  })
})
