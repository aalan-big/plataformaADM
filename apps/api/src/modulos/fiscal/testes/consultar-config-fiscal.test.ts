// Testes do caso de uso ConsultarConfigFiscal (fiscal FIS-09 §10, casos 12 e 13).
// Não há NotaBig aqui: o caso de uso nem recebe um cliente dela. Isso É a prova do caso 13.
import { describe, it, expect } from 'vitest'
import { ConsultarConfigFiscal } from '../aplicacao/consultar-config-fiscal'
import { umaLicencaFiscal } from './em-memoria/licencas-do-fiscal-em-memoria'
import { opcoesDeTeste, RelogioParado } from './em-memoria/portas-em-memoria'

const relogio = new RelogioParado(new Date('2026-12-14T12:00:00Z'))
const consultar = (licenca = umaLicencaFiscal(), ambientesLiberados: (1 | 2)[] = [2]) =>
  new ConsultarConfigFiscal(relogio, opcoesDeTeste({ ambientesLiberados })).executar({ licenca })

describe('ConsultarConfigFiscal', () => {
  it('12. licença pronta: CNPJ formatado, ambiente, certificado da ficha e pronto = true', () => {
    expect(consultar()).toEqual({
      cnpj: '12.345.678/0001-95', ambiente: 2, ambienteLiberado: true, moduloNfe: true,
      certificado: { situacao: 'ATIVO', venceEm: '2027-03-01T00:00:00.000Z' },
      pronto: true, pendencias: [],
    })
  })

  it('12. sem o módulo NFE: pendência MODULO_NFE_AUSENTE e pronto = false', () => {
    expect(consultar(umaLicencaFiscal({ modulos: [] }))).toMatchObject({ moduloNfe: false, pronto: false, pendencias: ['MODULO_NFE_AUSENTE'] })
  })

  it('12. sem ficha: cnpj, ambiente e certificado nulos, ambienteLiberado falso, EMPRESA_NAO_CONFIGURADA', () => {
    expect(consultar(umaLicencaFiscal({ empresa: null }))).toEqual({
      cnpj: null, ambiente: null, ambienteLiberado: false, moduloNfe: true, certificado: null,
      pronto: false, pendencias: ['EMPRESA_NAO_CONFIGURADA'],
    })
  })

  it('12. certificado vencido (pela data ou pela situação): CERTIFICADO_VENCIDO', () => {
    const venceu = (certificadoStatus: string, certificadoVenceEm: Date | null) =>
      consultar(umaLicencaFiscal({ empresa: { cnpj: '12345678000195', ambiente: 2, certificadoStatus, certificadoVenceEm } })).pendencias
    expect(venceu('ATIVO', new Date('2026-12-14T11:59:59Z'))).toEqual(['CERTIFICADO_VENCIDO']) // a data já passou
    expect(venceu('VENCIDO', null)).toEqual(['CERTIFICADO_VENCIDO']) //                          a ficha diz VENCIDO
    expect(venceu('ATIVO', null)).toEqual([]) //                                                  sem data e ATIVO: sem pendência
  })

  it('12. ficha em produção com só homologação liberada: ambienteLiberado falso e AMBIENTE_NAO_LIBERADO', () => {
    const emProducao = umaLicencaFiscal({ empresa: { cnpj: '12345678000195', ambiente: 1, certificadoStatus: 'ATIVO', certificadoVenceEm: null } })
    expect(consultar(emProducao, [2])).toMatchObject({ ambiente: 1, ambienteLiberado: false, pendencias: ['AMBIENTE_NAO_LIBERADO'], pronto: false })
    expect(consultar(emProducao, [1, 2])).toMatchObject({ ambienteLiberado: true, pendencias: [] }) // liberando a produção, some
  })

  it('12. licença que não está ATIVA: LICENCA_NAO_ATIVA (a rota HTTP já recusa antes; aqui a regra é do caso de uso)', () => {
    expect(consultar(umaLicencaFiscal({ status: 'SUSPENSA' })).pendencias).toContain('LICENCA_NAO_ATIVA')
  })

  it('12. várias pendências saem juntas, em ordem fixa', () => {
    const tudoErrado = umaLicencaFiscal({ status: 'SUSPENSA', modulos: [], empresa: { cnpj: '12345678000195', ambiente: 1, certificadoStatus: 'VENCIDO', certificadoVenceEm: null } })
    expect(consultar(tudoErrado).pendencias).toEqual(['LICENCA_NAO_ATIVA', 'MODULO_NFE_AUSENTE', 'CERTIFICADO_VENCIDO', 'AMBIENTE_NAO_LIBERADO'])
  })

  it('nunca devolve segredo: só os campos combinados', () => {
    expect(Object.keys(consultar()).sort()).toEqual(['ambiente', 'ambienteLiberado', 'certificado', 'cnpj', 'moduloNfe', 'pendencias', 'pronto'])
  })
})
