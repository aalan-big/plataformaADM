// Testes da linha de log por requisição (PLAT-01 §10.2).
// Sobe um app Nest de verdade, numa porta aleatória, com uma rota de teste,
// e troca o destino do logger por uma lista em memória para ler o que foi escrito.
import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest'
import { Controller, Get, INestApplication, Module, Param } from '@nestjs/common'
import { Test } from '@nestjs/testing'
import { Writable } from 'node:stream'
import { LogsModule } from '../logs.module'
import { LOGGER, criarLogger } from '../logger'
import { CONFIGURACAO } from '../../config/configuracao'

// Cada linha que o pino escrever vai parar aqui, já convertida de JSON para objeto.
const linhas: Record<string, unknown>[] = []
const destinoEmMemoria = new Writable({
  write(pedaco, _codificacao, terminou) {
    linhas.push(JSON.parse(pedaco.toString()))
    terminou()
  },
})

// Uma rota com parâmetro, para conferir que o log grava o PADRÃO (/teste/:id) e não o id.
@Controller('teste')
class TesteController {
  @Get(':id')
  buscar(@Param('id') id: string) {
    return { id }
  }
}

@Module({ imports: [LogsModule], controllers: [TesteController] })
class ModuloDeTeste {}

let app: INestApplication
let endereco: string

beforeAll(async () => {
  const modulo = await Test.createTestingModule({ imports: [ModuloDeTeste] })
    // O LogsModule pede a configuração; aqui entra só o que ele usa.
    .overrideProvider(CONFIGURACAO).useValue({ LOG_NIVEL: 'info' })
    .overrideProvider(LOGGER).useValue(criarLogger({ LOG_NIVEL: 'info' }, destinoEmMemoria))
    .compile()
  app = modulo.createNestApplication({ logger: false })
  await app.listen(0)            // porta 0 = o sistema escolhe uma livre
  endereco = await app.getUrl()
})

afterAll(async () => {
  await app.close()
})

beforeEach(() => {
  linhas.length = 0
})

// Espera a linha de "chamada" aparecer (ela é escrita quando a resposta termina).
async function linhaDaChamada() {
  for (let tentativa = 0; tentativa < 50 && !linhas.some(l => l.tipo === 'chamada'); tentativa++)
    await new Promise(resolve => setTimeout(resolve, 10))
  return linhas.filter(l => l.tipo === 'chamada')
}

describe('RegistroDeRequisicaoMiddleware', () => {
  it('1. grava método, rota-padrão, status e duração numérica', async () => {
    await fetch(`${endereco}/teste/abc-123`)
    const [linha, ...resto] = await linhaDaChamada()
    expect(resto).toHaveLength(0)                       // exatamente uma linha
    expect(linha).toMatchObject({ metodo: 'GET', rota: '/teste/:id', status: 200 })
    expect(typeof linha!.duracaoMs).toBe('number')
    expect(JSON.stringify(linha)).not.toContain('abc-123')  // o id do recurso não vai para o log
  })

  it('2. reaproveita o X-Request-Id ou cria um UUID novo', async () => {
    const comId = await fetch(`${endereco}/teste/1`, { headers: { 'X-Request-Id': 'abc' } })
    expect(comId.headers.get('x-request-id')).toBe('abc')
    expect((await linhaDaChamada())[0]!.requisicaoId).toBe('abc')

    linhas.length = 0
    const semId = await fetch(`${endereco}/teste/1`)
    const gerado = semId.headers.get('x-request-id')
    expect(gerado).toMatch(/^[0-9a-f-]{36}$/)
    expect((await linhaDaChamada())[0]!.requisicaoId).toBe(gerado)
  })

  it('3. nunca grava Authorization nem Cookie', async () => {
    await fetch(`${endereco}/teste/1`, { headers: { Authorization: 'Bearer xyz-secreto', Cookie: 'token=xyz-secreto' } })
    await linhaDaChamada()
    expect(JSON.stringify(linhas)).not.toContain('xyz-secreto')
  })

  it('4. grava a versão do ERP quando vem; null quando não vem', async () => {
    await fetch(`${endereco}/teste/1`, { headers: { 'X-ERP-Versao': '2.14.0' } })
    expect((await linhaDaChamada())[0]!.erpVersao).toBe('2.14.0')

    linhas.length = 0
    await fetch(`${endereco}/teste/1`)
    expect((await linhaDaChamada())[0]!.erpVersao).toBeNull()
  })
})
