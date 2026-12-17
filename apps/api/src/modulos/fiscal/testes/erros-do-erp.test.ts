// Testes dos erros novos da interface do ERP (fiscal FIS-09 §4.3).
import { describe, it, expect } from 'vitest'
import { ambienteDiferenteDaFicha, cnpjDiferenteDaLicenca, licencaFiscalNaoEncontrada, maquinaRevogadaNoToken } from '../dominio/erros'

describe('erros da interface do ERP', () => {
  it('máquina revogada: 401, mesmo código e texto do backup', () => {
    expect(maquinaRevogadaNoToken()).toMatchObject({
      codigo: 'LICENCA_HWID_REVOGADO', tipo: 'NAO_AUTENTICADO', mensagem: 'Esta máquina não é mais o servidor desta licença.', detalhes: null,
    })
  })

  it('licença inexistente: 404 FISCAL_LICENCA_NAO_ENCONTRADA', () => {
    expect(licencaFiscalNaoEncontrada()).toMatchObject({ codigo: 'FISCAL_LICENCA_NAO_ENCONTRADA', tipo: 'NAO_ENCONTRADO' })
  })

  it('CNPJ diferente: 403 e a mensagem não leva nenhum número de CNPJ', () => {
    const erro = cnpjDiferenteDaLicenca()
    expect([erro.codigo, erro.tipo]).toEqual(['CNPJ_DIFERENTE_DA_LICENCA', 'PROIBIDO'])
    expect(erro.mensagem).not.toMatch(/\d{4}/) // nenhum pedaço de CNPJ vaza na mensagem
  })

  it('ambiente diferente: 409', () => {
    expect(ambienteDiferenteDaFicha()).toMatchObject({ codigo: 'AMBIENTE_DIFERENTE_DA_FICHA', tipo: 'CONFLITO' })
  })
})
