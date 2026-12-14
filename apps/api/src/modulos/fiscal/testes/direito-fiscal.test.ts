// Testes da regra "esta licença pode usar o fiscal?" (fiscal FIS-09 §10, casos 6 a 10).
// É uma função PURA: sem banco, sem Nest. Quem pergunta passa a licença e a data de agora.
import { describe, it, expect } from 'vitest'
import { exigirDireitoFiscal, type LicencaFiscal } from '../dominio/direito-fiscal'

const AGORA = new Date('2026-12-14T12:00:00.000Z')

// Uma licença boa (ativa, no prazo, com NFE e ficha). Cada teste estraga só o que quer provar.
const umaLicenca = (mudancas: Partial<LicencaFiscal> = {}): LicencaFiscal => ({
  id: 'lic-1', status: 'ATIVA', venceEm: new Date('2027-01-01T00:00:00.000Z'), modulos: ['NFE'],
  empresa: { cnpj: '12345678000195', ambiente: 2, certificadoStatus: 'ATIVO', certificadoVenceEm: new Date('2027-03-01T00:00:00.000Z') },
  ...mudancas,
})
const exigir = (licenca: LicencaFiscal, exigirModulo = true) => () => exigirDireitoFiscal(licenca, AGORA, { exigirModulo })

describe('exigirDireitoFiscal', () => {
  it('6. ativa, no prazo, com NFE e ficha: passa', () => {
    expect(exigir(umaLicenca())).not.toThrow()
  })

  it('6b. sem data de vencimento (nula) também passa', () => {
    expect(exigir(umaLicenca({ venceEm: null }))).not.toThrow()
  })

  it.each(['AGUARDANDO', 'SUSPENSA', 'REVOGADA', 'BLOQUEADA', 'VENCIDA'] as const)('7. status %s → código LICENCA_<status> (403)', status => {
    expect(exigir(umaLicenca({ status }))).toThrowError(expect.objectContaining({ codigo: `LICENCA_${status}`, tipo: 'PROIBIDO' }))
  })

  it('8. ATIVA com vencimento no passado → LICENCA_VENCIDA', () => {
    expect(exigir(umaLicenca({ venceEm: new Date('2026-12-14T11:59:59.999Z') })))
      .toThrowError(expect.objectContaining({ codigo: 'LICENCA_VENCIDA', tipo: 'PROIBIDO' }))
  })

  it('8b. vencendo exatamente agora ainda não é vencida (limite)', () => {
    expect(exigir(umaLicenca({ venceEm: AGORA }))).not.toThrow()
  })

  it('9. sem o módulo NFE → MODULO_FISCAL_NAO_CONTRATADO (403); com exigirModulo falso passa', () => {
    const semModulo = umaLicenca({ modulos: ['BACKUP'] })
    expect(exigir(semModulo)).toThrowError(expect.objectContaining({
      codigo: 'MODULO_FISCAL_NAO_CONTRATADO', tipo: 'PROIBIDO',
      mensagem: 'Sua licença não inclui o módulo NFE. Fale com o suporte para contratá-lo.',
    }))
    expect(exigir(semModulo, false)).not.toThrow()
  })

  it('10. sem ficha fiscal → EMPRESA_FISCAL_NAO_CONFIGURADA (409)', () => {
    expect(exigir(umaLicenca({ empresa: null }))).toThrowError(expect.objectContaining({ codigo: 'EMPRESA_FISCAL_NAO_CONFIGURADA', tipo: 'CONFLITO' }))
  })

  it('o status vem antes do módulo: licença suspensa e sem NFE responde LICENCA_SUSPENSA', () => {
    expect(exigir(umaLicenca({ status: 'SUSPENSA', modulos: [] }))).toThrowError(expect.objectContaining({ codigo: 'LICENCA_SUSPENSA' }))
  })
})
