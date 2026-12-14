// Testes do ambiente fiscal liberado (fiscal FIS-03 §10.2 item 2).
import { describe, it, expect } from 'vitest'
import { exigirAmbienteLiberado } from '../dominio/ambiente'

describe('exigirAmbienteLiberado', () => {
  it('2. liberados [2]: 2 passa, 1 → 409 AMBIENTE_NAO_LIBERADO; liberados [1, 2]: os dois passam', () => {
    expect(() => exigirAmbienteLiberado(2, [2])).not.toThrow()
    expect(() => exigirAmbienteLiberado(1, [2])).toThrow(expect.objectContaining({
      codigo: 'AMBIENTE_NAO_LIBERADO', tipo: 'CONFLITO', detalhes: null,
      message: 'Esta plataforma só emite em homologação (ambiente 2) por enquanto.',
    }))
    expect(() => exigirAmbienteLiberado(1, [1, 2])).not.toThrow()
    expect(() => exigirAmbienteLiberado(2, [1, 2])).not.toThrow()
  })
})
