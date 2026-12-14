// Testes das funções puras do emitente do ERP (fiscal FIS-09 §6.B.5): a conferência do corpo e o contexto.
import { describe, it, expect } from 'vitest'
import type { Request } from 'express'
import { conferirCorpoContraEmitente, contextoDoErp } from '../http/emitente-do-erp'

const emitente = { licencaId: 'lic-1', cnpj: '12345678000195', ambiente: 2 }

describe('conferirCorpoContraEmitente', () => {
  it('CNPJ e ambiente iguais aos da ficha (ou ausentes): passa', () => {
    expect(() => conferirCorpoContraEmitente(emitente, { cnpj: '12345678000195', ambiente: 2 })).not.toThrow()
    expect(() => conferirCorpoContraEmitente(emitente, {})).not.toThrow()
  })

  it('CNPJ de outra empresa → 403 CNPJ_DIFERENTE_DA_LICENCA, sem repetir o CNPJ da ficha na mensagem', () => {
    try {
      conferirCorpoContraEmitente(emitente, { cnpj: '99999999000199', ambiente: 2 })
      expect.unreachable()
    } catch (erro) {
      expect(erro).toMatchObject({ codigo: 'CNPJ_DIFERENTE_DA_LICENCA', tipo: 'PROIBIDO' })
      expect((erro as Error).message).not.toContain('12345678000195')
    }
  })

  it('ambiente diferente → 409 AMBIENTE_DIFERENTE_DA_FICHA', () => {
    expect(() => conferirCorpoContraEmitente(emitente, { cnpj: '12345678000195', ambiente: 1 }))
      .toThrowError(expect.objectContaining({ codigo: 'AMBIENTE_DIFERENTE_DA_FICHA', tipo: 'CONFLITO' }))
  })

  it('o CNPJ vem antes do ambiente: os dois errados respondem CNPJ_DIFERENTE_DA_LICENCA', () => {
    expect(() => conferirCorpoContraEmitente(emitente, { cnpj: '99999999000199', ambiente: 1 }))
      .toThrowError(expect.objectContaining({ codigo: 'CNPJ_DIFERENTE_DA_LICENCA' }))
  })
})

describe('contextoDoErp', () => {
  it('quem pediu é a LICENÇA; o id da requisição vira UUID para a NotaBig', () => {
    const req = { requisicaoId: 'a1b2c3d4e5f60718293a4b5c6d7e8f90' } as Request
    expect(contextoDoErp(req, emitente)).toEqual({
      idDaRequisicao: 'a1b2c3d4-e5f6-0718-293a-4b5c6d7e8f90', requisicaoId: 'a1b2c3d4e5f60718293a4b5c6d7e8f90', quem: 'lic-1',
    })
  })
})
