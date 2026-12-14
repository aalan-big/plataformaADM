// Testes da rota GET /v2/saude/versao (teste de roteamento). Não precisa de banco.
import { describe, it, expect, afterEach } from 'vitest'
import { Global, Module, type INestApplication } from '@nestjs/common'
import { Test } from '@nestjs/testing'
import { Writable } from 'node:stream'
import { HttpModule } from '../../http/http.module'
import { LOGGER, criarLogger } from '../../logs/logger'
import { SaudeVersaoController } from '../saude-versao.controller'

// Um "módulo global" entrega o logger para o filtro de erros, como o LogsModule faz no app real.
// O logger escreve num lugar que ninguém lê, para não poluir a saída dos testes.
@Global()
@Module({
  providers: [{ provide: LOGGER, useValue: criarLogger({ LOG_NIVEL: 'fatal' }, new Writable({ write(_p, _c, fim) { fim() } })) }],
  exports: [LOGGER],
})
class LoggerDeTeste {}

let app: INestApplication

// Sobe só o necessário: o controller da versão + o módulo HTTP (envelope e filtro de erros).
async function subir() {
  const modulo = await Test.createTestingModule({
    imports: [LoggerDeTeste, HttpModule],
    controllers: [SaudeVersaoController],
  }).compile()
  app = modulo.createNestApplication({ logger: false })
  await app.listen(0) // porta 0 = o sistema escolhe uma porta livre
  return app.getUrl()
}

// Fecha o app depois de cada teste, para não deixar porta aberta.
afterEach(async () => { await app.close() })

// "describe" agrupa os testes da rota; cada "it" é um caso.
describe('GET /v2/saude/versao', () => {
  it('1. devolve a versão enviada no cabeçalho e o nome do servidor', async () => {
    const url = await subir()
    // fetch faz a requisição HTTP, como o Postman faria.
    const resposta = await fetch(`${url}/v2/saude/versao`, { headers: { 'X-Versao-Teste': '2.14.0' } })
    expect(resposta.status).toBe(200)
    expect(await resposta.json()).toEqual({ data: { versao: '2.14.0', servidor: 'api-nova' } })
  })

  it('2. sem o cabeçalho responde 400 VERSAO_AUSENTE', async () => {
    const url = await subir()
    const resposta = await fetch(`${url}/v2/saude/versao`)
    expect(resposta.status).toBe(400)
    expect((await resposta.json()).erro.codigo).toBe('VERSAO_AUSENTE')
  })

  it('3. com formato errado (ex.: "2.14" ou "v2.14.0") responde 400 VERSAO_INVALIDA', async () => {
    const url = await subir()
    for (const valor of ['2.14', 'v2.14.0']) {
      const resposta = await fetch(`${url}/v2/saude/versao`, { headers: { 'X-Versao-Teste': valor } })
      expect(resposta.status).toBe(400)
      expect((await resposta.json()).erro.codigo).toBe('VERSAO_INVALIDA')
    }
  })

  it('4. rota de outra versão da API (ex.: /v1/saude/versao) não existe', async () => {
    const url = await subir()
    // Garante que a rota só responde em /v2: qualquer outro prefixo tem que dar 404.
    const resposta = await fetch(`${url}/v1/saude/versao`, { headers: { 'X-Versao-Teste': '2.14.0' } })
    expect(resposta.status).toBe(404)
  })
})
