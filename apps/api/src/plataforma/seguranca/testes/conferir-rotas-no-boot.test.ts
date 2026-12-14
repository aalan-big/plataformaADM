// Testes da conferência das rotas no boot (PLAT-04 §10.3).
import { describe, it, expect } from 'vitest'
import { Controller, Get, Module } from '@nestjs/common'
import { DiscoveryModule, NestFactory } from '@nestjs/core'
import { RotaPublica } from '../decorators'
import { conferirRotasNoBoot } from '../conferir-rotas-no-boot'

@Controller('v2/tudo-certo')
class TudoCarimbado {
  @Get() @RotaPublica() rota() { return {} }
}

@Controller('v2/esquecido')
class UmSemCarimbo {
  @Get('a') @RotaPublica() comCarimbo() { return {} }
  @Get('b') semCarimbo() { return {} }
}

// O DiscoveryModule vem do SegurancaModule no app de verdade; aqui entra direto.
@Module({ imports: [DiscoveryModule], controllers: [TudoCarimbado] }) class ModuloCerto {}
@Module({ imports: [DiscoveryModule], controllers: [TudoCarimbado, UmSemCarimbo] }) class ModuloComFalha {}

describe('conferirRotasNoBoot', () => {
  it('1. todos os métodos carimbados: não lança', async () => {
    const app = await NestFactory.create(ModuloCerto, { logger: false })
    await app.init()
    expect(() => conferirRotasNoBoot(app)).not.toThrow()
    await app.close()
  })

  it('2. um método sem carimbo: lança citando a rota', async () => {
    const app = await NestFactory.create(ModuloComFalha, { logger: false })
    await app.init()
    expect(() => conferirRotasNoBoot(app)).toThrow(/GET \/v2\/esquecido\/b \(UmSemCarimbo\.semCarimbo\)/)
    await app.close()
  })
})
