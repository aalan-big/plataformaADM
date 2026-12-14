// Testes da decisão do envio (SPEC-02 §10.3): um caso por linha da tabela §6.5,
// mais os casos de ordem e de limite.
import { describe, it, expect } from 'vitest'
import { decidirEnvio, type EstadoDoEnvio } from '../dominio/decidir-envio'
import { inicioDoDiaEmSaoPaulo } from '../dominio/ciclo'
import { umRegistro } from './em-memoria/fabricas'
import { BackupRepositorioEmMemoria } from './em-memoria/backup-repositorio-em-memoria'

const CODIGO_NOVO = 'b'.repeat(64)

// Um estado "tudo liberado": fragmento num ciclo que já tem full, nada pendente.
// Cada teste muda só o campo que o caso exercita.
function estado(mudancas: Partial<EstadoDoEnvio> = {}): EstadoDoEnvio {
  return {
    tipo: 'FRAGMENTO',
    cicloEnviado: '2026-11-30',
    cicloCorrente: '2026-11-30',
    tamanhoBytes: 5_000,
    codigoConteudo: CODIGO_NOVO,
    origem: 'AUTOMATICO',
    isTrial: false,
    pendente: null,
    ultimoConfirmado: umRegistro(),
    fullDoCicloConfirmado: true,
    ultimoFull: umRegistro(),
    enviadosHoje: 0,
    limiteDiario: 4,
    proximaSequencia: 3,
    ...mudancas,
  }
}

// Atalho: "a decisão lança o erro com este código".
const lanca = (e: EstadoDoEnvio, codigo: string) => expect(() => decidirEnvio(e)).toThrow(expect.objectContaining({ codigo }))

describe('decidirEnvio — uma linha da tabela §6.5 por caso', () => {
  it('1. trial mandando fragmento → BACKUP_TRIAL_LIMITE', () => {
    lanca(estado({ isTrial: true }), 'BACKUP_TRIAL_LIMITE')
  })

  it('2. ciclo enviado diferente do corrente → BACKUP_CICLO_DIVERGENTE com os dois ciclos na mensagem', () => {
    expect(() => decidirEnvio(estado({ cicloEnviado: '2026-11-23' }))).toThrow(
      'O ciclo corrente é 2026-11-30, não 2026-11-23. Releia o /status antes de enviar.',
    )
  })

  it('3. outro envio EMITIDO dentro do lock → AGUARDANDO_OUTRO_TERMINAL', () => {
    const pendente = umRegistro({ status: 'EMITIDO', hwid: 'CAIXA-2', emitidoEm: new Date('2026-12-01T11:50:00Z') })
    expect(decidirEnvio(estado({ pendente }))).toEqual({
      acao: 'AGUARDANDO_OUTRO_TERMINAL',
      desde: '2026-12-01T11:50:00.000Z',
      hwid: 'CAIXA-2',
      motivo: 'Outro terminal já está enviando o backup de hoje.',
    })
  })

  it('4. mesmo codigoConteudo do último confirmado → PULAR', () => {
    const ultimo = umRegistro({ codigoConteudo: CODIGO_NOVO, chave: 'clientes/x/ciclos/a/full.zip' })
    expect(decidirEnvio(estado({ ultimoConfirmado: ultimo }))).toEqual({
      acao: 'PULAR',
      motivo: 'Nada mudou desde o último envio confirmado.',
      chave: 'clientes/x/ciclos/a/full.zip',
      ultimoEm: ultimo.confirmadoEm,
    })
  })

  it('5. fragmento sem full confirmado no ciclo → BACKUP_FULL_OBRIGATORIO', () => {
    lanca(estado({ fullDoCicloConfirmado: false }), 'BACKUP_FULL_OBRIGATORIO')
  })

  it('6. full com full já confirmado no ciclo → BACKUP_FULL_JA_EXISTE', () => {
    lanca(estado({ tipo: 'FULL' }), 'BACKUP_FULL_JA_EXISTE')
  })

  it('7. full automático com menos da metade do último full → BACKUP_TAMANHO_SUSPEITO', () => {
    const e = estado({ tipo: 'FULL', fullDoCicloConfirmado: false, tamanhoBytes: 4_999, ultimoFull: umRegistro({ tamanhoRealBytes: 10_000 }) })
    expect(() => decidirEnvio(e)).toThrow(
      'Full de 4.9 KB é muito menor que o anterior (9.8 KB). Envio automático recusado para não autorizar a limpeza do ciclo antigo. Se a redução é esperada, refaça pelo botão manual.',
    )
    // O mesmo envio pelo botão MANUAL passa: tem uma pessoa decidindo.
    expect(decidirEnvio({ ...e, origem: 'MANUAL' })).toEqual({ acao: 'ENVIAR', sequencia: 0 })
  })

  it('8. limite diário atingido → BACKUP_LIMITE_DIARIO com o limite na mensagem', () => {
    expect(() => decidirEnvio(estado({ enviadosHoje: 4 }))).toThrow('Limite de 4 envios por dia já atingido nesta licença. Tente amanhã.')
  })

  it('9. tudo certo → ENVIAR: full na sequência 0, fragmento na próxima livre', () => {
    expect(decidirEnvio(estado())).toEqual({ acao: 'ENVIAR', sequencia: 3 })
    expect(decidirEnvio(estado({ tipo: 'FULL', fullDoCicloConfirmado: false }))).toEqual({ acao: 'ENVIAR', sequencia: 0 })
  })
})

describe('decidirEnvio — ordem e limites', () => {
  it('10. lock E ciclo divergente → vence o ciclo', () => {
    lanca(estado({ cicloEnviado: '2026-11-23', pendente: umRegistro({ status: 'EMITIDO' }) }), 'BACKUP_CICLO_DIVERGENTE')
  })

  it('11. lock E código igual → vence o lock', () => {
    const e = estado({ pendente: umRegistro({ status: 'EMITIDO' }), ultimoConfirmado: umRegistro({ codigoConteudo: CODIGO_NOVO }) })
    expect(decidirEnvio(e)).toMatchObject({ acao: 'AGUARDANDO_OUTRO_TERMINAL' })
  })

  it('12. full com exatamente 50% do anterior → aceito', () => {
    const e = estado({ tipo: 'FULL', fullDoCicloConfirmado: false, tamanhoBytes: 5_000, ultimoFull: umRegistro({ tamanhoRealBytes: 10_000 }) })
    expect(decidirEnvio(e)).toEqual({ acao: 'ENVIAR', sequencia: 0 })
  })

  it('13. envio que falhou não conta no limite (a contagem do repositório ignora FALHOU)', async () => {
    const agora = new Date('2026-12-01T15:00:00Z')
    const repo = new BackupRepositorioEmMemoria([
      umRegistro({ status: 'FALHOU', emitidoEm: agora }),
      umRegistro({ status: 'CONFIRMADO', emitidoEm: agora }),
    ])
    const enviadosHoje = await repo.contarEnviosDesde('lic-1', inicioDoDiaEmSaoPaulo(agora))
    expect(enviadosHoje).toBe(1)
    expect(decidirEnvio(estado({ enviadosHoje, limiteDiario: 2 }))).toMatchObject({ acao: 'ENVIAR' })
  })

  it('14. próxima sequência ignora linhas FALHOU', async () => {
    const repo = new BackupRepositorioEmMemoria([
      umRegistro({ sequencia: 0 }),
      umRegistro({ tipo: 'FRAGMENTO', sequencia: 1 }),
      umRegistro({ tipo: 'FRAGMENTO', sequencia: 2, status: 'FALHOU' }),
    ])
    expect(await repo.proximaSequencia('lic-1', '2026-11-30')).toBe(2)
  })
})
