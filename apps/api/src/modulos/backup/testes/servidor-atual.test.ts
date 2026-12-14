// Testes de "esta máquina é o servidor atual da licença?" (SPEC-02 §10.4 e §6.5).
import { describe, it, expect } from 'vitest'
import { conferirMaquina } from '../dominio/servidor-atual'

describe('conferirMaquina', () => {
  it('1. token sem hwid → BACKUP_HWID_AUSENTE', () => {
    expect(() => conferirMaquina({ hwidDoToken: null, servidorRegistrado: 'A' })).toThrow(
      expect.objectContaining({ codigo: 'BACKUP_HWID_AUSENTE', tipo: 'PROIBIDO', message: 'O token não tem a identificação da máquina.' }),
    )
  })

  it('2. hwid do corpo diferente do token → BACKUP_HWID_DIVERGENTE', () => {
    expect(() => conferirMaquina({ hwidDoToken: 'A', hwidDoCorpo: 'B', servidorRegistrado: 'A' })).toThrow(
      expect.objectContaining({ codigo: 'BACKUP_HWID_DIVERGENTE', message: 'HWID informado não corresponde ao da sessão autenticada.' }),
    )
  })

  it('3. servidor vazio (null) → ASSUMIR; texto vazio também conta como vazio', () => {
    expect(conferirMaquina({ hwidDoToken: 'A', servidorRegistrado: null })).toBe('ASSUMIR')
    expect(conferirMaquina({ hwidDoToken: 'A', servidorRegistrado: '' })).toBe('ASSUMIR')
  })

  it('4. outro servidor registrado → BACKUP_MAQUINA_REVOGADA', () => {
    expect(() => conferirMaquina({ hwidDoToken: 'A', servidorRegistrado: 'B' })).toThrow(
      expect.objectContaining({
        codigo: 'BACKUP_MAQUINA_REVOGADA',
        message: 'Esta máquina não é mais o servidor desta licença. O backup só é aceito do servidor atual.',
      }),
    )
  })

  it('5. é o servidor (com ou sem hwid igual no corpo) → OK', () => {
    expect(conferirMaquina({ hwidDoToken: 'A', servidorRegistrado: 'A' })).toBe('OK')
    expect(conferirMaquina({ hwidDoToken: 'A', hwidDoCorpo: 'A', servidorRegistrado: 'A' })).toBe('OK')
  })
})
