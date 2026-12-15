// Testes da normalização do id da requisição para UUID (fiscal FIS-01 §10.3 e §6.4.2).
import { describe, it, expect } from 'vitest'
import { idParaANotabig } from '../http/id-da-requisicao'

// "Gerador" falso: sempre o mesmo UUID, para o teste saber o que esperar.
const UUID_FIXO = '00000000-0000-4000-8000-000000000000'
const gerar = () => UUID_FIXO

describe('idParaANotabig', () => {
  it('1. UUID com hífens → o mesmo, em minúsculas', () => {
    expect(idParaANotabig('ABCDEF01-2345-4678-89AB-CDEF01234567', gerar)).toBe('abcdef01-2345-4678-89ab-cdef01234567')
  })

  it('2. 32 hexadecimais (o $request_id do nginx) → os mesmos, com hífens 8-4-4-4-12', () => {
    expect(idParaANotabig('0123456789ABCDEF0123456789abcdef', gerar)).toBe('01234567-89ab-cdef-0123-456789abcdef')
  })

  it.each([undefined, '', 'abc', '0123456789abcdef0123456789abcde'])('3. %s → gera um UUID novo', valor => {
    expect(idParaANotabig(valor, gerar)).toBe(UUID_FIXO)
  })

  it('sem gerador falso, gera um UUID de verdade', () => {
    expect(idParaANotabig(undefined)).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/)
  })
})
