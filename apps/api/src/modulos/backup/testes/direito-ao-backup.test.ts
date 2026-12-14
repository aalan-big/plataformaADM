// Testes de "esta licença pode fazer backup?" (SPEC-02 §10.2).
import { describe, it, expect } from 'vitest'
import { motivoDeBloqueio } from '../dominio/direito-ao-backup'

// Uma data fixa para todos os testes: nada de relógio real.
const agora = new Date('2026-12-01T12:00:00Z')
const ontem = new Date('2026-11-30T12:00:00Z')

// Monta a licença com os três campos que a regra olha; o resto vem do padrão.
const licenca = (dados: Partial<{ status: string; isTrial: boolean; dataVencimento: Date | null }> = {}) => ({
  status: 'ATIVA', isTrial: false, dataVencimento: null, ...dados,
})
const envio = { operacao: 'envio' as const, trialJaTemFull: false }

describe('motivoDeBloqueio', () => {
  it('1. ativa, sem vencimento → null (pode)', () => {
    expect(motivoDeBloqueio(licenca(), envio, agora)).toBeNull()
  })

  // it.each roda o mesmo teste uma vez para cada status da lista.
  it.each(['SUSPENSA', 'REVOGADA', 'BLOQUEADA', 'VENCIDA', 'AGUARDANDO'])('2. %s → LICENCA_<STATUS> com a mensagem em minúsculas', status => {
    expect(motivoDeBloqueio(licenca({ status }), envio, agora)).toEqual({
      codigo: `LICENCA_${status}`,
      mensagem: `Licença ${status.toLowerCase()} — backup em nuvem indisponível.`,
    })
  })

  it('3. ativa com vencimento ontem → LICENCA_VENCIDA', () => {
    expect(motivoDeBloqueio(licenca({ dataVencimento: ontem }), envio, agora)).toEqual({
      codigo: 'LICENCA_VENCIDA',
      mensagem: 'Licença vencida — backup em nuvem indisponível até a renovação.',
    })
  })

  it('4. trial: sem full envia; com full não envia; com full ainda baixa', () => {
    const trial = licenca({ isTrial: true })
    expect(motivoDeBloqueio(trial, { operacao: 'envio', trialJaTemFull: false }, agora)).toBeNull()
    expect(motivoDeBloqueio(trial, { operacao: 'envio', trialJaTemFull: true }, agora)).toEqual({
      codigo: 'TRIAL_BACKUP_USADO',
      mensagem: 'O período de teste permite um backup completo. Assine para ter backups contínuos.',
    })
    expect(motivoDeBloqueio(trial, { operacao: 'download', trialJaTemFull: true }, agora)).toBeNull()
  })
})
