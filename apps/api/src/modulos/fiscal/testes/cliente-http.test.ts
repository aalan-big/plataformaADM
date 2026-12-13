// Testes do cliente HTTP da NotaBig contra a NotaBig falsa (fiscal FIS-01 §10.4).
// Nenhuma chamada sai da máquina: o servidor falso roda em 127.0.0.1.
import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest'
import { ErroDoProvedor } from '../dominio/erros'
import { ClienteHttpNotabig, type PedidoParaANotabig } from '../infra/notabig/cliente-http'
import { logCapturado } from './apoio/log-capturado'
import { subirNotabigFalsa, type NotabigFalsa } from './apoio/notabig-falsa'

// Valores de mentira: os testes procuram por eles no log para garantir que NÃO aparecem.
const TOKEN = '1|nbk_token-de-mentira-para-teste'
const CHAVE = 'chave-de-teste-de-mentira'
const ID = '11111111-2222-4333-8444-555555555555'

let falsa: NotabigFalsa
beforeAll(async () => { falsa = await subirNotabigFalsa() })
afterAll(async () => { await falsa.fechar() })
beforeEach(() => {
  falsa.pedidos.length = 0 // esvazia a lista de pedidos recebidos
  falsa.responder = () => ({ status: 200, corpo: { ok: true } })
})

// Monta o cliente apontando para a NotaBig falsa. "chave" null = sem chave de teste configurada.
function montar(opcoes: { chave?: string | null; tempoMaximoMs?: number; url?: string } = {}) {
  const log = logCapturado()
  const cliente = new ClienteHttpNotabig(
    {
      NOTABIG_URL_BASE: opcoes.url ?? falsa.url,
      NOTABIG_TOKEN: TOKEN,
      NOTABIG_CHAVE_TESTE: opcoes.chave === null ? undefined : (opcoes.chave ?? CHAVE),
      NOTABIG_TIMEOUT_MS: opcoes.tempoMaximoMs ?? 2000,
    },
    log.logger,
  )
  return { cliente, log }
}

const umGet: PedidoParaANotabig = { metodo: 'GET', caminho: '/eu', rotaParaOLog: '/eu', idDaRequisicao: ID, requisicaoId: ID, quem: 'adm-1' }
const umPost: PedidoParaANotabig = {
  metodo: 'POST', caminho: '/certificados', rotaParaOLog: '/certificados', idDaRequisicao: ID, requisicaoId: ID, quem: 'adm-1',
  corpo: { cnpj: '11222333000181', senha: 'senha-de-mentira' }, extrasDoLog: { cnpj: '11222333000181' },
}

// Roda e devolve o ErroDoProvedor lançado (falha o teste se nada for lançado).
async function erroDe(promessa: Promise<unknown>): Promise<ErroDoProvedor> {
  try {
    await promessa
  } catch (erro) {
    expect(erro).toBeInstanceOf(ErroDoProvedor)
    return erro as ErroDoProvedor
  }
  throw new Error('era esperado um ErroDoProvedor')
}

describe('ClienteHttpNotabig', () => {
  it('1. cabeçalhos: Bearer, X-Request-Id, Accept e X-Chave-Teste; Content-Type só no POST', async () => {
    const { cliente } = montar()
    const resposta = await cliente.enviar(umGet)
    expect(resposta).toEqual({ status: 200, corpo: { ok: true }, segundosParaEsperar: null })
    await cliente.enviar(umPost)

    const [get, post] = falsa.pedidos
    expect(get?.metodo).toBe('GET')
    expect(get?.caminho).toBe('/api/v1/eu')
    expect(get?.cabecalhos.authorization).toBe(`Bearer ${TOKEN}`)
    expect(get?.cabecalhos['x-request-id']).toBe(ID)
    expect(get?.cabecalhos.accept).toBe('application/json')
    expect(get?.cabecalhos['x-chave-teste']).toBe(CHAVE)
    expect(get?.cabecalhos['content-type']).toBeUndefined()

    expect(post?.metodo).toBe('POST')
    expect(post?.cabecalhos['content-type']).toBe('application/json')
    expect(JSON.parse(post?.corpo ?? '')).toEqual(umPost.corpo)
  })

  it('2. sem chave de teste configurada, o cabeçalho X-Chave-Teste não vai', async () => {
    const { cliente } = montar({ chave: null })
    await cliente.enviar(umGet)
    expect(falsa.pedidos[0]?.cabecalhos['x-chave-teste']).toBeUndefined()
  })

  it('3. tempo esgotado → INCERTO com status nulo e UMA chamada só (sem retentativa)', async () => {
    falsa.responder = () => 'nao-responder'
    const { cliente, log } = montar({ tempoMaximoMs: 50 })
    const erro = await erroDe(cliente.enviar(umPost))
    expect(erro.desfecho).toBe('INCERTO')
    expect(erro.statusHttp).toBeNull()
    expect(falsa.pedidos).toHaveLength(1)
    expect(log.linhas()[0]).toMatchObject({ level: 50, desfecho: 'INCERTO', status: null })
  })

  it('4. 500 e 503 → INCERTO com o status; conexão recusada → INCERTO com status nulo', async () => {
    for (const status of [500, 503]) {
      falsa.responder = () => ({ status, corpo: { message: 'quebrou' } })
      const erro = await erroDe(montar().cliente.enviar(umPost))
      expect([erro.desfecho, erro.statusHttp]).toEqual(['INCERTO', status])
    }
    expect(falsa.pedidos).toHaveLength(2) // uma chamada por tentativa, nenhuma repetição

    // Porta 1: ninguém escuta ali, a conexão é recusada na hora.
    const erro = await erroDe(montar({ url: 'http://127.0.0.1:1/api/v1' }).cliente.enviar(umGet))
    expect([erro.desfecho, erro.statusHttp]).toEqual(['INCERTO', null])
  })

  it('5. 200 com corpo que não é JSON → INCERTO com status 200', async () => {
    falsa.responder = () => ({ status: 200, corpo: 'ok' })
    const erro = await erroDe(montar().cliente.enviar(umGet))
    expect([erro.desfecho, erro.statusHttp]).toEqual(['INCERTO', 200])
  })

  it('6. 401, 403, 404, 409, 422 e 429 são DEVOLVIDOS (não lançados) com o corpo; 429 com os segundos', async () => {
    for (const status of [401, 403, 404, 409, 422]) {
      falsa.responder = () => ({ status, corpo: { message: `erro ${status}` } })
      expect(await montar().cliente.enviar(umGet)).toEqual({ status, corpo: { message: `erro ${status}` }, segundosParaEsperar: null })
    }
    falsa.responder = () => ({ status: 429, corpo: { message: 'calma' }, cabecalhos: { 'Retry-After': '17' } })
    expect(await montar().cliente.enviar(umGet)).toEqual({ status: 429, corpo: { message: 'calma' }, segundosParaEsperar: 17 })
    // Retry-After que não é um número inteiro de segundos → null.
    falsa.responder = () => ({ status: 429, corpo: {}, cabecalhos: { 'Retry-After': 'amanhã cedo' } })
    expect((await montar().cliente.enviar(umGet)).segundosParaEsperar).toBeNull()
  })

  it('7. pedaços variáveis do caminho chegam codificados', async () => {
    const { cliente } = montar()
    await cliente.enviar({ ...umGet, caminho: `/nfe/${encodeURIComponent('a/b ç')}`, rotaParaOLog: '/nfe/{ref}' })
    expect(falsa.pedidos[0]?.caminho).toBe('/api/v1/nfe/a%2Fb%20%C3%A7')
  })

  it('8. log: uma linha por chamada, rota no padrão, CNPJ mascarado, sem token, chave nem corpo', async () => {
    const { cliente, log } = montar()
    await cliente.enviar({ ...umPost, caminho: '/certificados/11222333000181', rotaParaOLog: '/certificados/{cnpj}' })
    const linhas = log.linhas()
    expect(linhas).toHaveLength(1)
    expect(linhas[0]).toMatchObject({
      tipo: 'notabig', metodo: 'POST', rota: '/certificados/{cnpj}', status: 200, desfecho: 'SUCESSO',
      requisicaoId: ID, idNaNotabig: ID, quem: 'adm-1', cnpj: '11**********81',
    })
    expect(typeof linhas[0]?.duracaoMs).toBe('number')
    const texto = log.texto()
    for (const proibido of [TOKEN, CHAVE, '11222333000181', 'senha-de-mentira', 'Bearer'])
      expect(texto, proibido).not.toContain(proibido)
  })

  // FIS-05 §6.6 e FIS-06 §6.2: um 5xx pedido de volta pela rota ("statusDevolvidos") é lido como resposta.
  it('9. statusDevolvidos: [501] devolve o 501 com o corpo (log warn, desfecho RECUSADO); sem a lista, o mesmo 501 continua INCERTO', async () => {
    falsa.responder = () => ({ status: 501, corpo: { message: 'fora do prazo' } })
    const { cliente, log } = montar()
    expect(await cliente.enviar({ ...umPost, statusDevolvidos: [501] })).toEqual({ status: 501, corpo: { message: 'fora do prazo' }, segundosParaEsperar: null })
    expect(log.linhas()[0]).toMatchObject({ level: 40, status: 501, desfecho: 'RECUSADO' })
    const erro = await erroDe(cliente.enviar(umPost)) // outra rota, sem a lista
    expect([erro.desfecho, erro.statusHttp]).toEqual(['INCERTO', 501])
    // A lista vale só para os status dela: um 503 continua INCERTO mesmo com [501].
    falsa.responder = () => ({ status: 503, corpo: { message: 'Sefaz não respondeu' } })
    const erro503 = await erroDe(cliente.enviar({ ...umPost, statusDevolvidos: [501] }))
    expect([erro503.desfecho, erro503.statusHttp]).toEqual(['INCERTO', 503])
    expect(falsa.pedidos).toHaveLength(3) // nenhuma repetição
  })

  it('10. enviar sem statusDevolvidos continua tratando 500 como INCERTO (nada mudou para as rotas JSON)', async () => {
    falsa.responder = () => ({ status: 500, corpo: { message: 'XML guardado não confere com o sha256' } })
    const erro = await erroDe(montar().cliente.enviar(umGet))
    expect([erro.desfecho, erro.statusHttp, erro.message]).toEqual(['INCERTO', 500, 'erro do servidor da NotaBig'])
  })
})
