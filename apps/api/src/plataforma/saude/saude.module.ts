// Registra as rotas de saúde.
import { Module } from '@nestjs/common'
import { SaudeController } from './saude.controller'
// Rota de teste de roteamento (GET /v2/saude/versao): devolve a versão enviada no cabeçalho.
import { SaudeVersaoController } from './saude-versao.controller'

// "controllers" é a lista de classes que têm rotas neste módulo.
@Module({ controllers: [SaudeController, SaudeVersaoController] })
export class SaudeModule {}
