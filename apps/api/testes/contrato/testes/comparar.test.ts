// Testes da comparação com a gravação (PLAT-07 §10.2).
import { describe, it, expect } from 'vitest'
import { compararComGravacao } from '../comparar'

const gravada = { status: 200, corpo: { a: 1, b: { c: 'x', d: null }, lista: [1, 2] } }

describe('compararComGravacao', () => {
  it('1. mesmas chaves em outra ordem: nenhuma diferença', () => {
    expect(compararComGravacao({ status: 200, corpo: { lista: [1, 2], b: { d: null, c: 'x' }, a: 1 } }, gravada)).toEqual([])
  })

  it('2. status diferente', () => {
    expect(compararComGravacao({ ...gravada, status: 201 }, gravada)).toEqual([{ caminho: 'status', esperado: 200, recebido: 201 }])
  })

  it('3. campo a mais na resposta é diferença', () => {
    const diferencas = compararComGravacao({ status: 200, corpo: { ...gravada.corpo, extra: true } }, gravada)
    expect(diferencas).toEqual([{ caminho: 'corpo.extra', esperado: '(ausente)', recebido: true }])
  })

  it('4. campo faltando é diferença', () => {
    const { a: _semA, ...resto } = gravada.corpo
    expect(compararComGravacao({ status: 200, corpo: resto }, gravada)).toEqual([{ caminho: 'corpo.a', esperado: 1, recebido: '(ausente)' }])
  })

  it('5. null gravado e campo ausente é diferença', () => {
    const corpo = { ...gravada.corpo, b: { c: 'x' } }
    expect(compararComGravacao({ status: 200, corpo }, gravada)).toEqual([{ caminho: 'corpo.b.d', esperado: null, recebido: '(ausente)' }])
  })

  it('6. lista com um item a menos é diferença', () => {
    const corpo = { ...gravada.corpo, lista: [1] }
    expect(compararComGravacao({ status: 200, corpo }, gravada)).toEqual([{ caminho: 'corpo.lista', esperado: [1, 2], recebido: [1] }])
  })
})
