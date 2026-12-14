// Testes do envelope { data }, do filtro de erros e do formato legado (PLAT-03 §10.2).
// Sobe um app de teste com rotas falsas que devolvem ou lançam cada situação.
import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { Body, Controller, Get, Global, INestApplication, Module, Param, Post } from '@nestjs/common'
import { Test } from '@nestjs/testing'
import { createZodDto } from 'nestjs-zod'
import { z } from 'zod'
import { Writable } from 'node:stream'
import { HttpModule } from '../http.module'
import { FormatoLegado, ErroNoFormatoLegado } from '../formato-legado.decorator'
import { ErroDeNegocio, type TipoDeErro } from '../../erros/erro-de-negocio'
import { LOGGER, criarLogger } from '../../logs/logger'

// Linhas de log escritas durante o teste (para conferir o que vai e o que não vai para o log).
const linhasDeLog: string[] = []
const destino = new Writable({ write(pedaco, _c, fim) { linhasDeLog.push(pedaco.toString()); fim() } })

// Corpo de exemplo, validado pelo pipe global.
class CorpoDeTeste extends createZodDto(z.object({ tamanhoBytes: z.number().min(1024) })) {}

@Controller('v2')
class RotasV2 {
  @Get('sucesso') sucesso() { return { a: 1 } }
  @Get('vazio') vazio() { return undefined }
  @Get('erro/:tipo') erro(@Param('tipo') tipo: string) { throw new ErroDeNegocio(`X_${tipo}`, 'msg', tipo as TipoDeErro) }
  @Post('validar') validar(@Body() corpo: CorpoDeTeste) { return corpo }
  @Get('quebra') quebra() { throw new Error('detalhe-interno-secreto') }
  @Get('legado-no-metodo') @FormatoLegado() legadoNoMetodo() { return { b: 2 } }
}

// Controller inteiro no formato antigo, como os do legado-erp.
@Controller('erp')
@FormatoLegado()
class RotasLegadas {
  @Get('erro') erro() { throw new ErroDeNegocio('BACKUP_X', 'm', 'CONFLITO') }
  @Get('especial') especial() { throw new ErroNoFormatoLegado(400, { statusCode: 400, path: '/erp/especial', message: 'Dados inválidos', codigo: 'BACKUP_DADOS_INVALIDOS' }) }
}

// O logger fica disponível para o filtro, como o LogsModule faz no app de verdade.
@Global()
@Module({ providers: [{ provide: LOGGER, useValue: criarLogger({ LOG_NIVEL: 'info' }, destino) }], exports: [LOGGER] })
class LoggerDeTeste {}

let app: INestApplication
let url: string

beforeAll(async () => {
  const modulo = await Test.createTestingModule({
    imports: [LoggerDeTeste, HttpModule],
    controllers: [RotasV2, RotasLegadas],
  }).compile()
  app = modulo.createNestApplication({ logger: false })
  await app.listen(0)
  url = await app.getUrl()
})

afterAll(async () => { await app.close() })

// Faz a chamada e devolve status e corpo já lido.
async function chamar(caminho: string, opcoes: RequestInit = {}) {
  const resposta = await fetch(url + caminho, opcoes)
  return { status: resposta.status, corpo: await resposta.json() }
}

describe('envelope e filtro de erros', () => {
  it('1. sucesso no /v2 vem em { data }', async () => {
    expect(await chamar('/v2/sucesso')).toEqual({ status: 200, corpo: { data: { a: 1 } } })
  })

  it('2. rota que não devolve nada vira { data: null }', async () => {
    expect((await chamar('/v2/vazio')).corpo).toEqual({ data: null })
  })

  it('3. cada tipo de erro de negócio tem o status da tabela', async () => {
    const esperado: Record<TipoDeErro, number> = {
      REQUISICAO_INVALIDA: 400, NAO_AUTENTICADO: 401, PROIBIDO: 403, NAO_ENCONTRADO: 404, CONFLITO: 409,
      ENTRADA_INVALIDA: 422, ERP_DESATUALIZADO: 426, LIMITE_EXCEDIDO: 429, INDISPONIVEL: 503,
    }
    for (const [tipo, status] of Object.entries(esperado)) {
      const resposta = await chamar(`/v2/erro/${tipo}`)
      expect(resposta.status, tipo).toBe(status)
      expect(resposta.corpo).toEqual({ erro: { codigo: `X_${tipo}`, mensagem: 'msg', detalhes: null } })
    }
  })

  it('4. corpo fora do schema vira 422 ENTRADA_INVALIDA com os campos', async () => {
    const resposta = await chamar('/v2/validar', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ tamanhoBytes: 5 }) })
    expect(resposta.status).toBe(422)
    expect(resposta.corpo.erro.codigo).toBe('ENTRADA_INVALIDA')
    expect(resposta.corpo.erro.detalhes).toEqual([{ campo: 'tamanhoBytes', mensagem: 'Pequeno demais: esperava que o número fosse >= 1024' }])
  })

  it('5. JSON quebrado no corpo vira 400 REQUISICAO_INVALIDA', async () => {
    const resposta = await chamar('/v2/validar', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{' })
    expect(resposta.status).toBe(400)
    expect(resposta.corpo.erro.codigo).toBe('REQUISICAO_INVALIDA')
  })

  it('6. erro não previsto vira 500 ERRO_INTERNO, sem detalhe na resposta e com detalhe no log', async () => {
    const resposta = await chamar('/v2/quebra')
    expect(resposta.status).toBe(500)
    expect(resposta.corpo.erro.codigo).toBe('ERRO_INTERNO')
    expect(JSON.stringify(resposta.corpo)).not.toContain('detalhe-interno-secreto')
    expect(linhasDeLog.join('')).toContain('detalhe-interno-secreto')
  })

  it('7. rota que não existe no /v2 vira 404 ROTA_NAO_ENCONTRADA', async () => {
    const resposta = await chamar('/v2/nao-existe')
    expect(resposta.status).toBe(404)
    expect(resposta.corpo.erro.codigo).toBe('ROTA_NAO_ENCONTRADA')
  })

  it('8. @FormatoLegado() no método: sucesso sem envelope', async () => {
    expect((await chamar('/v2/legado-no-metodo')).corpo).toEqual({ b: 2 })
  })

  it('9. @FormatoLegado() na classe: erro no formato antigo, sem detalhes', async () => {
    expect(await chamar('/erp/erro')).toEqual({
      status: 409,
      corpo: { statusCode: 409, path: '/erp/erro', message: 'm', codigo: 'BACKUP_X' },
    })
  })

  it('10. ErroNoFormatoLegado sai com status e corpo exatos', async () => {
    expect(await chamar('/erp/especial')).toEqual({
      status: 400,
      corpo: { statusCode: 400, path: '/erp/especial', message: 'Dados inválidos', codigo: 'BACKUP_DADOS_INVALIDOS' },
    })
  })

  it('11. rota antiga que não existe responde como o Nest do legado', async () => {
    expect(await chamar('/erp/nao-existe')).toEqual({
      status: 404,
      corpo: { statusCode: 404, path: '/erp/nao-existe', message: 'Cannot GET /erp/nao-existe' },
    })
  })
})
