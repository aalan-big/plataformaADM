// Testes da leitura da configuração (PLAT-01 §10.1).
// Cada teste monta um "ambiente" falso (um objeto como o process.env) e confere o resultado.
import { describe, it, expect } from 'vitest'
import { generateKeyPairSync } from 'node:crypto'
import { lerConfiguracao } from '../configuracao'

// Gera um par de chaves RSA só para o teste e guarda a pública em base64,
// do mesmo jeito que a variável LICENCA_PUBLIC_KEY vem na VPS.
const { publicKey } = generateKeyPairSync('rsa', {
  modulusLength: 2048,
  publicKeyEncoding: { type: 'spki', format: 'pem' },
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
})
const chavePublicaBase64 = Buffer.from(publicKey).toString('base64')

// Um ambiente completo e válido. Cada teste copia e muda só o que interessa.
function ambienteValido(): NodeJS.ProcessEnv {
  return {
    DATABASE_URL: 'postgresql://teste@localhost:5432/teste',
    JWT_SECRET: 'segredo-de-teste-com-mais-de-16',
    LICENCA_PUBLIC_KEY: chavePublicaBase64,
  }
}

describe('lerConfiguracao', () => {
  it('1. ambiente completo usa a porta 3002 e deixa as tarefas do backup desligadas', () => {
    const config = lerConfiguracao(ambienteValido())
    expect(config.PORT).toBe(3002)
    expect(config.BACKUP_TAREFAS_ATIVAS).toBe(false)
  })

  it('2. sem DATABASE_URL a mensagem cita a variável', () => {
    const ambiente = ambienteValido()
    delete ambiente.DATABASE_URL
    expect(() => lerConfiguracao(ambiente)).toThrow(/DATABASE_URL/)
  })

  it('3. sem JWT_SECRET e sem LICENCA_PUBLIC_KEY a mensagem cita as duas', () => {
    const ambiente = ambienteValido()
    delete ambiente.JWT_SECRET
    delete ambiente.LICENCA_PUBLIC_KEY
    expect(() => lerConfiguracao(ambiente)).toThrow(/JWT_SECRET[\s\S]*LICENCA_PUBLIC_KEY/)
  })

  it('4. a mensagem de erro nunca mostra o valor de uma variável', () => {
    const ambiente = { ...ambienteValido(), JWT_SECRET: 'valor-secreto' } // curto demais: dá erro
    let mensagem = ''
    try {
      lerConfiguracao(ambiente)
    } catch (erro) {
      mensagem = (erro as Error).message
    }
    expect(mensagem).toContain('JWT_SECRET')
    expect(mensagem).not.toContain('valor-secreto')
  })

  it('5. CORS_ORIGINS vira lista sem espaços; vazio vira lista vazia', () => {
    const comDuas = lerConfiguracao({ ...ambienteValido(), CORS_ORIGINS: 'https://a.example.com, https://b.example.com' })
    expect(comDuas.CORS_ORIGINS).toEqual(['https://a.example.com', 'https://b.example.com'])
    const vazia = lerConfiguracao({ ...ambienteValido(), CORS_ORIGINS: '' })
    expect(vazia.CORS_ORIGINS).toEqual([])
  })

  it('6. ERP_VERSAO_MINIMA precisa ter três partes', () => {
    expect(() => lerConfiguracao({ ...ambienteValido(), ERP_VERSAO_MINIMA: '2.14' })).toThrow(/ERP_VERSAO_MINIMA/)
    expect(lerConfiguracao({ ...ambienteValido(), ERP_VERSAO_MINIMA: '2.14.0' }).ERP_VERSAO_MINIMA).toBe('2.14.0')
  })

  it('7. BACKUP_LIMITE_DIARIO inválido derruba; ausente vale 4', () => {
    expect(() => lerConfiguracao({ ...ambienteValido(), BACKUP_LIMITE_DIARIO: 'abc' })).toThrow(/BACKUP_LIMITE_DIARIO/)
    expect(lerConfiguracao(ambienteValido()).BACKUP_LIMITE_DIARIO).toBe(4)
  })

  it('8. a chave pública em base64 vira texto PEM', () => {
    const config = lerConfiguracao(ambienteValido())
    expect(config.licencaChavePublicaPem.startsWith('-----BEGIN PUBLIC KEY-----')).toBe(true)
  })
})
