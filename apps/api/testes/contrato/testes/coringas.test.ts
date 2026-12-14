// Testes dos coringas (PLAT-07 §10.1).
import { describe, it, expect } from 'vitest'
import { aplicarCoringasAutomaticos, casaComCoringa } from '../coringas'

describe('coringas', () => {
  it('1. <uuid> casa com um UUID e não com texto qualquer', () => {
    expect(casaComCoringa('<uuid>', '3f2504e0-4f89-41d3-9a0c-0305e82c3301')).toBe(true)
    expect(casaComCoringa('<uuid>', 'abc')).toBe(false)
  })

  it('2. coringas no meio de um texto', () => {
    const gravado = 'clientes/<uuid>/<uuid>/ciclos/<ciclo-corrente>/full.zip'
    const real = 'clientes/3f2504e0-4f89-41d3-9a0c-0305e82c3301/8c1e2d3a-1b2c-4d5e-8f90-112233445566/ciclos/2026-11-30/full.zip'
    expect(casaComCoringa(gravado, real)).toBe(true)
    expect(casaComCoringa(gravado, real, { '<ciclo-corrente>': '2026-11-30' })).toBe(true)
    expect(casaComCoringa(gravado, real, { '<ciclo-corrente>': '2026-12-07' })).toBe(false)
    expect(casaComCoringa(gravado, real.replace('full.zip', 'frag-001.zip'))).toBe(false)
  })

  it('3. ao gravar, UUID, data ISO e URL viram coringas automaticamente', () => {
    const corpo = {
      id: '3f2504e0-4f89-41d3-9a0c-0305e82c3301',
      chave: 'clientes/3f2504e0-4f89-41d3-9a0c-0305e82c3301/full.zip',
      expiraEm: '2026-12-01T10:00:00.000Z',
      url: 'https://r2.example.com/x?assinatura=1',
      lista: [{ quando: '2026-12-01T10:00:00Z' }],
      total: 3,
    }
    expect(aplicarCoringasAutomaticos(corpo)).toEqual({
      id: '<uuid>',
      chave: 'clientes/<uuid>/full.zip',
      expiraEm: '<data-iso>',
      url: '<url-assinada>',
      lista: [{ quando: '<data-iso>' }],
      total: 3,
    })
  })
})
