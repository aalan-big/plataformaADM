// Testes das regras puras da inutilização (fiscal FIS-07 §10.2).
import { describe, it, expect } from 'vitest'
import {
  anoAtualEmSaoPaulo, cruzamento, faixasSeCruzam, inutilizacaoPodeIrPara, MAXIMO_DE_NUMEROS_POR_FAIXA, situacaoAntesDeInutilizar, UFS,
  type SituacaoDaInutilizacao,
} from '../dominio/inutilizacao'

describe('dominio/inutilizacao', () => {
  it('1. faixasSeCruzam: encostadas não; cruzadas, contidas e iguais sim', () => {
    expect(faixasSeCruzam({ inicio: 1, fim: 5 }, { inicio: 6, fim: 10 })).toBe(false)
    expect(faixasSeCruzam({ inicio: 6, fim: 10 }, { inicio: 1, fim: 5 })).toBe(false)
    expect(faixasSeCruzam({ inicio: 1, fim: 5 }, { inicio: 5, fim: 10 })).toBe(true)
    expect(faixasSeCruzam({ inicio: 1, fim: 10 }, { inicio: 3, fim: 4 })).toBe(true)
    expect(faixasSeCruzam({ inicio: 3, fim: 4 }, { inicio: 1, fim: 10 })).toBe(true)
    expect(faixasSeCruzam({ inicio: 7, fim: 7 }, { inicio: 7, fim: 7 })).toBe(true)
    expect(cruzamento({ inicio: 1, fim: 10 }, { inicio: 8, fim: 20 })).toEqual({ inicio: 8, fim: 10 })
  })

  it('2. situacaoAntesDeInutilizar e as transições (INUTILIZADA é o fim)', () => {
    expect([situacaoAntesDeInutilizar(null), situacaoAntesDeInutilizar('ENVIANDO'), situacaoAntesDeInutilizar('RECUSADA'), situacaoAntesDeInutilizar('INUTILIZADA')])
      .toEqual(['ENVIANDO', 'ENVIANDO', 'ENVIANDO', null])
    const tabela: [SituacaoDaInutilizacao, SituacaoDaInutilizacao, boolean][] = [
      ['ENVIANDO', 'INUTILIZADA', true], ['ENVIANDO', 'RECUSADA', true], ['ENVIANDO', 'ENVIANDO', false],
      ['RECUSADA', 'ENVIANDO', true], ['RECUSADA', 'INUTILIZADA', true], ['INUTILIZADA', 'RECUSADA', false], ['INUTILIZADA', 'INUTILIZADA', true],
    ]
    for (const [de, para, esperado] of tabela) expect(inutilizacaoPodeIrPara(de, para), `${de} → ${para}`).toBe(esperado)
  })

  it('3. UFs: as 27 siglas; MAXIMO_DE_NUMEROS_POR_FAIXA = 1000 (D-8)', () => {
    expect(UFS).toHaveLength(27)
    expect(UFS).toContain('CE')
    expect((UFS as readonly string[]).includes('XX')).toBe(false)
    expect(MAXIMO_DE_NUMEROS_POR_FAIXA).toBe(1000)
  })

  it('anoAtualEmSaoPaulo: 31/12 às 23:30 de Brasília (já 01/01 em UTC) ainda é o ano velho', () => {
    expect(anoAtualEmSaoPaulo(new Date('2027-01-01T02:30:00Z'))).toBe(2026) // 23:30 de 31/12/2026 em Brasília
    expect(anoAtualEmSaoPaulo(new Date('2027-01-01T03:30:00Z'))).toBe(2027) // 00:30 de 01/01/2027 em Brasília
  })
})
