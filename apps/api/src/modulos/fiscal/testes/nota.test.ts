// Testes das situações da nota e das transições permitidas (fiscal FIS-04 §10.1 e §6.1).
import { describe, it, expect } from 'vitest'
import { podeIrPara, situacaoAntesDeEnviar, type SituacaoDoRegistro } from '../dominio/nota'

describe('situacaoAntesDeEnviar', () => {
  it('1. sem registro, ENVIANDO, RECUSADA e REJEITADA → ENVIANDO; PROCESSANDO, AUTORIZADA, DENEGADA e CANCELADA → null (não rebaixa)', () => {
    expect(situacaoAntesDeEnviar(null)).toBe('ENVIANDO')
    for (const atual of ['ENVIANDO', 'RECUSADA', 'REJEITADA'] as const) expect(situacaoAntesDeEnviar(atual), atual).toBe('ENVIANDO')
    for (const atual of ['PROCESSANDO', 'AUTORIZADA', 'DENEGADA', 'CANCELADA'] as const) expect(situacaoAntesDeEnviar(atual), atual).toBeNull()
  })
})

describe('podeIrPara (as 49 combinações da tabela §6.1)', () => {
  // A tabela da spec, linha por linha: "s" = sim, "n" = não. Colunas na ordem de PARA.
  const PARA: SituacaoDoRegistro[] = ['ENVIANDO', 'PROCESSANDO', 'AUTORIZADA', 'REJEITADA', 'DENEGADA', 'CANCELADA', 'RECUSADA']
  const TABELA: Record<SituacaoDoRegistro, string> = {
    //           ENV PRO AUT REJ DEN CAN REC
    ENVIANDO:    'n   s   s   s   s   s   s',
    PROCESSANDO: 'n   s   s   s   s   s   n',
    AUTORIZADA:  'n   n   s   n   n   s   n',
    REJEITADA:   'n   s   s   s   s   n   n',
    DENEGADA:    'n   n   n   n   s   n   n',
    CANCELADA:   'n   n   n   n   n   s   n',
    RECUSADA:    'n   s   s   s   s   n   s',
  }
  // ENVIANDO nunca é destino de uma RESPOSTA (só é gravado antes do envio): coluna toda "n".
  const casos = Object.entries(TABELA).flatMap(([de, linha]) =>
    linha.split(/\s+/).map((marca, i) => [de as SituacaoDoRegistro, PARA[i] as SituacaoDoRegistro, marca === 's'] as const))

  it('2. são 49 combinações', () => { expect(casos).toHaveLength(49) })

  it.each(casos)('%s → %s: %s', (de, para, permitido) => {
    expect(podeIrPara(de, para)).toBe(permitido)
  })
})
