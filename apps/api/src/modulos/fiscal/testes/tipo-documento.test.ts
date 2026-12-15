// Testes do modelo de documento liberado nesta fase (fiscal FIS-03 §10.2 item 1).
import { describe, it, expect } from 'vitest'
import { exigirModeloLiberado, MODELO } from '../dominio/tipo-documento'

describe('exigirModeloLiberado', () => {
  it('1. 55 (NF-e) passa; 65 (NFC-e) → 409 MODELO_NAO_LIBERADO (tipo CONFLITO), sem detalhes', () => {
    expect(() => exigirModeloLiberado(MODELO.NFE)).not.toThrow()
    expect(() => exigirModeloLiberado(MODELO.NFCE)).toThrow(expect.objectContaining({
      codigo: 'MODELO_NAO_LIBERADO', tipo: 'CONFLITO', detalhes: null,
      message: 'Esta plataforma só emite NF-e (modelo 55) por enquanto.',
    }))
  })
})
