// Testes do texto do aviso de vencimento do token da NotaBig (fiscal FIS-01 §10.2 item 3 e §6.8).
import { describe, it, expect } from 'vitest'
import { avisoDoCertificado, avisoDoToken } from '../dominio/aviso-de-vencimento'

describe('avisoDoToken (limite de 30 dias)', () => {
  it('31 dias → null (nada a avisar)', () => {
    expect(avisoDoToken(31, 30)).toBeNull()
  })

  it.each([
    [30, 'O token da NotaBig vence em 30 dias. Providencie a troca.'], // o limite exato ainda avisa
    [2, 'O token da NotaBig vence em 2 dias. Providencie a troca.'],
    [1, 'O token da NotaBig vence em 1 dia. Providencie a troca.'], //   singular
    [0, 'O token da NotaBig vence hoje. Providencie a troca.'],
    [-1, 'O token da NotaBig venceu. Gere um token novo.'],
  ])('%i dias → texto da tabela', (dias, texto) => {
    expect(avisoDoToken(dias, 30)).toBe(texto)
  })
})

// ── Certificado (fiscal FIS-02 §10.2 e §6.4) ──────────────────────────────────────
describe('avisoDoCertificado (limite de 30 dias)', () => {
  it('1. 31 → null', () => {
    expect(avisoDoCertificado(31, 30)).toBeNull()
  })

  it.each([
    [30, 'O certificado vence em 30 dias. Providencie a renovação.'],
    [29, 'O certificado vence em 29 dias. Providencie a renovação.'],
    [2, 'O certificado vence em 2 dias. Providencie a renovação.'],
    [1, 'O certificado vence em 1 dia. Providencie a renovação.'],
    [0, 'O certificado vence hoje. Providencie a renovação.'],
    [-1, 'O certificado venceu há 1 dia. Envie um certificado novo.'],
    [-15, 'O certificado venceu há 15 dias. Envie um certificado novo.'],
  ])('1. %i dias → texto da tabela', (dias, texto) => {
    expect(avisoDoCertificado(dias, 30)).toBe(texto)
  })

  it('2. limite 0: só 0 e negativos ganham aviso', () => {
    expect(avisoDoCertificado(1, 0)).toBeNull()
    expect(avisoDoCertificado(0, 0)).toBe('O certificado vence hoje. Providencie a renovação.')
    expect(avisoDoCertificado(-2, 0)).toBe('O certificado venceu há 2 dias. Envie um certificado novo.')
  })
})
