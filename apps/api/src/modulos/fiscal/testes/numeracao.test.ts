// Testes das regras puras da numeração (fiscal FIS-07 §10.1).
import { describe, it, expect } from 'vitest'
import { decidirNumero, NUMERO_MAXIMO, numerosSemNota } from '../dominio/numeracao'

const contador = { numeroInicial: 1, proximoNumero: 42 }

describe('decidirNumero (tabela §4.1)', () => {
  it('1. sem contador: ausente → NUMERACAO_NAO_INICIADA; informado → usa sem mexer em contador', () => {
    expect(decidirNumero(null, null, null)).toEqual({ tipo: 'NUMERACAO_NAO_INICIADA' })
    expect(decidirNumero(null, 7, null)).toEqual({ tipo: 'USAR', numero: 7, novoProximo: null, pulados: 0 })
  })

  it('1. com contador: ausente → o próximo; igual ao próximo → usa e avança; acima → pula (2. pulados certo)', () => {
    expect(decidirNumero(contador, null, null)).toEqual({ tipo: 'USAR', numero: 42, novoProximo: 43, pulados: 0 })
    expect(decidirNumero(contador, 42, null)).toEqual({ tipo: 'USAR', numero: 42, novoProximo: 43, pulados: 0 })
    expect(decidirNumero(contador, 50, null)).toEqual({ tipo: 'USAR', numero: 50, novoProximo: 51, pulados: 8 })
  })

  it('1. abaixo do próximo: livre → usa sem mexer no contador; ocupado → NUMERO_OCUPADO com a ref', () => {
    expect(decidirNumero(contador, 9, { livre: true })).toEqual({ tipo: 'USAR', numero: 9, novoProximo: null, pulados: 0 })
    expect(decidirNumero(contador, 9, { livre: false, refQueUsa: 'andre-0009' })).toEqual({ tipo: 'NUMERO_OCUPADO', numero: 9, refQueUsa: 'andre-0009' })
    expect(decidirNumero(contador, 9, { livre: false, refQueUsa: null })).toEqual({ tipo: 'NUMERO_OCUPADO', numero: 9, refQueUsa: null })
    // Sem resposta sobre o número (não deveria acontecer): conservador, ocupado.
    expect(decidirNumero(contador, 9, null)).toEqual({ tipo: 'NUMERO_OCUPADO', numero: 9, refQueUsa: null })
  })

  it('1. limite: próximo 999.999.999 ainda é dado; 1.000.000.000 → NUMERACAO_ESGOTADA', () => {
    expect(decidirNumero({ numeroInicial: 1, proximoNumero: NUMERO_MAXIMO }, null, null)).toMatchObject({ tipo: 'USAR', numero: 999_999_999 })
    expect(decidirNumero({ numeroInicial: 1, proximoNumero: NUMERO_MAXIMO + 1 }, null, null)).toEqual({ tipo: 'NUMERACAO_ESGOTADA' })
  })
})

describe('numerosSemNota (§6.1.5)', () => {
  it('pula os ocupados (notas e faixas, mesmo fora de ordem e sobrepostos), em ordem crescente', () => {
    const ocupados = [{ inicio: 5, fim: 7 }, { inicio: 2, fim: 2 }, { inicio: 6, fim: 9 }, { inicio: 12, fim: 12 }]
    expect(numerosSemNota({ numeroInicial: 1, proximoNumero: 14 }, ocupados, 100)).toEqual([1, 3, 4, 10, 11, 13])
  })

  it('respeita o limite, o intervalo vazio e faixas fora do intervalo', () => {
    expect(numerosSemNota({ numeroInicial: 1, proximoNumero: 1000 }, [], 201)).toHaveLength(201)
    expect(numerosSemNota({ numeroInicial: 5, proximoNumero: 5 }, [], 10)).toEqual([])
    expect(numerosSemNota({ numeroInicial: 10, proximoNumero: 13 }, [{ inicio: 1, fim: 3 }, { inicio: 50, fim: 60 }], 10)).toEqual([10, 11, 12])
  })

  it('série enorme (milhões de números pulados) responde sem andar número a número', () => {
    const inicio = Date.now()
    const livres = numerosSemNota({ numeroInicial: 1, proximoNumero: 900_000_000 }, [{ inicio: 1, fim: 899_999_000 }], 201)
    expect(livres[0]).toBe(899_999_001)
    expect(livres).toHaveLength(201)
    expect(Date.now() - inicio).toBeLessThan(200)
  })
})
