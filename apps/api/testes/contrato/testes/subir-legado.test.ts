// Testes do legado em memória e do ciclo gravar → conferir (PLAT-07 §10.3).
import '../chaves-de-teste' // antes de qualquer coisa do legado
import { describe, it, expect, afterAll, inject } from 'vitest'
import { Controller, Get, HttpException, Param, SetMetadata, UseGuards, type INestApplication } from '@nestjs/common'
import { randomUUID } from 'node:crypto'
import { mkdtempSync, existsSync, rmSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { GuardDoErpDeTeste, subirLegadoEmMemoria } from '../subir-legado'
import { abrirBancoDeTeste, verificarCenario } from '../gravar'
import type { CenarioDeContrato } from '../formato'

// "isPublic" é a chave do @Public() do legado (core/decorators/public.decorator.ts):
// tira o AuthGuard global do admin do caminho, como nas rotas do ERP do legado.
const Publica = () => SetMetadata('isPublic', true)

@Controller('teste')
class RotasDeTeste {
  @Get('conflito') @Publica() conflito() { throw new HttpException({ codigo: 'X', message: 'm' }, 409) }
  @Get('erp') @Publica() @UseGuards(GuardDoErpDeTeste) erp() { return { ok: true } }
  // Rota do "painel" (exige o token do admin, pelo AuthGuard do legado) com campos que mudam a cada chamada.
  @Get('exemplo/:id') exemplo(@Param('id') id: string) { return { id, novoId: randomUUID(), criadoEm: new Date().toISOString(), fixo: 'valor' } }
}

const apps: INestApplication[] = []
afterAll(async () => { for (const app of apps) await app.close() })

async function subir() {
  const resultado = await subirLegadoEmMemoria({ controllers: [RotasDeTeste] })
  apps.push(resultado.app)
  return resultado.url
}

describe('legado em memória', () => {
  it('1. erro com código sai no formato do filtro do legado', async () => {
    const url = await subir()
    const resposta = await fetch(`${url}/teste/conflito`)
    expect(resposta.status).toBe(409)
    expect(await resposta.json()).toEqual({ statusCode: 409, path: '/teste/conflito', message: 'm', codigo: 'X' })
  })

  it('2. rota do ERP sem token: 401 com a mensagem do legado', async () => {
    const url = await subir()
    const resposta = await fetch(`${url}/teste/erp`)
    expect(await resposta.json()).toEqual({ statusCode: 401, path: '/teste/erp', message: 'Token de licença não fornecido.' })
  })

  it('3. grava um cenário e depois confere sem diferença (campos variáveis viram coringas)', async () => {
    const url = await subir()
    const pasta = mkdtempSync(join(tmpdir(), 'contrato-'))
    const banco = abrirBancoDeTeste(inject('urlDoBancoDeTeste'))
    const cenario: CenarioDeContrato = {
      arquivo: 'get-teste-exemplo',
      descricao: 'exemplo com id, uuid novo e data',
      token: { tipo: 'admin' },
      requisicao: { metodo: 'GET', caminho: '/teste/exemplo/abc' },
    }
    try {
      process.env.GRAVAR_CONTRATOS = '1'
      expect(await verificarCenario({ url, pasta, banco, cenario })).toEqual([])
      const gravado = JSON.parse(readFileSync(join(pasta, 'get-teste-exemplo.json'), 'utf8'))
      expect(gravado.resposta.corpo).toEqual({ id: 'abc', novoId: '<uuid>', criadoEm: '<data-iso>', fixo: 'valor' })
      expect(gravado.requisicao.cabecalhos.authorization).toBe('<token-admin>') // o token real não é gravado

      delete process.env.GRAVAR_CONTRATOS
      expect(await verificarCenario({ url, pasta, banco, cenario })).toEqual([])
    } finally {
      delete process.env.GRAVAR_CONTRATOS
      await banco.fechar()
      if (existsSync(pasta)) rmSync(pasta, { recursive: true })
    }
  })
})
