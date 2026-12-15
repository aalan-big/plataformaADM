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

  // FIS-11 (P-1): em produção ([1]) a frase "só emite em homologação" ficaria errada.
  // O código e o tipo não mudam; só o texto passa a dizer o que está liberado.
  it('2b. liberados [1] (só produção): 1 passa; 2 → 409 com a mensagem que cita o liberado', () => {
    expect(() => exigirAmbienteLiberado(1, [1])).not.toThrow()
    expect(() => exigirAmbienteLiberado(2, [1])).toThrow(expect.objectContaining({
      codigo: 'AMBIENTE_NAO_LIBERADO', tipo: 'CONFLITO', detalhes: null,
      message: 'Esta plataforma não emite no ambiente 2 (homologação) agora. Ambientes liberados: 1 (produção).',
    }))
  })
})
