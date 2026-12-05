import { describe, it, beforeEach, afterEach } from 'node:test'
import assert from 'node:assert/strict'
import { HttpException } from '@nestjs/common'
import { NotabigService } from '../../src/common/notabig/notabig.service'
import { instalarFetchFalso } from '../apoio/fetch-falso'

describe('NotabigService', () => {
  let rede: ReturnType<typeof instalarFetchFalso>
  let notabig: NotabigService
  const env = { url: process.env.NOTABIG_URL, token: process.env.NOTABIG_TOKEN }

  beforeEach(() => {
    rede = instalarFetchFalso()
    process.env.NOTABIG_URL = 'http://127.0.0.1:8081/api/v1/'
    process.env.NOTABIG_TOKEN = '1|nbk_segredo'
    notabig = new NotabigService()
  })
  afterEach(() => {
    rede.restaurar()
    process.env.NOTABIG_URL = env.url
    process.env.NOTABIG_TOKEN = env.token
  })

  it('Bearer, X-Request-Id UUID e o corpo em JSON', async () => {
    rede.responder(200, { situacao: 'autorizada' })
    await notabig.emitir({ ref: 'venda-1', modelo: 55, ambiente: 2 })
    const c = rede.chamadas[0]
    assert.equal(c.url, 'http://127.0.0.1:8081/api/v1/nfe')
    assert.equal(c.method, 'POST')
    assert.equal(c.headers['Authorization'], 'Bearer 1|nbk_segredo')
    assert.match(c.headers['X-Request-Id'], /^[0-9a-f-]{36}$/)
    assert.equal(c.body.ref, 'venda-1')
  })

  it('não lança nos 4xx: devolve status e corpo para quem chamou decidir', async () => {
    rede.responder(422, { message: 'x', camada: 'conta' })
    const r = await notabig.emitir({ ref: 'venda-1' })
    assert.equal(r.status, 422)
    assert.equal(r.corpo.camada, 'conta')
  })

  it('consulta com a ref codificada e o CNPJ', async () => {
    rede.responder(200, {})
    await notabig.consultar('a b/c', '58348941000109')
    assert.equal(rede.chamadas[0].url, 'http://127.0.0.1:8081/api/v1/nfe/a%20b%2Fc?cnpj=58348941000109')
  })

  it('sem resposta: 502 EMISSOR_SEM_RESPOSTA', async () => {
    rede.falhar(new Error('ECONNREFUSED'))
    await assert.rejects(notabig.consultar('r', '1'), (e: any) =>
      e instanceof HttpException && e.getStatus() === 502 && (e.getResponse() as any).codigo === 'EMISSOR_SEM_RESPOSTA')
  })

  it('sem NOTABIG_URL/TOKEN: 503 e nenhuma chamada sai', async () => {
    process.env.NOTABIG_TOKEN = ''
    assert.equal(notabig.configurado, false)
    await assert.rejects(notabig.consultar('r', '1'), (e: any) => e instanceof HttpException && e.getStatus() === 503)
    assert.equal(rede.chamadas.length, 0)
  })

  it('arquivo: bytes e nome do anexo', async () => {
    rede.responder(200, 'conteudo')
    const r = await notabig.baixarArquivo('venda-1', '1', 'xml')
    assert.equal(r.ok, true)
    assert.equal(rede.chamadas[0].url, 'http://127.0.0.1:8081/api/v1/nfe/venda-1/xml?cnpj=1')
  })
})
