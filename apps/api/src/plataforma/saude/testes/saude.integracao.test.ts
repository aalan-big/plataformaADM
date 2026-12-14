// Testes da rota de saúde contra o banco descartável (PLAT-04 §10.5).
import { describe, it, expect, afterEach, inject } from 'vitest'
import { Global, Module, type INestApplication } from '@nestjs/common'
import { Test } from '@nestjs/testing'
import { Writable } from 'node:stream'
import { BancoDeDados } from '../../banco/banco-de-dados'
import { BancoModule } from '../../banco/banco.module'
import { CONFIGURACAO } from '../../config/configuracao'
import { HttpModule } from '../../http/http.module'
import { LOGGER, criarLogger } from '../../logs/logger'
import { SaudeModule } from '../saude.module'

@Global()
@Module({
  providers: [
    { provide: CONFIGURACAO, useFactory: () => ({ DATABASE_URL: inject('urlDoBancoDeTeste') }) },
    { provide: LOGGER, useValue: criarLogger({ LOG_NIVEL: 'fatal' }, new Writable({ write(_p, _c, fim) { fim() } })) },
  ],
  exports: [CONFIGURACAO, LOGGER],
})
class BaseDeTeste {}

let app: INestApplication

// Sobe o app; "bancoFalso" troca o BancoDeDados por um que sempre falha.
async function subir(bancoFalso?: Partial<BancoDeDados>) {
  let construtor = Test.createTestingModule({ imports: [BaseDeTeste, BancoModule, HttpModule, SaudeModule] })
  if (bancoFalso) construtor = construtor.overrideProvider(BancoDeDados).useValue(bancoFalso)
  app = (await construtor.compile()).createNestApplication({ logger: false })
  await app.listen(0)
  return app.getUrl()
}

afterEach(async () => { await app.close() })

describe('GET /v2/saude', () => {
  it('1. com o banco de pé responde ok', async () => {
    const url = await subir()
    const resposta = await fetch(`${url}/v2/saude`)
    expect(resposta.status).toBe(200)
    expect(await resposta.json()).toEqual({ data: { status: 'ok', banco: 'ok' } })
  })

  it('2. com o banco fora do ar responde 503 BANCO_INDISPONIVEL', async () => {
    const url = await subir({ consultar: () => Promise.reject(new Error('sem conexão')), onModuleDestroy: async () => {} })
    const resposta = await fetch(`${url}/v2/saude`)
    expect(resposta.status).toBe(503)
    expect(await resposta.json()).toEqual({ erro: { codigo: 'BANCO_INDISPONIVEL', mensagem: 'Banco de dados indisponível.', detalhes: null } })
  })
})
