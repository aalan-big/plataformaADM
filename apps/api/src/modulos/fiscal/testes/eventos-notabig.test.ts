// Testes de CONTRATO dos eventos com a NotaBig falsa (fiscal FIS-05 §10.4): o adaptador
// EmissorNotabig (cancelar e corrigir), o cliente HTTP e os mappers. Corpos do OpenAPI de
// referência com dados fictícios (apoio/exemplos-notabig.ts).
import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest'
import { ErroDoProvedor } from '../dominio/erros'
import { ClienteHttpNotabig } from '../infra/notabig/cliente-http'
import { EmissorNotabig } from '../infra/notabig/emissor-notabig'
import { erroDaNotabig } from '../infra/notabig/mapper-erros'
import { lerNotaCancelada, lerNotaCorrigida } from '../infra/notabig/mapper-resposta'
import { CNPJ_FICTICIO, notaCancelada, notaCorrigida, recusaDaSefaz } from './apoio/exemplos-notabig'
import { logCapturado } from './apoio/log-capturado'
import { subirNotabigFalsa, type NotabigFalsa } from './apoio/notabig-falsa'

const TOKEN = '1|nbk_token-de-mentira-para-teste'
const CHAVE = 'chave-de-teste-de-mentira'
const ID = '11111111-2222-4333-8444-555555555555'
const contexto = { idDaRequisicao: ID, requisicaoId: 'req-1', quem: 'adm-1' }
const JUSTIFICATIVA = 'Venda cancelada pelo cliente antes da entrega'
const CORRECAO = 'Onde se lê Rua A, leia-se Rua B, número 100.'

let falsa: NotabigFalsa
beforeAll(async () => { falsa = await subirNotabigFalsa() })
afterAll(async () => { await falsa.fechar() })
beforeEach(() => {
  falsa.pedidos.length = 0
  falsa.responder = () => ({ status: 200, corpo: notaCancelada() })
})

function montar(tempoMaximoMs = 2000) {
  const log = logCapturado()
  const cliente = new ClienteHttpNotabig({ NOTABIG_URL_BASE: falsa.url, NOTABIG_TOKEN: TOKEN, NOTABIG_CHAVE_TESTE: CHAVE, NOTABIG_TIMEOUT_MS: tempoMaximoMs }, log.logger)
  return { emissor: new EmissorNotabig(cliente), log }
}
const cancelar = (emissor: EmissorNotabig, ref = 'andre-0001') => emissor.cancelar({ ...contexto, cnpj: CNPJ_FICTICIO, ref, justificativa: JUSTIFICATIVA })
const corrigir = (emissor: EmissorNotabig) => emissor.corrigir({ ...contexto, cnpj: CNPJ_FICTICIO, ref: 'andre-0001', correcao: CORRECAO })

async function erroDe(promessa: Promise<unknown>): Promise<ErroDoProvedor> {
  const erro = await promessa.then(() => null, (e: unknown) => e)
  expect(erro).toBeInstanceOf(ErroDoProvedor)
  return erro as ErroDoProvedor
}

describe('EmissorNotabig.cancelar e .corrigir (contrato)', () => {
  it('1. cancelar: POST /nfe/{ref}/cancelamento com { justificativa, cnpj }, cabeçalhos certos; ref com "/" vai codificada', async () => {
    const { emissor } = montar()
    const resultado = await cancelar(emissor, 'andre/0001')
    const [pedido] = falsa.pedidos
    expect([pedido?.metodo, pedido?.caminho]).toEqual(['POST', '/api/v1/nfe/andre%2F0001/cancelamento'])
    expect(JSON.parse(pedido?.corpo ?? '')).toEqual({ justificativa: JUSTIFICATIVA, cnpj: CNPJ_FICTICIO })
    expect(pedido?.cabecalhos).toMatchObject({
      authorization: `Bearer ${TOKEN}`, 'x-request-id': ID, 'x-chave-teste': CHAVE, 'content-type': 'application/json', accept: 'application/json',
    })
    expect(resultado.nota).toMatchObject({ situacao: 'CANCELADA', protocolo: '323260000000001', codigoSefaz: '100' })
    expect(resultado.cancelamento).toEqual({ sequencia: null, codigoSefaz: '135', motivo: 'Evento registrado e vinculado a NF-e', protocolo: '323260000000002' })
  })

  it('2. corrigir: POST /nfe/{ref}/carta-correcao com { correcao, cnpj }', async () => {
    falsa.responder = () => ({ status: 200, corpo: notaCorrigida({ sequencia: 3 }) })
    const { emissor } = montar()
    const resultado = await corrigir(emissor)
    const [pedido] = falsa.pedidos
    expect([pedido?.metodo, pedido?.caminho]).toEqual(['POST', '/api/v1/nfe/andre-0001/carta-correcao'])
    expect(JSON.parse(pedido?.corpo ?? '')).toEqual({ correcao: CORRECAO, cnpj: CNPJ_FICTICIO })
    expect(resultado.carta).toEqual({ sequencia: 3, codigoSefaz: '135', motivo: 'Evento registrado e vinculado a NF-e', protocolo: '323260000000003' })
  })

  it('5. 501 no cancelamento (statusDevolvidos) → RECUSADO_PELA_SEFAZ com prazoEncerrado; o mesmo 501 na carta → INCERTO', async () => {
    falsa.responder = () => ({ status: 501, corpo: { message: 'Fora do prazo de cancelamento' } })
    const { emissor } = montar()
    const noCancelamento = await erroDe(cancelar(emissor))
    expect([noCancelamento.desfecho, noCancelamento.statusHttp, noCancelamento.extras]).toEqual(
      ['RECUSADO_PELA_SEFAZ', 501, { camada: 'sefaz', codigoSefaz: '501', motivo: null, prazoEncerrado: true }])
    const naCarta = await erroDe(corrigir(emissor))
    expect([naCarta.desfecho, naCarta.statusHttp]).toEqual(['INCERTO', 501])
  })

  it('6. 503 no cancelamento ("Sefaz não respondeu") → INCERTO (não está em statusDevolvidos)', async () => {
    falsa.responder = () => ({ status: 503, corpo: { message: 'Sefaz não respondeu' } })
    const erro = await erroDe(cancelar(montar().emissor))
    expect([erro.desfecho, erro.statusHttp]).toEqual(['INCERTO', 503])
  })

  it('7. 422 sefaz sem nota legível no corpo, num evento → RECUSADO_PELA_SEFAZ com código e motivo (não INCERTO)', async () => {
    falsa.responder = () => ({ status: 422, corpo: { message: 'Rejeição', camada: 'sefaz', codigo_sefaz: '221', motivo: 'Rejeição de teste' } })
    const erro = await erroDe(cancelar(montar().emissor))
    expect([erro.desfecho, erro.extras]).toEqual(['RECUSADO_PELA_SEFAZ', { camada: 'sefaz', codigoSefaz: '221', motivo: 'Rejeição de teste' }])
    // Com o corpo inteiro de uma RecusaSefaz (a Nota + message + camada), o código e o motivo vêm dela.
    falsa.responder = () => ({ status: 422, corpo: recusaDaSefaz('501', 'Prazo de Cancelamento superior ao previsto') })
    expect((await erroDe(cancelar(montar().emissor))).extras).toMatchObject({ codigoSefaz: '501', motivo: 'Prazo de Cancelamento superior ao previsto' })
    // Com o objeto "cancelamento" no corpo, ele vence o código da nota (premissa DV-42).
    falsa.responder = () => ({ status: 422, corpo: recusaDaSefaz('100', 'Autorizado', { cancelamento: { codigo_sefaz: '573', motivo: 'Duplicidade de evento' } }) })
    expect((await erroDe(cancelar(montar().emissor))).extras).toMatchObject({ codigoSefaz: '573', motivo: 'Duplicidade de evento' })
    falsa.responder = () => ({ status: 422, corpo: recusaDaSefaz('100', 'Autorizado', { carta_correcao: { codigo_sefaz: '784', motivo: 'NFC-e' } }) })
    expect((await erroDe(corrigir(montar().emissor))).extras).toMatchObject({ codigoSefaz: '784', motivo: 'NFC-e' })
  })

  it('9. uma chamada por pedido, inclusive no tempo esgotado (sem retentativa)', async () => {
    falsa.responder = () => 'nao-responder'
    const erro = await erroDe(cancelar(montar(100).emissor))
    expect([erro.desfecho, erro.message]).toEqual(['INCERTO', 'tempo esgotado'])
    expect(falsa.pedidos).toHaveLength(1)
  })

  it('outro 2xx (ex.: 202) → INCERTO (só o 200 é sucesso)', async () => {
    falsa.responder = () => ({ status: 202, corpo: notaCancelada() })
    expect((await erroDe(cancelar(montar().emissor))).desfecho).toBe('INCERTO')
  })

  it('18. log: rota no padrão, CNPJ mascarado, situação e sequência; nunca a justificativa, a correção, o token ou a chave', async () => {
    const { emissor, log } = montar()
    await cancelar(emissor)
    falsa.responder = () => ({ status: 200, corpo: notaCorrigida({ sequencia: 2 }) })
    await corrigir(emissor)
    falsa.responder = () => ({ status: 404, corpo: { message: 'Não encontrado' } })
    await erroDe(cancelar(emissor))
    const [linha1, linha2, linha3] = log.linhas()
    expect(linha1).toMatchObject({ rota: '/nfe/{ref}/cancelamento', cnpj: '11**********81', ref: 'andre-0001', situacao: 'cancelada', desfecho: 'SUCESSO' })
    expect(linha2).toMatchObject({ rota: '/nfe/{ref}/carta-correcao', sequencia: 2 })
    expect(linha3).toMatchObject({ status: 404, possivelChaveDeTeste: true })
    const texto = log.texto()
    for (const proibido of [JUSTIFICATIVA, 'Venda cancelada', CORRECAO, 'Rua A', TOKEN, CHAVE, CNPJ_FICTICIO])
      expect(texto, proibido).not.toContain(proibido)
  })
})

describe('mappers dos eventos', () => {
  it('3. lerNotaCancelada: ja_estava_cancelada ausente → false; justificativa e campos extras descartados', () => {
    const corpo = notaCancelada({ campo_novo: 'x' }) as Record<string, unknown>
    delete corpo.ja_estava_cancelada
    const lido = lerNotaCancelada(200, corpo, ID)
    expect(lido.jaEstavaCancelada).toBe(false)
    expect(lido.cancelamento).toEqual({ sequencia: null, codigoSefaz: '135', motivo: 'Evento registrado e vinculado a NF-e', protocolo: '323260000000002' })
    expect(JSON.stringify(lido)).not.toContain('Venda cancelada')
    expect(JSON.stringify(lido)).not.toContain('campo_novo')
    // Sem o objeto "cancelamento": dados do evento todos null.
    expect(lerNotaCancelada(200, { ...notaCancelada(), cancelamento: undefined }, ID).cancelamento).toEqual({ sequencia: null, codigoSefaz: null, motivo: null, protocolo: null })
  })

  it('4. lerNotaCorrigida: com e sem sequência; sequência 0 ou 21 → INCERTO (fora do formato)', () => {
    expect(lerNotaCorrigida(200, notaCorrigida({ sequencia: 20 }), ID).carta.sequencia).toBe(20)
    expect(lerNotaCorrigida(200, notaCorrigida(), ID).carta.sequencia).toBeNull()
    for (const sequencia of [0, 21, 1.5]) {
      let lancado: unknown = null
      try { lerNotaCorrigida(200, notaCorrigida({ sequencia }), ID) } catch (e) { lancado = e }
      expect((lancado as ErroDoProvedor).desfecho, String(sequencia)).toBe('INCERTO')
    }
  })

  it('nota fora do formato no 200 do evento → INCERTO', () => {
    expect(() => lerNotaCancelada(200, { ...notaCancelada(), situacao: 'inventada' }, ID)).toThrow(ErroDoProvedor)
  })

  it('8. fragmentos de texto dos 422 sem camada (com e sem acento, maiúsculas); desconhecido → sem motivoLocal', () => {
    const motivo = (message: string) => erroDaNotabig({ status: 422, corpo: { message }, segundosParaEsperar: null }, ID, { evento: true }).extras.motivoLocal
    expect(motivo('A nota NÃO está AUTORIZADA')).toBe('NOTA_NAO_AUTORIZADA')
    expect(motivo('Nota nao autorizada')).toBe('NOTA_NAO_AUTORIZADA')
    expect(motivo('Emitente sem Certificado ativo')).toBe('EMITENTE_SEM_CERTIFICADO')
    expect(motivo('Cupom (65) não aceita carta')).toBe('CARTA_NAO_PERMITIDA_NO_CUPOM')
    expect(motivo('Rejeição 784')).toBe('CARTA_NAO_PERMITIDA_NO_CUPOM')
    expect(motivo('Esta nota já tem 20 cartas de correção')).toBe('LIMITE_DE_CARTAS_ATINGIDO')
    expect(motivo('Texto que ninguém conhece')).toBeUndefined()
    // Os "errors" viram a lista de campos.
    const comErros = erroDaNotabig({ status: 422, corpo: { message: 'dados inválidos', errors: { correcao: ['curta demais'] } }, segundosParaEsperar: null }, ID, { evento: true })
    expect([comErros.desfecho, comErros.camposRecusados]).toEqual(['RECUSADO_ANTES_DA_SEFAZ', [{ campo: 'correcao', mensagem: 'curta demais' }]])
  })

  it('sem a opção "evento", o 422 sefaz sem nota continua INCERTO (comportamento da emissão preservado)', () => {
    const erro = erroDaNotabig({ status: 422, corpo: { message: 'x', camada: 'sefaz', codigo_sefaz: '221' }, segundosParaEsperar: null }, ID)
    expect(erro.desfecho).toBe('INCERTO')
  })
})
