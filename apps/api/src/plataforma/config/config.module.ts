// Entrega a configuração (já conferida) a quem pedir CONFIGURACAO.
import { Global, Module } from '@nestjs/common'
import { CONFIGURACAO, lerConfiguracao } from './configuracao'

// @Global: qualquer módulo pode pedir a configuração sem importar este módulo.
@Global()
@Module({
  providers: [{ provide: CONFIGURACAO, useFactory: () => lerConfiguracao() }],
  exports: [CONFIGURACAO],
})
export class ConfigModule {}
