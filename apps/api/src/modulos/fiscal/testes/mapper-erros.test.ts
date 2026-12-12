// Testes da parte comum do mapper de erros da NotaBig (fiscal FIS-01 §10.5 e §6.5).
import { describe, it, expect } from 'vitest'
import { erroDaNotabig } from '../infra/notabig/mapper-erros'

const ID = '11111111-2222-4333-8444-555555555555'

describe('erroDaNotabig (parte comum)', () => {
  it.each([
    [401, 'CREDENCIAL_RECUSADA'],
    [403, 'CREDENCIAL_RECUSADA'],
    [404, 'NAO_ENCONTRADO'],
    [409, 'EM_ANDAMENTO'],
    [422, 'RECUSADO_ANTES_DA_SEFAZ'],
    [429, 'LIMITE_EXCEDIDO'],
    [400, 'INCERTO'],
    [413, 'INCERTO'],
  ])('1. status %i → desfecho %s, com a mensagem da NotaBig e o status guardado', (status, desfecho) => {
    const erro = erroDaNotabig({ status, corpo: { message: 'texto da NotaBig' }, segundosParaEsperar: null }, ID)
    expect(erro.desfecho).toBe(desfecho)
    expect(erro.message).toBe('texto da NotaBig')
    expect(erro.statusHttp).toBe(status)
    expect(erro.idDaRequisicao).toBe(ID)
  })

  it('429 leva os segundos de espera do Retry-After', () => {
    expect(erroDaNotabig({ status: 429, corpo: {}, segundosParaEsperar: 17 }, ID).segundosParaEsperar).toBe(17)
  })

  it.each([[{}], ['texto solto'], [null], [{ message: 42 }]])('2. corpo %j → "sem mensagem" e nenhum campo recusado', corpo => {
    const erro = erroDaNotabig({ status: 404, corpo, segundosParaEsperar: null }, ID)
    expect(erro.message).toBe('sem mensagem')
    expect(erro.camposRecusados).toEqual([])
  })

  it('3. errors da NotaBig → um campo recusado por mensagem, na ordem recebida', () => {
    const corpo = { message: 'dados inválidos', errors: { cnpj: ['a', 'b'], senha: ['c'] } }
    expect(erroDaNotabig({ status: 422, corpo, segundosParaEsperar: null }, ID).camposRecusados).toEqual([
      { campo: 'cnpj', mensagem: 'a' },
      { campo: 'cnpj', mensagem: 'b' },
      { campo: 'senha', mensagem: 'c' },
    ])
  })

  it('4. chave desconhecida no corpo (ex.: "pedido") não aparece em lugar nenhum do erro', () => {
    const corpo = { message: 'x', pedido: { certificado: 'BASE64-SECRETO' } }
    const erro = erroDaNotabig({ status: 422, corpo, segundosParaEsperar: null }, ID)
    expect(JSON.stringify({ ...erro, mensagem: erro.message })).not.toContain('BASE64-SECRETO')
    expect(erro.extras).toEqual({ camada: null }) // no 422, só a camada (FIS-03)
  })
})

// ── 422 da conferência (fiscal FIS-03 §6.4 e §4.3) ──────────────────────────────
describe('erroDaNotabig — 422 pela camada', () => {
  const ler = (corpo: unknown) => erroDaNotabig({ status: 422, corpo, segundosParaEsperar: null }, ID)

  it('camada conta: errors primeiro, depois as divergências pela regra da §4.3', () => {
    const erro = ler({
      message: 'conta não fecha', camada: 'conta', errors: { 'items.0.ncm': ['NCM inválido'] },
      divergencias: [
        { campo: 'items.0.valor_total', mensagem: 'Valor total do item diverge', esperado: '10.00', informado: '9.99' },
        { caminho: 'total.valor_nota', calculado: 10, informado: 9 }, // sem texto: mensagem padrão + valores
        'lixo', //                                                       nem objeto: campo "nota" e mensagem padrão
      ],
    })
    expect(erro.desfecho).toBe('RECUSADO_ANTES_DA_SEFAZ')
    expect(erro.extras).toEqual({ camada: 'conta' })
    expect(erro.camposRecusados).toEqual([
      { campo: 'items.0.ncm', mensagem: 'NCM inválido' },
      { campo: 'items.0.valor_total', mensagem: 'Valor total do item diverge (esperado: 10.00; informado: 9.99)' },
      { campo: 'total.valor_nota', mensagem: 'Divergência na conta da nota. (esperado: 10; informado: 9)' },
      { campo: 'nota', mensagem: 'Divergência na conta da nota.' },
    ])
  })

  it('camada regras: problemas (com path/descricao/motivo) e a mensagem padrão das regras', () => {
    const erro = ler({ message: 'x', camada: 'regras', problemas: [{ path: 'emitente.ie', descricao: 'IE inválida' }, { motivo: 'sem campo' }, {}] })
    expect(erro.extras).toEqual({ camada: 'regras' })
    expect(erro.camposRecusados).toEqual([
      { campo: 'emitente.ie', mensagem: 'IE inválida' },
      { campo: 'nota', mensagem: 'sem campo' },
      { campo: 'nota', mensagem: 'Problema nas regras da Sefaz.' },
    ])
  })

  it('sem camada: só os errors, camada null', () => {
    const semCamada = ler({ message: 'dados inválidos', errors: { cnpj: ['a'] } })
    expect([semCamada.desfecho, semCamada.extras, semCamada.camposRecusados]).toEqual(['RECUSADO_ANTES_DA_SEFAZ', { camada: null }, [{ campo: 'cnpj', mensagem: 'a' }]])
  })
})

// ── 422 da emissão (fiscal FIS-04 §6.7 e §10.5) ──────────────────────────────────
describe('erroDaNotabig — 422 da emissão', () => {
  const ler = (corpo: unknown) => erroDaNotabig({ status: 422, corpo, segundosParaEsperar: null }, ID)
  const notaRejeitada = { ref: 'teste-0001', situacao: 'rejeitada', codigo_sefaz: '539', motivo: 'Duplicidade de NF-e', serie: 1, numero: 1, modelo: 55 }

  it('4. camada sefaz rejeitada e denegada → RECUSADO_PELA_SEFAZ com a nota traduzida (no campo "nota" ou no próprio corpo)', () => {
    const noCampo = ler({ message: 'Rejeitada', camada: 'sefaz', nota: notaRejeitada })
    expect(noCampo.desfecho).toBe('RECUSADO_PELA_SEFAZ')
    expect(noCampo.extras).toEqual({
      camada: 'sefaz',
      nota: { ref: 'teste-0001', situacao: 'REJEITADA', codigoSefaz: '539', motivo: 'Duplicidade de NF-e', chave: null, serie: 1, numero: 1, protocolo: null, modelo: 55, jaExistia: null },
    })
    const noCorpo = ler({ message: 'Denegada', camada: 'sefaz', ...notaRejeitada, situacao: 'denegada', codigo_sefaz: '302' })
    expect((noCorpo.extras.nota as { situacao: string }).situacao).toBe('DENEGADA')
  })

  it('camada sefaz sem nota legível → INCERTO (resposta inesperada)', () => {
    expect(ler({ message: 'rejeitada', camada: 'sefaz' }).desfecho).toBe('INCERTO')
  })

  it.each([
    ['O número 15 da série 1 já foi usado.', 'NUMERO_JA_USADO'],
    ['NUMERO JA USADO NESTA SERIE', 'NUMERO_JA_USADO'],
    ['CNPJ sem certificado ativo no cofre.', 'EMITENTE_SEM_CERTIFICADO'],
    ['Ambiente de PRODUÇÃO não liberado.', 'AMBIENTE_NAO_LIBERADO'],
    ['producao ainda nao liberada', 'AMBIENTE_NAO_LIBERADO'],
  ])('5. "%s" → motivoLocal %s (sem acento e sem maiúsculas)', (message, motivoLocal) => {
    const erro = ler({ message })
    expect([erro.desfecho, erro.extras]).toEqual(['RECUSADO_ANTES_DA_SEFAZ', { camada: null, motivoLocal }])
  })

  it('5. texto desconhecido → sem motivoLocal (vira a recusa da conferência)', () => {
    expect(ler({ message: 'Algo novo que a NotaBig inventou' }).extras).toEqual({ camada: null })
  })
})
