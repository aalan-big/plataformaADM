// Testes da geração do OpenAPI (PLAT-03 §10.3).
import { describe, it, expect } from 'vitest'
import { Controller, Get, Module } from '@nestjs/common'
import { NestFactory } from '@nestjs/core'
import { z } from 'zod'
import { criarDocumentoOpenApi, RespostaV2 } from '../openapi'

@Controller()
class RotasDeTeste {
  @Get('v2/x')
  @RespostaV2(z.object({ nome: z.string() }), 'RespostaDeX')
  x() { return { nome: 'a' } }

  @Get('erp/y')
  y() { return {} }
}

@Module({ controllers: [RotasDeTeste] })
class ModuloDeTeste {}

describe('criarDocumentoOpenApi', () => {
  it('1. só as rotas /v2 entram no documento', async () => {
    const app = await NestFactory.create(ModuloDeTeste, { logger: false, preview: true })
    const documento = criarDocumentoOpenApi(app, '0.0.0')
    expect(Object.keys(documento.paths)).toEqual(['/v2/x'])
    await app.close()
  })

  it('2. a resposta documentada vem embrulhada em { data }', async () => {
    const app = await NestFactory.create(ModuloDeTeste, { logger: false, preview: true })
    const documento = criarDocumentoOpenApi(app, '0.0.0')
    const schemas = documento.components?.schemas ?? {}
    const resposta = JSON.stringify(schemas['RespostaDeX'] ?? schemas['RespostaDeX_Output'])
    expect(resposta).toContain('"data"')
    expect(resposta).toContain('"nome"')
    await app.close()
  })
})
