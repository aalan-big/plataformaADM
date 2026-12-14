// Junta as peças de log e liga o middleware em TODAS as rotas.
import { Global, MiddlewareConsumer, Module, NestModule } from '@nestjs/common'
import { CONFIGURACAO, type Configuracao } from '../config/configuracao'
import { LOGGER, criarLogger } from './logger'
import { RegistroDeRequisicaoMiddleware } from './registro-de-requisicao.middleware'

// @Global: o LOGGER fica disponível para qualquer módulo sem precisar importar este.
@Global()
@Module({
  providers: [
    {
      provide: LOGGER,
      // useFactory: o Nest chama esta função para criar o logger, entregando a configuração.
      useFactory: (config: Configuracao) => criarLogger(config),
      inject: [CONFIGURACAO],
    },
  ],
  exports: [LOGGER],
})
export class LogsModule implements NestModule {
  configure(consumidor: MiddlewareConsumer) {
    // '{*caminho}' = qualquer caminho, inclusive a raiz (sintaxe do Nest 11).
    consumidor.apply(RegistroDeRequisicaoMiddleware).forRoutes('{*caminho}')
  }
}
