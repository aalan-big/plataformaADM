// Entrega o BancoDeDados e a UnidadeDeTrabalho a quem pedir.
import { Global, Module } from '@nestjs/common'
import { BancoDeDados } from './banco-de-dados'
import { UNIDADE_DE_TRABALHO } from './unidade-de-trabalho'
import { UnidadeDeTrabalhoPg } from './unidade-de-trabalho-pg'

@Global()
@Module({
  providers: [
    BancoDeDados,
    // Quem pedir UNIDADE_DE_TRABALHO (a interface) recebe a implementação do PostgreSQL.
    { provide: UNIDADE_DE_TRABALHO, useClass: UnidadeDeTrabalhoPg },
  ],
  exports: [BancoDeDados, UNIDADE_DE_TRABALHO],
})
export class BancoModule {}
