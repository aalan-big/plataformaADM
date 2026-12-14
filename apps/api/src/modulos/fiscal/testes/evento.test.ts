// Testes das regras puras dos eventos da nota e do hash do texto (fiscal FIS-05 §10.1).
import { describe, it, expect } from 'vitest'
import { hashDoTexto } from '../aplicacao/hash-do-texto'
import { CORRECAO, eventoPodeIrPara, JUSTIFICATIVA, MAXIMO_DE_CARTAS, situacaoAntesDeEnviarOEvento, type SituacaoDoEvento } from '../dominio/evento'

describe('dominio/evento', () => {
  it('1. situacaoAntesDeEnviarOEvento: null, ENVIANDO e RECUSADO → ENVIANDO; REGISTRADO → null (não regrava)', () => {
    expect(situacaoAntesDeEnviarOEvento(null)).toBe('ENVIANDO')
    expect(situacaoAntesDeEnviarOEvento('ENVIANDO')).toBe('ENVIANDO')
    expect(situacaoAntesDeEnviarOEvento('RECUSADO')).toBe('ENVIANDO')
    expect(situacaoAntesDeEnviarOEvento('REGISTRADO')).toBeNull()
  })

  it('2. eventoPodeIrPara: as 9 combinações (REGISTRADO é o fim)', () => {
    const tabela: [SituacaoDoEvento, SituacaoDoEvento, boolean][] = [
      ['ENVIANDO', 'ENVIANDO', false], ['ENVIANDO', 'REGISTRADO', true], ['ENVIANDO', 'RECUSADO', true],
      ['RECUSADO', 'ENVIANDO', true], ['RECUSADO', 'REGISTRADO', true], ['RECUSADO', 'RECUSADO', true],
      ['REGISTRADO', 'ENVIANDO', false], ['REGISTRADO', 'REGISTRADO', true], ['REGISTRADO', 'RECUSADO', false],
    ]
    for (const [de, para, esperado] of tabela) expect(eventoPodeIrPara(de, para), `${de} → ${para}`).toBe(esperado)
  })

  it('limites do OpenAPI da NotaBig', () => {
    expect([JUSTIFICATIVA.minimo, JUSTIFICATIVA.maximo, CORRECAO.minimo, CORRECAO.maximo, MAXIMO_DE_CARTAS]).toEqual([15, 255, 15, 1000, 20])
  })
})

describe('aplicacao/hash-do-texto', () => {
  it('3. 64 caracteres hexadecimais; espaços das pontas não contam; textos diferentes → hashes diferentes', () => {
    const hash = hashDoTexto('Venda cancelada pelo cliente')
    expect(hash).toMatch(/^[0-9a-f]{64}$/)
    expect(hashDoTexto('  abc  ')).toBe(hashDoTexto('abc'))
    expect(hashDoTexto('abc')).not.toBe(hashDoTexto('abd'))
    // Valor conhecido do sha256 de "abc" (confere que é mesmo sha256 em hexadecimal minúsculo).
    expect(hashDoTexto('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad')
  })
})
