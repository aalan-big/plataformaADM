// Testes do decorator @LicencaDoErp() (fiscal FIS-09 §10, casos P1 a P3).
//
// Um "decorator de parâmetro" é uma função que o Nest chama a cada requisição para
// descobrir o valor de um parâmetro do método do controller. Para testá-lo sem subir
// o app inteiro, extraímos essa função dos "metadados" que o Nest guarda e a chamamos
// com uma requisição de mentira.
import { describe, it, expect } from 'vitest'
import type { ExecutionContext } from '@nestjs/common'
import { ROUTE_ARGS_METADATA } from '@nestjs/common/constants'
import { LicencaDoErp } from '../licenca-do-erp.decorator'

// Aplica o decorator a um método de mentira e devolve a função "fábrica" que o Nest guardou.
function fabricaDo(decorator: ParameterDecorator) {
  class ControllerDeMentira { metodo(_licenca: unknown) { return _licenca } }
  decorator(ControllerDeMentira.prototype, 'metodo', 0) // "0" = é o primeiro parâmetro do método
  const guardados = Reflect.getMetadata(ROUTE_ARGS_METADATA, ControllerDeMentira, 'metodo') as Record<string, { factory: (dados: unknown, contexto: ExecutionContext) => unknown }>
  return Object.values(guardados)[0]!.factory
}

// Um "contexto de execução" mínimo: só entrega a requisição que o decorator vai ler.
const contextoCom = (req: object) => ({ switchToHttp: () => ({ getRequest: () => req }) }) as unknown as ExecutionContext

describe('@LicencaDoErp()', () => {
  it('P1. com req.erp preenchido, devolve { licencaId, hwid }', () => {
    const fabrica = fabricaDo(LicencaDoErp())
    const licenca = fabrica(undefined, contextoCom({ erp: { licencaId: 'lic-1', hwid: 'HWID-1' } }))
    expect(licenca).toEqual({ licencaId: 'lic-1', hwid: 'HWID-1' })
  })

  it('P2. token sem hwid devolve hwid null (e não texto vazio)', () => {
    const fabrica = fabricaDo(LicencaDoErp())
    const licenca = fabrica(undefined, contextoCom({ erp: { licencaId: 'lic-1', hwid: null } }))
    expect(licenca).toEqual({ licencaId: 'lic-1', hwid: null })
  })

  it('P3. sem req.erp (rota sem @RotaDoErp) lança um erro de programação', () => {
    const fabrica = fabricaDo(LicencaDoErp())
    expect(() => fabrica(undefined, contextoCom({}))).toThrow('@LicencaDoErp() usado numa rota sem @RotaDoErp().')
  })
})
