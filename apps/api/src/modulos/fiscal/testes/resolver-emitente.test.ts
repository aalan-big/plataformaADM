// Testes do caso de uso ResolverEmitente (fiscal FIS-09 §10, caso 11 e as travas do guard).
// Usa a porta de licenças em memória e um relógio parado: roda sem banco.
import { describe, it, expect } from 'vitest'
import { ResolverEmitente } from '../aplicacao/resolver-emitente'
import { LicencasDoFiscalEmMemoria, umaLicencaFiscal } from './em-memoria/licencas-do-fiscal-em-memoria'
import { RelogioParado } from './em-memoria/portas-em-memoria'

const relogio = new RelogioParado(new Date('2026-12-14T12:00:00Z'))
const montar = (licencas: LicencasDoFiscalEmMemoria) => new ResolverEmitente(licencas, relogio)

describe('ResolverEmitente', () => {
  it('devolve o CNPJ e o ambiente DA FICHA da licença', async () => {
    const resolvido = await montar(new LicencasDoFiscalEmMemoria([umaLicencaFiscal()])).executar({ licencaId: 'lic-1', hwid: 'HWID-1', exigirModulo: true })
    expect(resolvido).toMatchObject({ licencaId: 'lic-1', cnpj: '12345678000195', ambiente: 2 })
  })

  it('11. licença inexistente → 404 FISCAL_LICENCA_NAO_ENCONTRADA', async () => {
    await expect(montar(new LicencasDoFiscalEmMemoria()).executar({ licencaId: 'nao-existe', hwid: null, exigirModulo: true }))
      .rejects.toMatchObject({ codigo: 'FISCAL_LICENCA_NAO_ENCONTRADA', tipo: 'NAO_ENCONTRADO' })
  })

  it('máquina revogada → 401 antes de qualquer outra conferência (nem lê a licença)', async () => {
    const licencas = new LicencasDoFiscalEmMemoria([umaLicencaFiscal({ status: 'SUSPENSA' })], [{ licencaId: 'lic-1', hwid: 'VELHO' }])
    await expect(montar(licencas).executar({ licencaId: 'lic-1', hwid: 'VELHO', exigirModulo: true }))
      .rejects.toMatchObject({ codigo: 'LICENCA_HWID_REVOGADO', tipo: 'NAO_AUTENTICADO' })
    expect(licencas.consultas).toEqual([])
  })

  it('token sem hwid não é revogação: segue para as outras conferências', async () => {
    const licencas = new LicencasDoFiscalEmMemoria([umaLicencaFiscal()], [{ licencaId: 'lic-1', hwid: 'VELHO' }])
    await expect(montar(licencas).executar({ licencaId: 'lic-1', hwid: null, exigirModulo: true })).resolves.toMatchObject({ cnpj: '12345678000195' })
  })

  it('o hwid revogado de OUTRA licença não bloqueia esta', async () => {
    const licencas = new LicencasDoFiscalEmMemoria([umaLicencaFiscal()], [{ licencaId: 'outra', hwid: 'HWID-1' }])
    await expect(montar(licencas).executar({ licencaId: 'lic-1', hwid: 'HWID-1', exigirModulo: true })).resolves.toBeDefined()
  })

  it.each([
    ['suspensa', { status: 'SUSPENSA' as const }, 'LICENCA_SUSPENSA'],
    ['vencida (ainda ATIVA)', { venceEm: new Date('2026-12-01T00:00:00Z') }, 'LICENCA_VENCIDA'],
    ['sem o módulo NFE', { modulos: [] }, 'MODULO_FISCAL_NAO_CONTRATADO'],
    ['sem ficha fiscal', { empresa: null }, 'EMPRESA_FISCAL_NAO_CONFIGURADA'],
  ])('licença %s → %s', async (_nome, mudanca, codigo) => {
    await expect(montar(new LicencasDoFiscalEmMemoria([umaLicencaFiscal(mudanca)])).executar({ licencaId: 'lic-1', hwid: null, exigirModulo: true }))
      .rejects.toMatchObject({ codigo })
  })

  it('com exigirModulo falso (rota de config), licença sem módulo e sem ficha passa, com cnpj e ambiente nulos', async () => {
    const licencas = new LicencasDoFiscalEmMemoria([umaLicencaFiscal({ modulos: [], empresa: null })])
    await expect(montar(licencas).executar({ licencaId: 'lic-1', hwid: null, exigirModulo: false }))
      .resolves.toMatchObject({ licencaId: 'lic-1', cnpj: null, ambiente: null })
  })
})
